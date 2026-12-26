"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useOptimistic,
  useRef,
  useState,
  startTransition,
} from "react";
import { useRouter } from "next/navigation";
import { WifiOff } from "lucide-react";
import useApp from "@/lib/useApp";
import { supabase } from "@/lib/supabase-client.js";
import { playReceivedSound, unlockSound } from "@/components/PlaySound";
import { usePresence } from "@/hooks/usePresence";
import { useTyping } from "@/hooks/useTyping";
import {
  getThemeSnapshot,
  subscribeToTheme,
  setAppTheme,
} from "@/lib/theme";
import {
  getConversation,
  getGroupConversation,
  getGroupReadMessageIds,
  addGroupMembers,
  getGroupMembershipsForUser,
  getMembersForUser,
  getMessageAttachments,
  getRecentConversationSummaries,
  getUnreadConversationSummaries,
  hydrateRealtimeMessage,
  markGroupConversationAsRead,
  markConversationMessagesRead,
  sendConversationMessage,
  sendGroupMessage,
  deleteConversationMessage,
  forwardMessages,
} from "@/lib/conversation-service";
import { decodeMessageContent } from "@/lib/message-format";
import {
  getAdminMessages,
  markAdminMessagesRead,
} from "@/lib/admin-message-service";
import { createGroup } from "@/lib/actions/createGroup";
import { updateCurrentProfile } from "@/lib/profile-service";
import {
  blockGroups,
  blockMemebers,
  deleteGroups,
  permanentlyDeleteMembers,
  restoreMembers,
  restoreGroups,
} from "@/lib/member-management";
import type {
  AdminMessageRead,
  ConversationGroup,
  ForwardMessagesResult,
  Member,
  Message,
} from "@/types";
import type { ChatInputPayload } from "@/components/ChatInput";
import BottomNavigation from "@/components/BottomNavigation";

import LeftPanel from "./LeftPanel";
import RightPanel from "./RightPanel";

import type {
  ChatPreferences,
  ChatListItem,
  ChatMessageItem,
  ChatTheme,
  ChatView,
  HomePageProps,
} from "./chat.types";

const DEFAULT_PREFERENCES: ChatPreferences = {
  desktopNotifications: false,
  soundNotifications: true,
  readReceipts: true,
  showOnlineStatus: true,
};

const LIVE_CHAT_LIST_ERROR = "Live chat list updates are unavailable.";
const LIVE_MESSAGE_ERROR =
  "You’re offline. Connect to the internet to receive live messages.";
const ANNOUNCEMENT_CHAT_ID = "__servenext_announcements__";
const LEFT_PANEL_WIDTH_STORAGE_KEY = "servenext-left-panel-width";
const LEFT_PANEL_DEFAULT_WIDTH = 380;
const LEFT_PANEL_MIN_WIDTH = 280;
const LEFT_PANEL_MAX_WIDTH = 520;

function getClampedLeftPanelWidth(width: number): number {
  const viewportMax =
    typeof window !== "undefined"
      ? Math.max(LEFT_PANEL_MIN_WIDTH, Math.floor(window.innerWidth * 0.45))
      : LEFT_PANEL_MAX_WIDTH;
  const maxWidth = Math.min(LEFT_PANEL_MAX_WIDTH, viewportMax);
  return Math.max(LEFT_PANEL_MIN_WIDTH, Math.min(maxWidth, Math.round(width)));
}

interface CachedConversation {
  conversationId: string;
  messages: ChatMessageItem[];
  fetchedAt: number;
}

interface ChatActivity {
  lastMessageAt: string;
  preview: string;
}

interface MemberCollections {
  members: Member[];
  blockedMembers: Member[];
}

type MemberCollectionAction =
  | { type: "block"; memberIds: string[] }
  | { type: "delete"; memberIds: string[] }
  | { type: "restore"; memberIds: string[] };

function updateMemberCollections(
  current: MemberCollections,
  action: MemberCollectionAction
): MemberCollections {
  const memberIds = new Set(action.memberIds);

  if (action.type === "delete") {
    return {
      ...current,
      blockedMembers: current.blockedMembers.filter(
        (member) => !memberIds.has(member.user_id)
      ),
    };
  }

  if (action.type === "restore") {
    const restoredMembers = current.blockedMembers
      .filter((member) => memberIds.has(member.user_id))
      .map((member) => ({ ...member, block: false, deleted: false }));
    return {
      members: [
        ...current.members.filter((member) => !memberIds.has(member.user_id)),
        ...restoredMembers,
      ],
      blockedMembers: current.blockedMembers.filter(
        (member) => !memberIds.has(member.user_id)
      ),
    };
  }

  const newlyBlocked = current.members
    .filter((member) => memberIds.has(member.user_id))
    .map((member) => ({ ...member, block: true, deleted: false }));

  return {
    members: current.members.filter(
      (member) => !memberIds.has(member.user_id)
    ),
    blockedMembers: [
      ...current.blockedMembers.filter(
        (member) => !memberIds.has(member.user_id)
      ),
      ...newlyBlocked,
    ],
  };
}

function toChatActivity(message: Message): ChatActivity {
  return {
    lastMessageAt: message.created_at,
    preview:
      message.content?.trim() ||
      (message.attachments.length > 0 ? "Photo or attachment" : "New message"),
  };
}

function latestActivity(
  first?: ChatActivity,
  second?: ChatActivity
): ChatActivity | undefined {
  if (!first) return second;
  if (!second) return first;
  return new Date(second.lastMessageAt).getTime() >
    new Date(first.lastMessageAt).getTime()
    ? second
    : first;
}

function mostRecentMessage(messages: Message[]): Message | undefined {
  return messages.reduce<Message | undefined>(
    (latest, message) =>
      !latest ||
      new Date(message.created_at).getTime() >
        new Date(latest.created_at).getTime()
        ? message
        : latest,
    undefined
  );
}

function isActiveMember(member: Member): boolean {
  return member.block !== true && member.deleted !== true;
}

function isBlockedMember(member: Member): boolean {
  return member.block === true && member.deleted !== true;
}

function isActiveGroup(group: ConversationGroup): boolean {
  return group.block !== true && group.deleted !== true;
}

function isBlockedGroup(group: ConversationGroup): boolean {
  return group.block === true && group.deleted !== true;
}

interface GroupCollections {
  groups: ConversationGroup[];
  blockedGroups: ConversationGroup[];
}

type GroupCollectionAction =
  | { type: "block"; groupIds: string[] }
  | { type: "delete"; groupIds: string[] }
  | { type: "restore"; groupIds: string[] };

function updateGroupCollections(
  current: GroupCollections,
  action: GroupCollectionAction
): GroupCollections {
  const groupIds = new Set(action.groupIds);
  if (action.type === "delete") {
    return {
      groups: current.groups.filter((group) => !groupIds.has(group.id)),
      blockedGroups: current.blockedGroups.filter(
        (group) => !groupIds.has(group.id)
      ),
    };
  }

  if (action.type === "restore") {
    const restoredGroups = current.blockedGroups
      .filter((group) => groupIds.has(group.id))
      .map((group) => ({ ...group, block: false, deleted: false }));
    return {
      groups: [
        ...current.groups.filter((group) => !groupIds.has(group.id)),
        ...restoredGroups,
      ],
      blockedGroups: current.blockedGroups.filter(
        (group) => !groupIds.has(group.id)
      ),
    };
  }

  const newlyBlocked = current.groups
    .filter((group) => groupIds.has(group.id))
    .map((group) => ({ ...group, block: true, deleted: false }));

  return {
    groups: current.groups.filter((group) => !groupIds.has(group.id)),
    blockedGroups: [
      ...current.blockedGroups.filter((group) => !groupIds.has(group.id)),
      ...newlyBlocked,
    ],
  };
}

function toChatMessage(
  message: Message,
  currentUserId: string,
  isGroupConversation = false
): ChatMessageItem | null {
  const isMine = message.sender_id === currentUserId;
  if (isMine ? message.user_delete : message.link_delete) return null;

  return {
    ...message,
    id: message.id,
    sender_id: message.sender_id,
    content: message.content,
    attachments: getMessageAttachments(message),
    created_at: message.created_at,
    delivery_status: isGroupConversation
      ? undefined
      : message.is_read
        ? "read"
        : undefined,
    sender_name: message.name ?? null,
  };
}

function toVisibleChatMessages(
  messages: Message[],
  currentUserId: string,
  isGroupConversation = false
): ChatMessageItem[] {
  return messages
    .map((message) =>
      toChatMessage(message, currentUserId, isGroupConversation)
    )
    .filter((message): message is ChatMessageItem => message !== null);
}

function toAnnouncementChatMessage(
  announcement: AdminMessageRead
): ChatMessageItem {
  return {
    id: announcement.id,
    conversation_id: ANNOUNCEMENT_CHAT_ID,
    sender_id: process.env.NEXT_PUBLIC_ADMIN_ID ?? "servenext-admin",
    name: "ServeNext",
    content: announcement.content,
    text_alignment: announcement.text_alignment,
    text_bold: announcement.text_bold,
    text_italic: announcement.text_italic,
    text_runs: announcement.text_runs,
    attachments: announcement.attachments,
    user_delete: false,
    link_delete: false,
    is_read: announcement.is_read,
    created_at: announcement.created_at,
    sender_name: "ServeNext",
  };
}

function applyGroupReadStatuses(
  messages: ChatMessageItem[],
  senderId: string,
  readMessageIds: ReadonlySet<string>
): ChatMessageItem[] {
  return messages.map((message) =>
    message.sender_id === senderId
      ? {
          ...message,
          delivery_status: readMessageIds.has(message.id) ? "read" : "sent",
        }
      : message
  );
}

export default function HomePage({
  authenticatedUserId,
  currentUser: initialCurrentUser,
  members: initialMembers,
  groups: initialGroups,
  membersError: initialMembersError,
  initialTheme,
  initialView = "conversation",
}: HomePageProps) {
  const { setAuthenticatedId } = useApp();
  const router = useRouter();

  const [unreadSummaries, setUnreadSummaries] = useState<
    Awaited<ReturnType<typeof getUnreadConversationSummaries>>
  >({});
  const [adminMessageReads, setAdminMessageReads] = useState<AdminMessageRead[]>(
    []
  );
  const [adminMessagesError, setAdminMessagesError] = useState<string | null>(
    null
  );
  const [unreadError, setUnreadError] = useState<string | null>(null);
  const [activityError, setActivityError] = useState<string | null>(null);
  const [members, setMembers] = useState(() =>
    initialMembers.filter(isActiveMember)
  );
  const [blockedMembers, setBlockedMembers] = useState(() =>
    initialMembers.filter(isBlockedMember)
  );
  const memberCollections = useMemo(
    () => ({ members, blockedMembers }),
    [members, blockedMembers]
  );
  const [optimisticMemberCollections, updateOptimisticMemberCollections] =
    useOptimistic(memberCollections, updateMemberCollections);
  const visibleMembers = optimisticMemberCollections.members;
  const visibleBlockedMembers = optimisticMemberCollections.blockedMembers;
  const [groups, setGroups] = useState(() =>
    initialGroups.filter(isActiveGroup)
  );
  const [blockedGroups, setBlockedGroups] = useState(() =>
    initialGroups.filter(isBlockedGroup)
  );
  const groupCollections = useMemo(
    () => ({ groups, blockedGroups }),
    [groups, blockedGroups]
  );
  const [optimisticGroupCollections, updateOptimisticGroupCollections] =
    useOptimistic(groupCollections, updateGroupCollections);
  const visibleGroups = optimisticGroupCollections.groups;
  const visibleBlockedGroups = optimisticGroupCollections.blockedGroups;
  const availableGroups = useMemo(
    () => [...visibleGroups, ...visibleBlockedGroups],
    [visibleGroups, visibleBlockedGroups]
  );
  const [currentUser, setCurrentUser] = useState(initialCurrentUser);
  const [groupMemberIdsById, setGroupMemberIdsById] = useState<
    Record<string, string[]>
  >({});
  const [groupMembersError, setGroupMembersError] = useState<string | null>(
    null
  );
  const [membersError, setMembersError] = useState<string | null>(
    initialMembersError
  );
  const [isRefreshingMembers, setIsRefreshingMembers] = useState(false);
  const [chatActivity, setChatActivity] = useState<
    Record<string, ChatActivity>
  >({});
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
  const selectedChatIdRef = useRef<string | null>(null);
  useEffect(() => {
    selectedChatIdRef.current = selectedChatId;
  }, [selectedChatId]);
  const [showDeleteHint, setShowDeleteHint] = useState(false);
  const deleteHintTimer = useRef<number | null>(null);
  const seenIncomingMessageIds = useRef(new Set<string>());
  const [preferences, setPreferences] =
    useState<ChatPreferences>(DEFAULT_PREFERENCES);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const [notificationError, setNotificationError] = useState<string | null>(null);
  const loadMemberData = useCallback(async () => {
    const result = await getMembersForUser(authenticatedUserId);
    setMembers(result.members.filter(isActiveMember));
    setBlockedMembers(result.members.filter(isBlockedMember));
    setGroups(result.groups.filter(isActiveGroup));
    setBlockedGroups(result.groups.filter(isBlockedGroup));
    setMembersError(null);
  }, [authenticatedUserId]);
  const refreshMemberData = useCallback(async () => {
    try {
      await loadMemberData();
    } catch (error) {
      console.error("Could not refresh linked members and groups:", error);
      setMembersError(error instanceof Error ? error.message : String(error));
    }
  }, [loadMemberData]);
  const handleRefreshMembers = useCallback(async () => {
    setIsRefreshingMembers(true);
    try {
      await refreshMemberData();
    } finally {
      setIsRefreshingMembers(false);
    }
  }, [refreshMemberData]);
  const memberUserIds = useMemo(
    () => visibleMembers.map((member) => member.user_id),
    [visibleMembers]
  );
  const blockedMemberUserIds = useMemo(
    () => visibleBlockedMembers.map((member) => member.user_id),
    [visibleBlockedMembers]
  );
  const groupIds = useMemo(
    () => availableGroups.map((group) => group.id),
    [availableGroups]
  );
  const groupMemberUserIds = useMemo(
    () => [...new Set(Object.values(groupMemberIdsById).flat())],
    [groupMemberIdsById]
  );
  const presencePeerUserIds = useMemo(
    () =>
      [...new Set([
        ...memberUserIds,
        ...blockedMemberUserIds,
        ...groupMemberUserIds,
      ])],
    [memberUserIds, blockedMemberUserIds, groupMemberUserIds]
  );
  const presence = usePresence(
    authenticatedUserId,
    presencePeerUserIds,
    preferencesLoaded && preferences.showOnlineStatus
  );

  useEffect(() => {
    let active = true;
    setGroupMembersError(null);
    setGroupMemberIdsById({});

    void getGroupMembershipsForUser(authenticatedUserId, groupIds)
      .then((membersByGroup) => {
        if (active) setGroupMemberIdsById(membersByGroup);
      })
      .catch((error: unknown) => {
        if (!active) return;
        console.error("Could not load group members for presence:", error);
        setGroupMembersError(
          error instanceof Error ? error.message : String(error)
        );
      });

    return () => {
      active = false;
    };
  }, [authenticatedUserId, groupIds]);

  const chats: ChatListItem[] = useMemo(
    () => {
      const memberChats: ChatListItem[] = visibleMembers.map((member) => {
        const unread = unreadSummaries[member.user_id];
        const activity = latestActivity(
          chatActivity[member.user_id],
          unread
            ? {
                lastMessageAt: unread.lastMessageAt,
                preview: unread.preview,
              }
            : undefined
        );

        return {
          id: member.user_id,
          title: member.full_name?.trim() || member.email || "Member",
          subtitle: member.email,
          phoneNumber: member.phone_number ?? null,
          avatarUrl: member.profile_image ?? null,
          kind: "member" as const,
          preview:
            activity?.preview ??
            member.email ??
            member.phone_number ??
            "Linked member",
          unreadCount:
            unread?.unreadCount ?? 0,
          lastMessageAt: activity?.lastMessageAt ?? null,
          isOnline: presence.onlineUserIds.has(member.user_id),
          lastSeenAt: presence.lastSeenByUserId[member.user_id] ?? null,
        };
      });

      const groupChats: ChatListItem[] = visibleGroups.map((group) => {
        const unread = unreadSummaries[group.id];
        const activity = latestActivity(
          chatActivity[group.id],
          unread
            ? {
                lastMessageAt: unread.lastMessageAt,
                preview: unread.preview,
              }
            : undefined
        );
        const groupMemberIds = groupMemberIdsById[group.id] ?? [];
        const hasLoadedGroupMembers = Object.prototype.hasOwnProperty.call(
          groupMemberIdsById,
          group.id
        );
        const isCurrentUserOnline =
          groupMemberIds.includes(authenticatedUserId) &&
          preferencesLoaded &&
          preferences.showOnlineStatus &&
          !presence.ownStatusError;
        return {
          id: group.id,
          title: group.name,
          subtitle: group.description ?? null,
          avatarUrl: group.group_logo ?? null,
          kind: "group" as const,
          createdBy: group.created_by,
          preview: activity?.preview ?? group.description ?? "Group conversation",
          lastMessageAt: activity?.lastMessageAt ?? group.created_at ?? null,
          unreadCount: unread?.unreadCount ?? 0,
          membersCount: hasLoadedGroupMembers
            ? groupMemberIds.length
            : undefined,
          onlineMembersCount: !hasLoadedGroupMembers || groupMembersError
            ? undefined
            : groupMemberIds.filter((memberId) =>
                presence.onlineUserIds.has(memberId)
              ).length + (isCurrentUserOnline ? 1 : 0),
        };
      });

      const latestAnnouncement =
        adminMessageReads[adminMessageReads.length - 1];
      const announcementChat: ChatListItem = {
        id: ANNOUNCEMENT_CHAT_ID,
        title: "Announcements",
        subtitle: "Updates from ServeNext",
        avatarUrl: "/servenext-logo.png",
        kind: "announcement",
        preview:
          latestAnnouncement?.content?.trim() ||
          (latestAnnouncement?.attachments.length
            ? "Photo or attachment"
            : adminMessagesError || "Messages from ServeNext"),
        unreadCount: adminMessageReads.filter((message) => !message.is_read)
          .length,
        lastMessageAt: latestAnnouncement?.created_at ?? null,
      };

      return [...memberChats, ...groupChats, announcementChat].sort(
          (left, right) => {
            const leftHasUnread = (left.unreadCount ?? 0) > 0;
            const rightHasUnread = (right.unreadCount ?? 0) > 0;
            if (leftHasUnread !== rightHasUnread) {
              return leftHasUnread ? -1 : 1;
            }

            const activityDifference =
              new Date(right.lastMessageAt ?? 0).getTime() -
              new Date(left.lastMessageAt ?? 0).getTime();
            if (activityDifference !== 0) return activityDifference;
            return (right.unreadCount ?? 0) - (left.unreadCount ?? 0);
          }
      );
    },
    [
      visibleMembers,
      visibleGroups,
      groupMemberIdsById,
      authenticatedUserId,
      preferencesLoaded,
      preferences.showOnlineStatus,
      presence.onlineUserIds,
      presence.ownStatusError,
      groupMembersError,
      unreadSummaries,
      chatActivity,
      adminMessageReads,
      adminMessagesError,
      presence.onlineUserIds,
      presence.lastSeenByUserId,
    ]
  );
  const blockedChats: ChatListItem[] = useMemo(
    () =>
      visibleBlockedMembers.map((member) => {
        const unread = unreadSummaries[member.user_id];
        const activity = latestActivity(
          chatActivity[member.user_id],
          unread
            ? {
                lastMessageAt: unread.lastMessageAt,
                preview: unread.preview,
              }
            : undefined
        );

        return {
          id: member.user_id,
          title: member.full_name?.trim() || member.email || "Member",
          subtitle: member.email,
          phoneNumber: member.phone_number ?? null,
          avatarUrl: member.profile_image ?? null,
          kind: "member" as const,
          preview: activity?.preview ?? member.email ?? "Member",
          unreadCount: unread?.unreadCount ?? 0,
          lastMessageAt: activity?.lastMessageAt ?? null,
          isOnline: presence.onlineUserIds.has(member.user_id),
          lastSeenAt: presence.lastSeenByUserId[member.user_id] ?? null,
        };
      }),
    [
      visibleBlockedMembers,
      unreadSummaries,
      chatActivity,
      presence.onlineUserIds,
      presence.lastSeenByUserId,
    ]
  );
  const blockedGroupChats: ChatListItem[] = useMemo(
    () =>
      visibleBlockedGroups.map((group) => {
        const unread = unreadSummaries[group.id];
        const activity = latestActivity(
          chatActivity[group.id],
          unread
            ? {
                lastMessageAt: unread.lastMessageAt,
                preview: unread.preview,
              }
            : undefined
        );
        const groupMemberIds = groupMemberIdsById[group.id] ?? [];
        const hasLoadedGroupMembers = Object.prototype.hasOwnProperty.call(
          groupMemberIdsById,
          group.id
        );
        const isCurrentUserOnline =
          groupMemberIds.includes(authenticatedUserId) &&
          preferencesLoaded &&
          preferences.showOnlineStatus &&
          !presence.ownStatusError;

        return {
          id: group.id,
          title: group.name,
          subtitle: group.description ?? null,
          avatarUrl: group.group_logo ?? null,
          kind: "group" as const,
          createdBy: group.created_by,
          preview: activity?.preview ?? group.description ?? "Group conversation",
          lastMessageAt: activity?.lastMessageAt ?? group.created_at ?? null,
          unreadCount: unread?.unreadCount ?? 0,
          membersCount: hasLoadedGroupMembers
            ? groupMemberIds.length
            : undefined,
          onlineMembersCount: !hasLoadedGroupMembers || groupMembersError
            ? undefined
            : groupMemberIds.filter((memberId) =>
                presence.onlineUserIds.has(memberId)
              ).length + (isCurrentUserOnline ? 1 : 0),
        };
      }),
    [
      visibleBlockedGroups,
      unreadSummaries,
      chatActivity,
      groupMemberIdsById,
      authenticatedUserId,
      preferencesLoaded,
      preferences.showOnlineStatus,
      presence.ownStatusError,
      presence.onlineUserIds,
      groupMembersError,
    ]
  );
  const isLoadingChats = false;
  const chatsError = membersError;

  // ==========================================
  // SHARED STATE
  // ==========================================

  const [activeView, setActiveView] =
    useState<ChatView>(initialView);

  const [leftPanelOverlayOpen, setLeftPanelOverlayOpen] = useState(false);
  const [rightPanelOverlayOpen, setRightPanelOverlayOpen] = useState(false);
  const layoutContainerRef = useRef<HTMLDivElement>(null);
  const leftPanelWidthRef = useRef(LEFT_PANEL_DEFAULT_WIDTH);
  const [leftPanelWidth, setLeftPanelWidth] = useState(
    LEFT_PANEL_DEFAULT_WIDTH
  );
  const [isResizingLeftPanel, setIsResizingLeftPanel] = useState(false);

  const [theme, setTheme] = useState<ChatTheme>(initialTheme);

  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [conversationUserId, setConversationUserId] = useState<string | null>(
    null
  );
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const messagesRef = useRef(messages);
  const messageCacheRef = useRef(new Map<string, CachedConversation>());
  const isRealtimeOffline =
    unreadError === LIVE_CHAT_LIST_ERROR ||
    activityError === LIVE_CHAT_LIST_ERROR ||
    messagesError === LIVE_MESSAGE_ERROR;

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const applyLeftPanelWidth = useCallback((width: number, persist = false) => {
    const clamped = getClampedLeftPanelWidth(width);
    leftPanelWidthRef.current = clamped;
    layoutContainerRef.current?.style.setProperty(
      "--left-panel-width",
      `${clamped}px`
    );
    if (persist) {
      setLeftPanelWidth(clamped);
      try {
        window.localStorage.setItem(
          LEFT_PANEL_WIDTH_STORAGE_KEY,
          String(clamped)
        );
      } catch {
        // Ignore storage errors when persistence is unavailable.
      }
    }
    return clamped;
  }, []);

  useEffect(() => {
    let initialWidth = LEFT_PANEL_DEFAULT_WIDTH;
    try {
      const saved = window.localStorage.getItem(LEFT_PANEL_WIDTH_STORAGE_KEY);
      if (saved) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed) && parsed > 0) initialWidth = parsed;
      }
    } catch {
      // Fall back to default width.
    }
    const clampedInitial = getClampedLeftPanelWidth(initialWidth);
    leftPanelWidthRef.current = clampedInitial;
    layoutContainerRef.current?.style.setProperty(
      "--left-panel-width",
      `${clampedInitial}px`
    );

    const handleWindowResize = () => {
      const clamped = getClampedLeftPanelWidth(leftPanelWidthRef.current);
      leftPanelWidthRef.current = clamped;
      layoutContainerRef.current?.style.setProperty(
        "--left-panel-width",
        `${clamped}px`
      );
    };
    window.addEventListener("resize", handleWindowResize);
    return () => {
      window.removeEventListener("resize", handleWindowResize);
    };
  }, []);

  const handleResizePointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0 && event.pointerType === "mouse") return;
      event.preventDefault();
      const startX = event.clientX;
      const startWidth = leftPanelWidthRef.current;
      setIsResizingLeftPanel(true);

      const previousCursor = document.body.style.cursor;
      const previousUserSelect = document.body.style.userSelect;
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";

      const handlePointerMove = (moveEvent: PointerEvent) => {
        const nextWidth = startWidth + (moveEvent.clientX - startX);
        applyLeftPanelWidth(nextWidth, false);
      };

      const handlePointerEnd = (endEvent: PointerEvent) => {
        const finalWidth = startWidth + (endEvent.clientX - startX);
        applyLeftPanelWidth(finalWidth, true);
        setIsResizingLeftPanel(false);
        document.body.style.cursor = previousCursor;
        document.body.style.userSelect = previousUserSelect;
        window.removeEventListener("pointermove", handlePointerMove);
        window.removeEventListener("pointerup", handlePointerEnd);
        window.removeEventListener("pointercancel", handlePointerEnd);
      };

      window.addEventListener("pointermove", handlePointerMove);
      window.addEventListener("pointerup", handlePointerEnd);
      window.addEventListener("pointercancel", handlePointerEnd);
    },
    [applyLeftPanelWidth]
  );

  const handleResizeKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      const step = event.shiftKey ? 40 : 16;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        applyLeftPanelWidth(leftPanelWidthRef.current - step, true);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        applyLeftPanelWidth(leftPanelWidthRef.current + step, true);
      } else if (event.key === "Home") {
        event.preventDefault();
        applyLeftPanelWidth(LEFT_PANEL_MIN_WIDTH, true);
      } else if (event.key === "End") {
        event.preventDefault();
        applyLeftPanelWidth(LEFT_PANEL_MAX_WIDTH, true);
      }
    },
    [applyLeftPanelWidth]
  );

  const refreshGroupReadStatuses = useCallback(async () => {
    const ownMessageIds = messagesRef.current
      .filter((message) => message.sender_id === authenticatedUserId)
      .map((message) => message.id);
    if (ownMessageIds.length === 0) return;

    const queriedMessageIds = new Set(ownMessageIds);
    const readMessageIds = await getGroupReadMessageIds(
      ownMessageIds,
      authenticatedUserId
    );
    setMessages((current) =>
      current.map((message) =>
        message.sender_id === authenticatedUserId &&
        queriedMessageIds.has(message.id)
          ? {
              ...message,
              delivery_status: readMessageIds.has(message.id)
                ? "read"
                : "sent",
            }
          : message
      )
    );
  }, [authenticatedUserId]);

  const selectedChatKindForCache =
    chats.find((chat) => chat.id === selectedChatId)?.kind ??
    blockedChats.find((chat) => chat.id === selectedChatId)?.kind ??
    blockedGroupChats.find((chat) => chat.id === selectedChatId)?.kind ??
    "member";

  useEffect(() => {
    if (!selectedChatId || conversationUserId !== selectedChatId) return;
    const cache = messageCacheRef.current;
    const cacheKey = `${authenticatedUserId}:${selectedChatKindForCache}:${selectedChatId}`;
    const cachedConversation = cache.get(cacheKey);
    if (cachedConversation) {
      cache.set(cacheKey, {
        ...cachedConversation,
        messages,
        fetchedAt: Date.now(),
      });
    }
    if (cache.size > 20) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey) cache.delete(oldestKey);
    }
  }, [
    authenticatedUserId,
    selectedChatKindForCache,
    selectedChatId,
    conversationUserId,
    messages,
  ]);

  useEffect(() => {
    setAuthenticatedId(authenticatedUserId);
  }, [authenticatedUserId, setAuthenticatedId]);

  useEffect(() => {
    const unlockAudio = () => {
      void unlockSound().catch((error: unknown) => {
        console.error("Could not enable chat sounds:", error);
      });
    };
    document.addEventListener("pointerdown", unlockAudio, { once: true });
    document.addEventListener("keydown", unlockAudio, { once: true });

    return () => {
      document.removeEventListener("pointerdown", unlockAudio);
      document.removeEventListener("keydown", unlockAudio);
      if (deleteHintTimer.current !== null) {
        window.clearTimeout(deleteHintTimer.current);
      }
    };
  }, []);

  useEffect(() => {
    let active = true;

    void getUnreadConversationSummaries(authenticatedUserId)
      .then((summaries) => {
        if (active) {
          setUnreadSummaries(summaries);
          setUnreadError(null);
        }
      })
      .catch((error: unknown) => {
        console.error("Failed to load unread message counts:", error);
        if (active) {
          setUnreadError(
            error instanceof Error ? error.message : String(error)
          );
        }
      });

    return () => {
      active = false;
    };
  }, [authenticatedUserId]);

  useEffect(() => {
    let active = true;

    void getAdminMessages(authenticatedUserId)
      .then((messagesForUser) => {
        if (active) {
          setAdminMessageReads((current) => {
            const alreadyReadIds = new Set(
              current.filter((message) => message.is_read).map(({ id }) => id)
            );
            return messagesForUser.map((message) =>
              alreadyReadIds.has(message.id)
                ? { ...message, is_read: true }
                : message
            );
          });
          const announcementMessages =
            messagesForUser.map(toAnnouncementChatMessage);
          messageCacheRef.current.set(
            `${authenticatedUserId}:announcement:${ANNOUNCEMENT_CHAT_ID}`,
            {
                conversationId: ANNOUNCEMENT_CHAT_ID,
                messages: announcementMessages,
                fetchedAt: Date.now(),
            }
          );
          setAdminMessagesError(null);
        }
      })
      .catch((error: unknown) => {
        if (!active) return;
        console.error("Could not load announcements:", error);
        setAdminMessagesError(
          error instanceof Error ? error.message : String(error)
        );
      });

    return () => {
      active = false;
    };
  }, [authenticatedUserId]);

  useEffect(() => {
    let active = true;
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    const refresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        if (active) void refreshMemberData();
      }, 100);
    };
    const channel = supabase
      .channel(`linked-members:${authenticatedUserId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "links",
          filter: `user_id=eq.${authenticatedUserId}`,
        },
        refresh
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "links",
          filter: `link_user_id=eq.${authenticatedUserId}`,
        },
        refresh
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "user_groups",
          filter: `user_id=eq.${authenticatedUserId}`,
        },
        refresh
      )
      .subscribe((status) => {
        if (active && status === "SUBSCRIBED") {
          void refreshMemberData();
        }
      });

    return () => {
      active = false;
      if (refreshTimer) clearTimeout(refreshTimer);
      void supabase.removeChannel(channel);
    };
  }, [authenticatedUserId, refreshMemberData]);

  useEffect(() => {
    let active = true;
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    const refreshSummaries = () => {
      void getUnreadConversationSummaries(authenticatedUserId)
        .then((summaries) => {
          if (!active) return;
          setUnreadSummaries(summaries);
          setUnreadError(null);
        })
        .catch((error: unknown) => {
          if (!active) return;
          console.error("Failed to refresh unread message counts:", error);
          setUnreadError(
            error instanceof Error ? error.message : String(error)
          );
        });

      void getRecentConversationSummaries(authenticatedUserId)
        .then((summaries) => {
          if (!active) return;
          setChatActivity((current) => {
            const next = { ...current };
            for (const [chatId, summary] of Object.entries(summaries)) {
              const latest = latestActivity(current[chatId], summary);
              if (latest) next[chatId] = latest;
            }
            return next;
          });
          setActivityError(null);
        })
        .catch((error: unknown) => {
          if (!active) return;
          console.error("Failed to refresh recent conversation activity:", error);
          setActivityError(
            error instanceof Error ? error.message : String(error)
          );
        });
    };
    const scheduleRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(refreshSummaries, 200);
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") scheduleRefresh();
    };
    const onWindowFocus = () => scheduleRefresh();
    window.addEventListener("focus", onWindowFocus);
    window.addEventListener("online", scheduleRefresh);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    const channel = supabase
      .channel(`chat-list:${authenticatedUserId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "conversations",
        },
        (payload) => {
          const incomingMessage = payload.new;
          if (
            typeof incomingMessage !== "object" ||
            incomingMessage === null ||
            !("sender_id" in incomingMessage) ||
            typeof incomingMessage.sender_id !== "string" ||
            incomingMessage.sender_id === authenticatedUserId
          ) {
            return;
          }

          const messageId =
            "id" in incomingMessage && typeof incomingMessage.id === "string"
              ? incomingMessage.id
              : null;
          const isNewMessage =
            !messageId || !seenIncomingMessageIds.current.has(messageId);
          const incomingConversationId =
            "conversation_id" in incomingMessage &&
            typeof incomingMessage.conversation_id === "string"
              ? incomingMessage.conversation_id
              : null;
          if (incomingConversationId) {
            const isGroupMessage = availableGroups.some(
              (group) => group.id === incomingConversationId
            );
            const chatId =
              isGroupMessage || !incomingMessage.sender_id
                ? incomingConversationId
                : incomingMessage.sender_id;
            const cacheKey = `${authenticatedUserId}:${isGroupMessage ? "group" : "member"}:${chatId}`;
            const cachedConversation = messageCacheRef.current.get(cacheKey);
            if (cachedConversation) {
              messageCacheRef.current.set(cacheKey, {
                ...cachedConversation,
                fetchedAt: 0,
              });
            }
          }
          if (messageId && isNewMessage) {
            const seenIds = seenIncomingMessageIds.current;
            if (seenIds.size >= 100) {
              const oldestId = seenIds.values().next().value;
              if (oldestId) seenIds.delete(oldestId);
            }
            seenIds.add(messageId);
          }

          if (isNewMessage && preferences.soundNotifications) {
            void playReceivedSound().catch((error: unknown) => {
              console.error("Could not play the received-message sound:", error);
            });
          }

          if (
            isNewMessage &&
            preferences.desktopNotifications &&
            typeof window !== "undefined" &&
            "Notification" in window &&
            window.Notification.permission === "granted"
          ) {
            const group = availableGroups.find(
              (candidate) => candidate.id === incomingConversationId
            );
            const member = visibleMembers.find(
              (candidate) => candidate.user_id === incomingMessage.sender_id
            );
            const targetChatId = group?.id ?? incomingMessage.sender_id;
            const isCurrentChatOpen = selectedChatId === targetChatId;
            const appIsInactive =
              document.visibilityState !== "visible" || !document.hasFocus();

            if (!isCurrentChatOpen && appIsInactive) {
              const senderName =
                "name" in incomingMessage &&
                typeof incomingMessage.name === "string"
                  ? incomingMessage.name.trim()
                  : "";
              const content =
                "content" in incomingMessage &&
                typeof incomingMessage.content === "string"
                  ? decodeMessageContent(incomingMessage.content).content.trim()
                  : "";
              const attachments =
                "attachments" in incomingMessage &&
                Array.isArray(incomingMessage.attachments)
                  ? incomingMessage.attachments
                  : [];
              const body =
                content ||
                (attachments.length > 0 ? "Photo or attachment" : "New message");

              try {
                const notification = new window.Notification(
                  group?.name ||
                    member?.full_name?.trim() ||
                    senderName ||
                    "New message",
                  {
                    body,
                    icon: "/servenext-logo.png",
                    tag: messageId ?? undefined,
                  }
                );
                notification.onclick = () => {
                  window.focus();
                  setSelectedChatId(targetChatId);
                  setActiveView("conversation");
                  notification.close();
                };
              } catch (error) {
                console.error("Could not show a new-message notification:", error);
              }
            }
          }

          scheduleRefresh();
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "conversations",
        },
        scheduleRefresh
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "conversation_message_reads",
        },
        scheduleRefresh
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "conversation_message_reads",
        },
        scheduleRefresh
      )
      .subscribe((status) => {
        if (!active) return;

        if (status === "SUBSCRIBED") {
          setUnreadError((current) =>
            current === LIVE_CHAT_LIST_ERROR ? null : current
          );
          setActivityError((current) =>
            current === LIVE_CHAT_LIST_ERROR ? null : current
          );
          scheduleRefresh();
        } else if (
          status === "CHANNEL_ERROR" ||
          status === "TIMED_OUT" ||
          status === "CLOSED"
        ) {
          setUnreadError(LIVE_CHAT_LIST_ERROR);
          setActivityError(LIVE_CHAT_LIST_ERROR);
        }
      });

    return () => {
      active = false;
      if (refreshTimer) clearTimeout(refreshTimer);
      window.removeEventListener("focus", onWindowFocus);
      window.removeEventListener("online", scheduleRefresh);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      void supabase.removeChannel(channel);
    };
  }, [
    authenticatedUserId,
    preferences.desktopNotifications,
    preferences.soundNotifications,
    availableGroups,
    visibleMembers,
    selectedChatId,
  ]);

  useEffect(() => {
    let active = true;

    void getRecentConversationSummaries(authenticatedUserId)
      .then((summaries) => {
        if (!active) return;
        setChatActivity((current) => {
          const next = { ...current };
          for (const [chatId, summary] of Object.entries(summaries)) {
            const latest = latestActivity(current[chatId], summary);
            if (latest) next[chatId] = latest;
          }
          return next;
        });
        setActivityError(null);
      })
      .catch((error: unknown) => {
        console.error("Failed to load recent conversation activity:", error);
        if (active) {
          setActivityError(
            error instanceof Error ? error.message : String(error)
          );
        }
      });

    return () => {
      active = false;
    };
  }, [authenticatedUserId]);

  useEffect(() => {
    const syncTheme = () => setTheme(getThemeSnapshot());
    return subscribeToTheme(syncTheme);
  }, []);

  // ==========================================
  // RESTORE LOCAL CHAT PREFERENCES
  // ==========================================

  useEffect(() => {
    try {
      const savedPreferences = localStorage.getItem(
        "servenext-chat-preferences"
      );

      if (savedPreferences) {
        const parsed: unknown = JSON.parse(savedPreferences);

        if (
          typeof parsed === "object" &&
          parsed !== null
        ) {
          const saved = parsed as Partial<ChatPreferences>;
          const notificationsGranted =
            "Notification" in window &&
            window.Notification.permission === "granted";

          setPreferences((previous) => ({
            ...previous,
            desktopNotifications:
              notificationsGranted &&
              saved.desktopNotifications === true,
            soundNotifications:
              typeof saved.soundNotifications === "boolean"
                ? saved.soundNotifications
                : previous.soundNotifications,
            readReceipts:
              typeof saved.readReceipts === "boolean"
                ? saved.readReceipts
                : previous.readReceipts,
            showOnlineStatus:
              typeof saved.showOnlineStatus === "boolean"
                ? saved.showOnlineStatus
                : previous.showOnlineStatus,
          }));
        }
      }
    } catch {
      // Keep the default settings if stored preferences
      // cannot be read.
    } finally {
      setPreferencesLoaded(true);
    }
  }, []);

  // ==========================================
  // SELECTED CHAT
  // ==========================================

  const selectedChat =
    chats.find((chat) => chat.id === selectedChatId) ??
    blockedChats.find((chat) => chat.id === selectedChatId) ??
    blockedGroupChats.find((chat) => chat.id === selectedChatId) ??
    null;

  const typingChannelKey =
    selectedChat?.kind === "group"
      ? selectedChat.id
      : selectedChat?.kind === "member" && authenticatedUserId
        ? `dm:${[authenticatedUserId, selectedChat.id].sort().join(":")}`
        : null;
  const typingPeerIds =
    selectedChat?.kind === "group"
      ? groupMemberIdsById[selectedChat.id] ?? []
      : selectedChat?.kind === "member"
        ? [selectedChat.id]
        : [];
  const { typingUserIds, setTyping } = useTyping(
    authenticatedUserId,
    typingChannelKey,
    typingPeerIds
  );

  const updateChatActivity = useCallback(
    (chatId: string, message: Message | undefined) => {
      setChatActivity((current) => {
        if (!message) {
          if (!current[chatId]) return current;
          const next = { ...current };
          delete next[chatId];
          return next;
        }

        const activity = toChatActivity(message);
        const latest = latestActivity(current[chatId], activity);
        return latest
          ? { ...current, [chatId]: latest }
          : current;
      });
    },
    []
  );

  useEffect(() => {
    let active = true;
    let refreshTimer: number | null = null;
    const refreshAnnouncements = () => {
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => {
        refreshTimer = null;
        void getAdminMessages(authenticatedUserId)
          .then((announcementRows) => {
            if (!active) return;
            setAdminMessageReads(announcementRows);
            const announcementMessages =
              announcementRows.map(toAnnouncementChatMessage);
            messageCacheRef.current.set(
              `${authenticatedUserId}:announcement:${ANNOUNCEMENT_CHAT_ID}`,
              {
                conversationId: ANNOUNCEMENT_CHAT_ID,
                messages: announcementMessages,
                fetchedAt: Date.now(),
              }
            );
            updateChatActivity(
              ANNOUNCEMENT_CHAT_ID,
              mostRecentMessage(announcementMessages)
            );
            setAdminMessagesError(null);
            if (selectedChatIdRef.current === ANNOUNCEMENT_CHAT_ID) {
              setMessages(announcementMessages);
              setMessagesError(null);
            }
          })
          .catch((error: unknown) => {
            if (!active) return;
            console.error("Could not refresh announcements:", error);
            const errorMessage =
              error instanceof Error ? error.message : String(error);
            setAdminMessagesError(errorMessage);
            if (selectedChatIdRef.current === ANNOUNCEMENT_CHAT_ID) {
              setMessagesError(errorMessage);
            }
          });
      }, 120);
    };

    const channel = supabase
      .channel(`admin-announcements:${authenticatedUserId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "admin_message_users",
          filter: `user_id=eq.${authenticatedUserId}`,
        },
        refreshAnnouncements
      )
      .subscribe();

    return () => {
      active = false;
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      void supabase.removeChannel(channel);
    };
  }, [authenticatedUserId, updateChatActivity]);

  useEffect(() => {
    let active = true;

    setConversationId(null);
    setConversationUserId(null);
    setMessagesError(null);

    if (!selectedChatId) {
      setMessages([]);
      setIsLoadingMessages(false);
      return () => {
        active = false;
      };
    }

    const chatKind = selectedChat?.kind ?? "member";
    const cacheKey = `${authenticatedUserId}:${chatKind}:${selectedChatId}`;
    const cachedConversation = messageCacheRef.current.get(cacheKey);
    const cachedMessages = cachedConversation?.messages;
    setMessages(cachedMessages ?? []);
    setIsLoadingMessages(cachedConversation === undefined);

    if (selectedChat?.kind === "announcement") {
      setConversationUserId(selectedChatId);
      if (cachedConversation && cachedConversation.fetchedAt > 0) {
        setIsLoadingMessages(false);
        const unreadIds = cachedMessages
          ?.filter((message) => !message.is_read)
          .map(({ id }) => id) ?? [];
        if (unreadIds.length > 0) {
          void markAdminMessagesRead(authenticatedUserId, unreadIds)
            .then(() => {
              if (!active) return;
              const readMessages = (cachedMessages ?? []).map((message) => ({
                ...message,
                is_read: true,
              }));
              setMessages(readMessages);
              setAdminMessageReads((current) =>
                current.map((message) =>
                  unreadIds.includes(message.id)
                    ? { ...message, is_read: true }
                    : message
                )
              );
              messageCacheRef.current.set(cacheKey, {
                conversationId: ANNOUNCEMENT_CHAT_ID,
                messages: readMessages,
                fetchedAt: Date.now(),
              });
            })
            .catch((error: unknown) => {
              if (!active) return;
              console.error("Could not mark cached announcements as read:", error);
              const message =
                error instanceof Error ? error.message : String(error);
              setAdminMessagesError(message);
              setMessagesError(message);
            });
        }

        return () => {
          active = false;
        };
      }

      setIsLoadingMessages(cachedConversation === undefined);

      void getAdminMessages(authenticatedUserId)
        .then(async (announcementRows) => {
          if (!active) return;

          setAdminMessagesError(null);
          setAdminMessageReads(announcementRows);
          const announcementMessages =
            announcementRows.map(toAnnouncementChatMessage);
          setMessages(announcementMessages);
          messageCacheRef.current.set(cacheKey, {
            conversationId: ANNOUNCEMENT_CHAT_ID,
            messages: announcementMessages,
            fetchedAt: Date.now(),
          });
          updateChatActivity(
            selectedChatId,
            mostRecentMessage(announcementMessages)
          );
          setIsLoadingMessages(false);

          const unreadIds = announcementRows
            .filter((announcement) => !announcement.is_read)
            .map(({ id }) => id);
          await markAdminMessagesRead(authenticatedUserId, unreadIds);
          if (!active) return;

          const readRows = announcementRows.map((announcement) => ({
            ...announcement,
            is_read: true,
          }));
          setAdminMessageReads(readRows);
          const readMessages = readRows.map(toAnnouncementChatMessage);
          setMessages(readMessages);
          messageCacheRef.current.set(cacheKey, {
            conversationId: ANNOUNCEMENT_CHAT_ID,
            messages: readMessages,
            fetchedAt: Date.now(),
          });
        })
        .catch((error: unknown) => {
          if (!active) return;
          console.error("Could not load or mark announcements as read:", error);
          const message =
            error instanceof Error ? error.message : String(error);
          setAdminMessagesError(message);
          setMessagesError(message);
          setIsLoadingMessages(false);
        });

      return () => {
        active = false;
      };
    }

    if (cachedConversation && cachedConversation.fetchedAt > 0) {
      setConversationId(cachedConversation.conversationId);
      setConversationUserId(selectedChatId);
      setIsLoadingMessages(false);
      messageCacheRef.current.set(cacheKey, {
        ...cachedConversation,
        fetchedAt: Date.now(),
      });
      const markRead =
        chatKind === "group"
          ? markGroupConversationAsRead(
              cachedMessages?.map((message) => message.id) ?? [],
              authenticatedUserId
            )
          : markConversationMessagesRead(
              cachedConversation.conversationId,
              authenticatedUserId
            );
      void markRead.catch((error: unknown) => {
        if (!active) return;
        console.error("Could not mark cached conversation messages as read:", error);
        setUnreadError(error instanceof Error ? error.message : String(error));
      });

      return () => {
        active = false;
      };
    }

    const loadConversation = () =>
      chatKind === "group"
        ? getGroupConversation(authenticatedUserId, selectedChatId)
        : getConversation(authenticatedUserId, selectedChatId);

    void loadConversation()
      .then(async (conversation) => {
        if (!active) return;
        setConversationId(conversation.conversation_id);
        setConversationUserId(selectedChatId);
        const isGroupConversation = selectedChat?.kind === "group";
        const sortedMessages = (conversationMessages: Message[]) =>
          toVisibleChatMessages(
            conversationMessages,
            authenticatedUserId,
            isGroupConversation
          ).sort(
            (left, right) =>
              new Date(left.created_at).getTime() -
              new Date(right.created_at).getTime()
          );
        const threadMessages = conversation.messages.filter(
          (message) => message.conversation_id === conversation.conversation_id
        );
        if (threadMessages.length !== conversation.messages.length) {
          console.error(
            "Conversation history included messages from a different thread; those messages were excluded."
          );
        }
        setMessages(sortedMessages(threadMessages));
        messageCacheRef.current.set(cacheKey, {
          conversationId: conversation.conversation_id,
          messages: sortedMessages(threadMessages),
          fetchedAt: Date.now(),
        });
        updateChatActivity(
          selectedChatId,
          mostRecentMessage(threadMessages)
        );
        setIsLoadingMessages(false);

        try {
          let groupReadMessageIds = new Set<string>();
          if (isGroupConversation) {
            await markGroupConversationAsRead(
              threadMessages.map((message) => message.id),
              authenticatedUserId
            );
            groupReadMessageIds = await getGroupReadMessageIds(
              threadMessages
                .filter((message) => message.sender_id === authenticatedUserId)
                .map((message) => message.id),
              authenticatedUserId
            );
          } else {
            await markConversationMessagesRead(
              conversation.conversation_id,
              authenticatedUserId
            );
          }
          if (!active) return;

          setMessages(
            isGroupConversation
              ? applyGroupReadStatuses(
                  sortedMessages(threadMessages),
                  authenticatedUserId,
                  groupReadMessageIds
                )
              : sortedMessages(
                  threadMessages.map((message) =>
                    message.sender_id === authenticatedUserId
                      ? message
                      : { ...message, is_read: true }
                  )
                )
          );
          void getUnreadConversationSummaries(authenticatedUserId)
            .then((summaries) => {
              if (!active) return;
              setUnreadSummaries(summaries);
              setUnreadError(null);
            })
            .catch((error: unknown) => {
              if (!active) return;
              console.error("Failed to refresh unread message counts:", error);
              setUnreadError(
                error instanceof Error ? error.message : String(error)
              );
            });
        } catch (error) {
          if (!active) return;
          console.error("Could not mark conversation messages as read:", error);
          setUnreadError(
            error instanceof Error ? error.message : String(error)
          );
        }
      })
      .catch((error: unknown) => {
        console.error("Failed to load conversation:", error);
        if (active) {
          const message =
            error instanceof Error
              ? error.message
              : "Could not load this conversation.";
          setMessagesError(
            messageCacheRef.current.has(cacheKey)
              ? `Could not refresh the conversation. Showing saved messages. ${message}`
              : message
          );
        }
      })
      .finally(() => {
        if (active) setIsLoadingMessages(false);
      });

    return () => {
      active = false;
    };
  }, [
    authenticatedUserId,
    selectedChatId,
    selectedChat?.kind,
    updateChatActivity,
  ]);

  useEffect(() => {
    if (!conversationId || !selectedChatId) return;

    let active = true;
    const channel = supabase
      .channel(`conversation:${conversationId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "conversations",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          if (!active) return;

          void hydrateRealtimeMessage(payload.new)
            .then((message: Message) => {
              if (!active) return;
              const isGroupConversation = selectedChat?.kind === "group";
              const visibleMessage = toChatMessage(
                message,
                authenticatedUserId,
                isGroupConversation
              );
              if (!visibleMessage) return;
              if (selectedChatId) {
                updateChatActivity(selectedChatId, message);
              }

              setMessages((current) => {
                if (current.some((item) => item.id === message.id)) {
                  return current;
                }

                return [...current, visibleMessage].sort(
                  (left, right) =>
                    new Date(left.created_at).getTime() -
                    new Date(right.created_at).getTime()
                );
              });

              const markAsRead =
                message.sender_id === authenticatedUserId
                  ? Promise.resolve()
                  : selectedChat?.kind === "group"
                    ? markGroupConversationAsRead(
                        [message.id],
                        authenticatedUserId
                      )
                    : markConversationMessagesRead(
                        conversationId,
                        authenticatedUserId
                      );

              void markAsRead
                .then(() =>
                  getUnreadConversationSummaries(authenticatedUserId)
                )
                .then((summaries) => {
                  if (active) {
                    setUnreadSummaries(summaries);
                    setUnreadError(null);
                  }
                })
                .catch((error: unknown) => {
                  if (!active) return;
                  console.error("Failed to mark the open conversation read:", error);
                  setUnreadError(
                    error instanceof Error ? error.message : String(error)
                  );
                });
            })
            .catch((error: unknown) => {
              if (!active) return;

              console.error("Could not load a new message:", error);
              setMessagesError("A new message could not be displayed.");
            });
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "conversations",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          if (!active || selectedChat?.kind === "group") return;

          void hydrateRealtimeMessage(payload.new)
            .then((message) => {
              if (!active) return;
              const visibleMessage = toChatMessage(
                message,
                authenticatedUserId
              );
              setMessages((current) =>
                visibleMessage
                  ? current.map((item) =>
                      item.id === message.id ? visibleMessage : item
                    )
                  : current.filter((item) => item.id !== message.id)
              );
            })
            .catch((error: unknown) => {
              if (!active) return;
              console.error("Could not refresh a message read receipt:", error);
              setUnreadError(
                error instanceof Error ? error.message : String(error)
              );
            });
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "conversation_message_reads",
        },
        () => {
          if (!active || selectedChat?.kind !== "group") return;

          void refreshGroupReadStatuses().catch((error: unknown) => {
            if (!active) return;
            console.error("Could not refresh group read receipts:", error);
            setUnreadError(
              error instanceof Error ? error.message : String(error)
            );
          });
        }
      )
      .subscribe((status) => {
        if (!active) return;

        if (status === "SUBSCRIBED") {
          setMessagesError((current) =>
            current === LIVE_MESSAGE_ERROR ? null : current
          );
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setMessagesError(LIVE_MESSAGE_ERROR);
        }
      });

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [
    authenticatedUserId,
    conversationId,
    selectedChatId,
    selectedChat?.kind,
    updateChatActivity,
    refreshGroupReadStatuses,
  ]);

  // ==========================================
  // OPEN CONVERSATION
  // ==========================================

  const handleSelectChat = (chatId: string) => {
    setSelectedChatId(chatId);
    setActiveView("conversation");
    if (deleteHintTimer.current !== null) {
      window.clearTimeout(deleteHintTimer.current);
      deleteHintTimer.current = null;
    }

    const isMemberChat =
      chats.some((chat) => chat.id === chatId && chat.kind === "member") ||
      blockedChats.some((chat) => chat.id === chatId);
    setShowDeleteHint(isMemberChat);
    if (isMemberChat) {
      deleteHintTimer.current = window.setTimeout(() => {
        setShowDeleteHint(false);
        deleteHintTimer.current = null;
      }, 5000);
    }
  };

  const handleSendMessage = async (
    recipientUserId: string,
    payload: ChatInputPayload
  ) => {
    if (
      !conversationId ||
      conversationUserId !== recipientUserId ||
      selectedChatId !== recipientUserId
    ) {
      throw new Error("The conversation is still loading. Please try again.");
    }

    if (selectedChat?.kind === "group") {
      const groupMemberIds = groupMemberIdsById[recipientUserId];
      if (!groupMemberIds) {
        throw new Error("Group members are still loading. Please try again.");
      }

      const memberIds = [...new Set(groupMemberIds)];
      if (!memberIds.includes(authenticatedUserId)) {
        throw new Error("Your account is not listed as a member of this group.");
      }

      const groupMessages = await sendGroupMessage(
        {
          conversation_id: recipientUserId,
          member_ids: memberIds,
          content: payload.content || null,
          text_alignment: payload.text_alignment,
          text_bold: payload.text_bold,
          text_italic: payload.text_italic,
          text_runs: payload.text_runs,
          name: currentUser.name,
        },
        payload.attachments
      );

      const currentMessageIds = new Set(messages.map((message) => message.id));
      const newGroupMessages = groupMessages.filter(
        (message) => !currentMessageIds.has(message.id)
      );
      const hydratedGroupMessages = await Promise.all(
        newGroupMessages.map(async (message) => ({
          ...message,
          ...(await hydrateRealtimeMessage(message)),
        }))
      );
      const visibleMessages = toVisibleChatMessages(
        hydratedGroupMessages,
        authenticatedUserId,
        true
      );

      const latestGroupMessage = mostRecentMessage(groupMessages);
      if (latestGroupMessage) {
        updateChatActivity(recipientUserId, latestGroupMessage);
      }

      setMessages((current) => {
        const messagesById = new Map(
          current.map((message) => [message.id, message])
        );
        for (const message of visibleMessages) {
          if (!messagesById.has(message.id)) {
            messagesById.set(message.id, message);
          }
        }

        return [...messagesById.values()].sort(
          (left, right) =>
            new Date(left.created_at).getTime() -
            new Date(right.created_at).getTime()
        );
      });
      return;
    }

    const sentMessage = await sendConversationMessage(
      conversationId,
      authenticatedUserId,
      payload
    );
    updateChatActivity(recipientUserId, sentMessage);
    const visibleMessage = toChatMessage(
      sentMessage,
      authenticatedUserId,
      false
    );
    if (visibleMessage) {
      setMessages((current) =>
        current.some((message) => message.id === visibleMessage.id)
          ? current
          : [...current, visibleMessage].sort(
              (left, right) =>
                new Date(left.created_at).getTime() -
                new Date(right.created_at).getTime()
            )
      );
    }
  };

  const handleForwardMessages = async (
    messageIds: string[],
    recipientIds: string[]
  ): Promise<ForwardMessagesResult> =>
    forwardMessages({
      p_user_id: authenticatedUserId,
      p_message_ids: messageIds,
      p_recipient_ids: recipientIds,
    });

  const handleCreateGroup = async (
    name: string,
    description: string,
    participantUserIds: string[],
    groupLogo: File | null,
    addMemeber: boolean
  ) => {
    await createGroup(
      {
        name,
        description,
        user_ids: participantUserIds,
        group_logo: null,
        addMemeber,
      },
      groupLogo
    );
    await refreshMemberData();
    setSelectedChatId(null);
    setActiveView("conversation");
  };

  const handleAddGroupMembers = async (
    groupId: string,
    memberIds: string[]
  ) => {
    await addGroupMembers({
      group_id: groupId,
      user_ids: memberIds,
    });
    setGroupMemberIdsById((current) => ({
      ...current,
      [groupId]: [...new Set([...(current[groupId] ?? []), ...memberIds])],
    }));
  };

  const handleBlockMembers = async (memberIds: string[]) => {
    const ids = [...new Set(memberIds)];
    if (
      ids.length === 0 ||
      ids.some((id) => !members.some((member) => member.user_id === id))
    ) {
      throw new Error("Choose one or more active members to block.");
    }

    const newlyBlocked = members
      .filter((member) => ids.includes(member.user_id))
      .map((member) => ({ ...member, block: true, deleted: false }));

    return new Promise<void>((resolve, reject) => {
      startTransition(async () => {
        updateOptimisticMemberCollections({ type: "block", memberIds: ids });
        try {
          await blockMemebers({
            userId: authenticatedUserId,
            memberIds: ids,
          });
          setMembers((current) =>
            current.filter((member) => !ids.includes(member.user_id))
          );
          setBlockedMembers((current) => [
            ...current.filter((member) => !ids.includes(member.user_id)),
            ...newlyBlocked,
          ]);
          await refreshMemberData();
          resolve();
        } catch (error) {
          await refreshMemberData();
          reject(error);
        }
      });
    });
  };

  const handlePermanentlyDeleteMembers = async (memberIds: string[]) => {
    const ids = [...new Set(memberIds)];
    if (
      ids.length === 0 ||
      ids.some(
        (id) => !blockedMembers.some((member) => member.user_id === id)
      )
    ) {
      throw new Error("Choose one or more blocked members to delete.");
    }

    return new Promise<void>((resolve, reject) => {
      startTransition(async () => {
        updateOptimisticMemberCollections({ type: "delete", memberIds: ids });
        try {
          await permanentlyDeleteMembers({
            userId: authenticatedUserId,
            memberIds: ids,
          });
          setBlockedMembers((current) =>
            current.filter((member) => !ids.includes(member.user_id))
          );
          await refreshMemberData();
          resolve();
        } catch (error) {
          await refreshMemberData();
          reject(error);
        }
      });
    });
  };

  const handleRestoreMembers = async (memberIds: string[]) => {
    const ids = [...new Set(memberIds)];
    if (
      ids.length === 0 ||
      ids.some((id) => !blockedMembers.some((member) => member.user_id === id))
    ) {
      throw new Error("Choose one or more blocked members to restore.");
    }

    return new Promise<void>((resolve, reject) => {
      startTransition(async () => {
        updateOptimisticMemberCollections({ type: "restore", memberIds: ids });
        try {
          await restoreMembers({
            userId: authenticatedUserId,
            memberIds: ids,
          });
          const restoredMembers = blockedMembers
            .filter((member) => ids.includes(member.user_id))
            .map((member) => ({ ...member, block: false, deleted: false }));
          setBlockedMembers((current) =>
            current.filter((member) => !ids.includes(member.user_id))
          );
          setMembers((current) => [
            ...current.filter((member) => !ids.includes(member.user_id)),
            ...restoredMembers,
          ]);
          await refreshMemberData();
          resolve();
        } catch (error) {
          await refreshMemberData();
          reject(error);
        }
      });
    });
  };

  const handleManageGroups = async (
    groupIds: string[],
    action: "block" | "delete"
  ) => {
    const ids = [...new Set(groupIds)];
    if (
      ids.length === 0 ||
      ids.some((id) => !groups.some((group) => group.id === id))
    ) {
      throw new Error("Choose one or more active groups.");
    }

    const newlyBlocked = groups
      .filter((group) => ids.includes(group.id))
      .map((group) => ({ ...group, block: true, deleted: false }));

    return new Promise<void>((resolve, reject) => {
      startTransition(async () => {
        updateOptimisticGroupCollections({ type: action, groupIds: ids });
        try {
          if (action === "block") {
            await blockGroups({
              userId: authenticatedUserId,
              groupIds: ids,
            });
            setGroups((current) =>
              current.filter((group) => !ids.includes(group.id))
            );
            setBlockedGroups((current) => [
              ...current.filter((group) => !ids.includes(group.id)),
              ...newlyBlocked,
            ]);
          } else {
            await deleteGroups({
              userId: authenticatedUserId,
              groupIds: ids,
            });
            setGroups((current) =>
              current.filter((group) => !ids.includes(group.id))
            );
            setBlockedGroups((current) =>
              current.filter((group) => !ids.includes(group.id))
            );
          }
          await refreshMemberData();
          resolve();
        } catch (error) {
          await refreshMemberData();
          reject(error);
        }
      });
    });
  };

  const handleBlockGroups = (groupIds: string[]) =>
    handleManageGroups(groupIds, "block");
  const handleDeleteGroups = (groupIds: string[]) =>
    handleManageGroups(groupIds, "delete");

  const handleRestoreGroups = async (groupIds: string[]) => {
    const ids = [...new Set(groupIds)];
    if (
      ids.length === 0 ||
      ids.some((id) => !blockedGroups.some((group) => group.id === id))
    ) {
      throw new Error("Choose one or more blocked groups to restore.");
    }

    return new Promise<void>((resolve, reject) => {
      startTransition(async () => {
        updateOptimisticGroupCollections({ type: "restore", groupIds: ids });
        try {
          await restoreGroups({
            userId: authenticatedUserId,
            groupIds: ids,
          });
          const restored = blockedGroups
            .filter((group) => ids.includes(group.id))
            .map((group) => ({ ...group, block: false, deleted: false }));
          setBlockedGroups((current) =>
            current.filter((group) => !ids.includes(group.id))
          );
          setGroups((current) => [
            ...current.filter((group) => !ids.includes(group.id)),
            ...restored,
          ]);
          await refreshMemberData();
          resolve();
        } catch (error) {
          await refreshMemberData();
          reject(error);
        }
      });
    });
  };

  const handleUpdateProfile = async (
    name: string,
    profileImage: File | null
  ) => {
    const updatedProfile = await updateCurrentProfile(
      authenticatedUserId,
      name,
      profileImage
    );
    setCurrentUser((current) => ({
      ...current,
      name: updatedProfile.name,
      avatarPath: updatedProfile.avatarPath,
      avatarUrl: updatedProfile.avatarUrl,
    }));
    return updatedProfile;
  };

  const handleDeleteMessage = async (
    chatId: string,
    messageId: string,
    mode: "for-me" | "permanently"
  ) => {
    if (!conversationId || selectedChatId !== chatId) {
      throw new Error("The conversation is not ready. Please try again.");
    }

    await deleteConversationMessage(
      conversationId,
      messageId,
      authenticatedUserId,
      mode
    );

    setMessages((current) =>
      current.filter((message) => message.id !== messageId)
    );

    void getRecentConversationSummaries(authenticatedUserId)
      .then((summaries) => {
        setChatActivity((current) => {
          const next = { ...current };
          if (summaries[chatId]) {
            next[chatId] = summaries[chatId];
          } else {
            delete next[chatId];
          }
          return next;
        });
        setActivityError(null);
      })
      .catch((error: unknown) => {
        console.error("Could not refresh chat activity after deletion:", error);
        setActivityError(error instanceof Error ? error.message : String(error));
      });

    void getUnreadConversationSummaries(authenticatedUserId)
      .then((summaries) => {
        setUnreadSummaries(summaries);
        setUnreadError(null);
      })
      .catch((error: unknown) => {
        console.error("Could not refresh unread messages after deletion:", error);
        setUnreadError(error instanceof Error ? error.message : String(error));
      });
  };

  // ==========================================
  // OPEN SETTINGS
  // ==========================================

  const handleOpenSettings = () => {
    setActiveView("settings");
  };

  const handleOpenUpdate = () => {
    setActiveView("update");
  };

  const handleOpenHome = () => {
    setSelectedChatId(null);
    setActiveView("conversation");
  };

  // ==========================================
  // MOBILE BACK NAVIGATION
  // ==========================================

  const handleBack = () => {
    if (activeView !== "conversation") {
      setActiveView("conversation");
      return;
    }

    setSelectedChatId(null);
  };

  // ==========================================
  // THEME
  // ==========================================

  const handleThemeChange = (nextTheme: ChatTheme) => {
    setAppTheme(nextTheme);
  };

  const handleSignOut = async () => {
    setIsSigningOut(true);
    setSignOutError(null);

    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;

      setAuthenticatedId(null);
      router.replace("/");
    } catch (error) {
      console.error("Failed to sign out:", error);
      setSignOutError("Could not sign out. Please try again.");
    } finally {
      setIsSigningOut(false);
    }
  };

  // ==========================================
  // CHAT PREFERENCES
  // ==========================================

  const savePreferences = (nextPreferences: ChatPreferences) => {
    setPreferences(nextPreferences);

    try {
      localStorage.setItem(
        "servenext-chat-preferences",
        JSON.stringify(nextPreferences)
      );
    } catch {
      // Preferences still work in the current session.
    }
  };

  const handlePreferencesChange = (
    nextPreferences: ChatPreferences
  ) => {
    const enablingDesktopNotifications =
      nextPreferences.desktopNotifications &&
      !preferences.desktopNotifications;

    if (enablingDesktopNotifications) {
      if (!("Notification" in window)) {
        setNotificationError("This browser does not support desktop notifications.");
        return;
      }

      if (window.Notification.permission === "denied") {
        setNotificationError(
          "Notifications are blocked by your browser. Allow them in browser settings, then try again."
        );
        return;
      }

      if (window.Notification.permission === "default") {
        setNotificationError(null);
        void window.Notification.requestPermission()
          .then((permission) => {
            if (permission !== "granted") {
              setNotificationError(
                "Allow notifications in your browser to receive new-message alerts."
              );
              return;
            }

            setNotificationError(null);
            savePreferences(nextPreferences);
          })
          .catch((error: unknown) => {
            console.error("Could not request notification permission:", error);
            setNotificationError(
              "Could not enable notifications. Please try again."
            );
          });
        return;
      }
    }

    setNotificationError(null);
    savePreferences(nextPreferences);
  };

  // ==========================================
  // RESPONSIVE NAVIGATION
  // ==========================================

  const showLeftPanelOnMobile =
    activeView === "conversation" &&
    selectedChatId === null;
  const shouldShowBottomNavigation =
    activeView === "settings" ||
    activeView === "update" ||
    showLeftPanelOnMobile;

  return (
    <main
      data-theme={theme}
      className={`page-navigation-enter touch-pan-y h-[100dvh] w-full overflow-hidden p-0 ${
        theme === "dark"
          ? "bg-[#090714]"
          : "bg-[#F8F7FC]"
      }`}
    >
      {isRealtimeOffline && (
        <div
          role="alert"
          aria-live="assertive"
          className="fixed left-1/2 top-4 z-[100] flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center gap-3 rounded-2xl border border-red-200 bg-white p-4 text-left shadow-xl dark:border-red-900/70 dark:bg-[#201A35]"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-300">
            <WifiOff aria-hidden="true" size={21} />
          </span>
          <span>
            <span className="block text-sm font-bold text-[#191329] dark:text-[#F5F3FF]">
              You&apos;re offline
            </span>
            <span className="mt-1 block text-xs leading-5 text-slate-600 dark:text-[#AAA3BB]">
              You must be online to receive messages and conversation updates.
              Reconnect to resume them.
            </span>
          </span>
        </div>
      )}
      <div
        ref={layoutContainerRef}
        className={`flex h-full w-full overflow-hidden ${
          theme === "dark" ? "bg-[#090714]" : "bg-white"
        }`}
      >
        {/* ===================================
            LEFT PANEL
        ==================================== */}

        <aside
          className={`${
            showLeftPanelOnMobile
              ? "flex"
              : "hidden"
          } h-full w-full shrink-0 md:flex md:w-[var(--left-panel-width,380px)] md:border-r ${
            theme === "dark" ? "md:border-[#302844]" : "md:border-[#E8E2F0]"
          }`}
        >
          <LeftPanel
            currentUser={currentUser}
            chats={chats}
            selectedChatId={selectedChatId}
            theme={theme}
            isLoading={isLoadingChats}
            error={chatsError}
            activityError={
              activityError === LIVE_CHAT_LIST_ERROR ? null : activityError
            }
            unreadError={
              unreadError === LIVE_CHAT_LIST_ERROR ? null : unreadError
            }
            onSelectChat={handleSelectChat}
            onBlockMembers={handleBlockMembers}
            onBlockGroups={handleBlockGroups}
            onDeleteGroups={handleDeleteGroups}
            onNewGroup={() => setActiveView("create-group")}
            onOpenSettings={handleOpenSettings}
            onOpenUpdate={handleOpenUpdate}
            onRefreshMembers={handleRefreshMembers}
            isRefreshingMembers={isRefreshingMembers}
            onOverlayVisibilityChange={setLeftPanelOverlayOpen}
          />
        </aside>

        {/* RESIZE HANDLE (Desktop) */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize conversation list"
          aria-valuemin={LEFT_PANEL_MIN_WIDTH}
          aria-valuemax={LEFT_PANEL_MAX_WIDTH}
          aria-valuenow={leftPanelWidth}
          tabIndex={0}
          title="Drag to resize sidebar (double-click to reset)"
          onPointerDown={handleResizePointerDown}
          onKeyDown={handleResizeKeyDown}
          onDoubleClick={() =>
            applyLeftPanelWidth(LEFT_PANEL_DEFAULT_WIDTH, true)
          }
          className="group relative z-20 -ml-[3px] -mr-[3px] hidden h-full w-[7px] shrink-0 cursor-col-resize touch-none select-none items-center justify-center outline-none md:flex"
        >
          <span
            aria-hidden="true"
            className={`h-full w-[2px] transition-colors duration-150 ${
              isResizingLeftPanel
                ? theme === "dark"
                  ? "bg-[#A78BFA]"
                  : "bg-[#7C3AED]"
                : theme === "dark"
                  ? "bg-transparent group-hover:bg-[#A78BFA]/70 group-focus-visible:bg-[#A78BFA]"
                  : "bg-transparent group-hover:bg-[#7C3AED]/70 group-focus-visible:bg-[#7C3AED]"
            }`}
          />
        </div>

        {/* ===================================
            RIGHT PANEL
        ==================================== */}

        <section
          className={`${
            showLeftPanelOnMobile
              ? "hidden"
              : "flex"
          } min-w-0 h-full flex-1 md:flex`}
        >
          <RightPanel
            currentUser={currentUser}
            members={visibleMembers}
            blockedMembers={visibleBlockedMembers}
            blockedGroups={visibleBlockedGroups}
            membersError={membersError}
            groupMemberIds={
              selectedChat?.kind === "group"
                ? groupMemberIdsById[selectedChat.id]
                : undefined
            }
            groupMembersError={groupMembersError}
            chat={selectedChat}
            messages={
              selectedChat && selectedChat.id === selectedChatId
                ? messages
                : []
            }
            isLoadingMessages={
              isLoadingMessages ||
              Boolean(selectedChat && conversationUserId !== selectedChat.id)
            }
            messagesError={messagesError}
            isConversationReady={
              Boolean(conversationId) &&
              conversationUserId === selectedChatId
            }
            view={activeView}
            theme={theme}
            preferences={preferences}
            notificationError={notificationError}
            showDeleteHint={showDeleteHint}
            presenceLoading={presence.isLoading}
            presenceError={
              presence.error ??
              (groupMembersError
                ? "Group online status is temporarily unavailable."
                : null)
            }
            ownPresenceError={presence.ownStatusError}
            presenceNow={presence.now}
            typingUserIds={typingUserIds}
            onTypingChange={setTyping}
            onBack={handleBack}
            onSelectMemberChat={handleSelectChat}
            onSelectGroupChat={handleSelectChat}
            onPermanentlyDeleteMembers={handlePermanentlyDeleteMembers}
            onRestoreMembers={handleRestoreMembers}
            onRestoreGroups={handleRestoreGroups}
            onSendMessage={
              selectedChat?.kind === "announcement"
                ? undefined
                : handleSendMessage
            }
            onDeleteMessage={
              selectedChat?.kind === "announcement"
                ? undefined
                : handleDeleteMessage
            }
            onForwardMessages={
              selectedChat?.kind === "announcement"
                ? undefined
                : handleForwardMessages
            }
            onCreateGroup={handleCreateGroup}
            onAddGroupMembers={handleAddGroupMembers}
            onUpdateProfile={handleUpdateProfile}
            onThemeChange={handleThemeChange}
            onPreferencesChange={handlePreferencesChange}
            onSignOut={handleSignOut}
            isSigningOut={isSigningOut}
            signOutError={signOutError}
            onOverlayVisibilityChange={setRightPanelOverlayOpen}
          />
        </section>
      </div>
      {shouldShowBottomNavigation &&
        !leftPanelOverlayOpen &&
        !rightPanelOverlayOpen && (
          <BottomNavigation
            activeTab={
              activeView === "settings"
                ? "settings"
                : activeView === "update"
                  ? "update"
                  : "home"
            }
            onHomeClick={handleOpenHome}
            onUpdateClick={handleOpenUpdate}
            onSettingsClick={handleOpenSettings}
            className="md:hidden"
          />
        )}
    </main>
  );
}
