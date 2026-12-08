"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { WifiOff } from "lucide-react";
import useApp from "@/lib/useApp";
import { supabase } from "@/lib/supabase-client.js";
import { playReceivedSound, unlockSound } from "@/components/PlaySound";
import { usePresence } from "@/hooks/usePresence";
import {
  getThemeSnapshot,
  subscribeToTheme,
  setAppTheme,
} from "@/lib/theme";
import {
  getConversation,
  getGroupConversation,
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
} from "@/lib/conversation-service";
import { createGroup } from "@/lib/actions/createGroup";
import { updateCurrentProfile } from "@/lib/profile-service";
import type { Message } from "@/types";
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

interface ChatActivity {
  lastMessageAt: string;
  preview: string;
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

function toChatMessage(
  message: Message,
  currentUserId: string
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
    delivery_status: message.is_read ? "read" : undefined,
    sender_name: message.name ?? null,
  };
}

function toVisibleChatMessages(
  messages: Message[],
  currentUserId: string
): ChatMessageItem[] {
  return messages
    .map((message) => toChatMessage(message, currentUserId))
    .filter((message): message is ChatMessageItem => message !== null);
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
  const [unreadError, setUnreadError] = useState<string | null>(null);
  const [activityError, setActivityError] = useState<string | null>(null);
  const [members, setMembers] = useState(initialMembers);
  const [groups, setGroups] = useState(initialGroups);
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
  const [chatActivity, setChatActivity] = useState<
    Record<string, ChatActivity>
  >({});
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
  const [showDeleteHint, setShowDeleteHint] = useState(false);
  const deleteHintTimer = useRef<number | null>(null);
  const seenIncomingMessageIds = useRef(new Set<string>());
  const [preferences, setPreferences] =
    useState<ChatPreferences>(DEFAULT_PREFERENCES);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const [notificationError, setNotificationError] = useState<string | null>(null);
  const refreshMemberData = useCallback(async () => {
    try {
      const result = await getMembersForUser(authenticatedUserId);
      setMembers(result.members);
      setGroups(result.groups);
      setMembersError(null);
    } catch (error) {
      console.error("Could not refresh linked members and groups:", error);
      setMembersError(error instanceof Error ? error.message : String(error));
    }
  }, [authenticatedUserId]);
  const memberUserIds = useMemo(
    () => members.map((member) => member.user_id),
    [members]
  );
  const groupIds = useMemo(() => groups.map((group) => group.id), [groups]);
  const groupMemberUserIds = useMemo(
    () => [...new Set(Object.values(groupMemberIdsById).flat())],
    [groupMemberIdsById]
  );
  const presencePeerUserIds = useMemo(
    () => [...new Set([...memberUserIds, ...groupMemberUserIds])],
    [memberUserIds, groupMemberUserIds]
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
      const memberChats: ChatListItem[] = members.map((member) => {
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

      const groupChats: ChatListItem[] = groups.map((group) => {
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

      return [...memberChats, ...groupChats].sort((left, right) => {
        const leftHasUnread = (left.unreadCount ?? 0) > 0;
        const rightHasUnread = (right.unreadCount ?? 0) > 0;
        if (leftHasUnread !== rightHasUnread) {
          return rightHasUnread ? 1 : -1;
        }

        const activityDifference =
          new Date(right.lastMessageAt ?? 0).getTime() -
          new Date(left.lastMessageAt ?? 0).getTime();
        if (activityDifference !== 0) return activityDifference;
        return (right.unreadCount ?? 0) - (left.unreadCount ?? 0);
      });
    },
    [
      members,
      groups,
      groupMemberIdsById,
      authenticatedUserId,
      preferencesLoaded,
      preferences.showOnlineStatus,
      presence.onlineUserIds,
      presence.ownStatusError,
      groupMembersError,
      unreadSummaries,
      chatActivity,
      presence.onlineUserIds,
      presence.lastSeenByUserId,
    ]
  );
  const isLoadingChats = false;
  const chatsError = membersError;

  // ==========================================
  // SHARED STATE
  // ==========================================

  const [activeView, setActiveView] =
    useState<ChatView>(initialView);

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
  const messageCacheRef = useRef(new Map<string, ChatMessageItem[]>());
  const isRealtimeOffline =
    unreadError === LIVE_CHAT_LIST_ERROR ||
    activityError === LIVE_CHAT_LIST_ERROR ||
    messagesError === LIVE_MESSAGE_ERROR;

  useEffect(() => {
    if (!selectedChatId || conversationUserId !== selectedChatId) return;
    const cache = messageCacheRef.current;
    const cacheKey = `${authenticatedUserId}:${selectedChatId}`;
    cache.delete(cacheKey);
    cache.set(cacheKey, messages);
    if (cache.size > 20) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey) cache.delete(oldestKey);
    }
  }, [authenticatedUserId, selectedChatId, conversationUserId, messages]);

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
            const incomingConversationId =
              "conversation_id" in incomingMessage &&
              typeof incomingMessage.conversation_id === "string"
                ? incomingMessage.conversation_id
                : null;
            const group = groups.find(
              (candidate) => candidate.id === incomingConversationId
            );
            const member = members.find(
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
                  ? incomingMessage.content.trim()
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
                    icon: "/househub_logo.png",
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
    groups,
    members,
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
    null;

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

  const replaceChatActivity = useCallback(
    (chatId: string, message: Message | undefined) => {
      setChatActivity((current) => {
        const next = { ...current };
        if (message) {
          next[chatId] = toChatActivity(message);
        } else {
          delete next[chatId];
        }
        return next;
      });
    },
    []
  );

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

    const cacheKey = `${authenticatedUserId}:${selectedChatId}`;
    const cachedMessages = messageCacheRef.current.get(cacheKey);
    setMessages(cachedMessages ?? []);
    setIsLoadingMessages(cachedMessages === undefined);

    const loadConversation = () =>
      selectedChat?.kind === "group"
        ? getGroupConversation(authenticatedUserId, selectedChatId)
        : getConversation(authenticatedUserId, selectedChatId);

    void loadConversation()
      .then(async (conversation) => {
        if (!active) return;
        setConversationId(conversation.conversation_id);
        setConversationUserId(selectedChatId);
        const sortedMessages = (conversationMessages: Message[]) =>
          toVisibleChatMessages(
            conversationMessages,
            authenticatedUserId
          ).sort(
            (left, right) =>
              new Date(left.created_at).getTime() -
              new Date(right.created_at).getTime()
          );
        setMessages(sortedMessages(conversation.messages));
        updateChatActivity(
          selectedChatId,
          mostRecentMessage(conversation.messages)
        );

        try {
          if (selectedChat?.kind === "group") {
            await markGroupConversationAsRead(
              conversation.messages.map((message) => message.id),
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
            sortedMessages(
              selectedChat?.kind === "group"
                ? conversation.messages
                : conversation.messages.map((message) =>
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
              const visibleMessage = toChatMessage(message, authenticatedUserId);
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

    const isMemberChat = chats.some(
      (chat) => chat.id === chatId && chat.kind === "member"
    );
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
          content: payload.content.trim() || null,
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
        authenticatedUserId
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
    const visibleMessage = toChatMessage(sentMessage, authenticatedUserId);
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

    const conversation =
      selectedChat?.kind === "group"
        ? await getGroupConversation(authenticatedUserId, chatId)
        : await getConversation(authenticatedUserId, chatId);
    setMessages(
      toVisibleChatMessages(
        conversation.messages,
        authenticatedUserId
      ).sort(
        (left, right) =>
          new Date(left.created_at).getTime() -
          new Date(right.created_at).getTime()
      )
    );
    replaceChatActivity(
      chatId,
      mostRecentMessage(conversation.messages)
    );
    try {
      const summaries = await getUnreadConversationSummaries(authenticatedUserId);
      setUnreadSummaries(summaries);
      setUnreadError(null);
    } catch (error) {
      console.error("Could not refresh unread messages after deletion:", error);
      setUnreadError(error instanceof Error ? error.message : String(error));
    }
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

  return (
    <main
      data-theme={theme}
      className={`page-navigation-enter mobile-chat-scrollbars touch-pan-y h-[100dvh] w-full overflow-hidden p-0 ${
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
        className={`mx-auto flex h-full w-full max-w-[1600px] overflow-hidden md:my-0 md:h-full md:shadow-2xl ${
          theme === "dark"
            ? "bg-[#090714] md:shadow-black/30"
            : "bg-white md:shadow-slate-200/50"
        } md:rounded-2xl`}
      >
        {/* ===================================
            LEFT PANEL
        ==================================== */}

        <aside
          className={`${
            showLeftPanelOnMobile
              ? "flex"
              : "hidden"
          } h-full w-full shrink-0 md:flex md:w-[350px] lg:w-[380px]`}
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
            onSelectChat={handleSelectChat}
            onNewGroup={() => setActiveView("create-group")}
            onOpenSettings={handleOpenSettings}
            onOpenUpdate={handleOpenUpdate}
          />
        </aside>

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
            members={members}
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
            isLoadingMessages={isLoadingMessages}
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
            onBack={handleBack}
            onSendMessage={handleSendMessage}
            onDeleteMessage={handleDeleteMessage}
            onCreateGroup={handleCreateGroup}
            onAddGroupMembers={handleAddGroupMembers}
            onUpdateProfile={handleUpdateProfile}
            onThemeChange={handleThemeChange}
            onPreferencesChange={handlePreferencesChange}
            onSignOut={handleSignOut}
            isSigningOut={isSigningOut}
            signOutError={signOutError}
          />
        </section>
      </div>
      {activeView !== "create-group" &&
        activeView !== "settings" &&
        activeView !== "update" && (
          <BottomNavigation
            currentUser={currentUser}
            theme={theme}
            selectedChatId={selectedChatId}
            onHome={handleOpenHome}
            onNewGroup={() => setActiveView("create-group")}
            onOpenSettings={handleOpenSettings}
          />
        )}
    </main>
  );
}
        }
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
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setUnreadError(LIVE_CHAT_LIST_ERROR);
          setActivityError(LIVE_CHAT_LIST_ERROR);
        }
      });

    return () => {
      active = false;
      if (refreshTimer) clearTimeout(refreshTimer);
      void supabase.removeChannel(channel);
    };
  }, [authenticatedUserId, preferences.soundNotifications]);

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

          setPreferences((previous) => ({
            ...previous,
            desktopNotifications:
              typeof saved.desktopNotifications === "boolean"
                ? saved.desktopNotifications
                : previous.desktopNotifications,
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
    null;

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

  const replaceChatActivity = useCallback(
    (chatId: string, message: Message | undefined) => {
      setChatActivity((current) => {
        const next = { ...current };
        if (message) {
          next[chatId] = toChatActivity(message);
        } else {
          delete next[chatId];
        }
        return next;
      });
    },
    []
  );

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

    const cacheKey = `${authenticatedUserId}:${selectedChatId}`;
    const cachedMessages = messageCacheRef.current.get(cacheKey);
    setMessages(cachedMessages ?? []);
    setIsLoadingMessages(cachedMessages === undefined);

    const loadConversation = () =>
      selectedChat?.kind === "group"
        ? getGroupConversation(authenticatedUserId, selectedChatId)
        : getConversation(authenticatedUserId, selectedChatId);

    void loadConversation()
      .then(async (conversation) => {
        if (!active) return;
        setConversationId(conversation.conversation_id);
        setConversationUserId(selectedChatId);
        const sortedMessages = (conversationMessages: Message[]) =>
          toVisibleChatMessages(
            conversationMessages,
            authenticatedUserId
          ).sort(
            (left, right) =>
              new Date(left.created_at).getTime() -
              new Date(right.created_at).getTime()
          );
        setMessages(sortedMessages(conversation.messages));
        updateChatActivity(
          selectedChatId,
          mostRecentMessage(conversation.messages)
        );

        try {
          if (selectedChat?.kind === "group") {
            await markGroupConversationAsRead(
              conversation.messages.map((message) => message.id),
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
            sortedMessages(
              selectedChat?.kind === "group"
                ? conversation.messages
                : conversation.messages.map((message) =>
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
              const visibleMessage = toChatMessage(message, authenticatedUserId);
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

    const isMemberChat = chats.some(
      (chat) => chat.id === chatId && chat.kind === "member"
    );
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
          content: payload.content.trim() || null,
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
        authenticatedUserId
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
    const visibleMessage = toChatMessage(sentMessage, authenticatedUserId);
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
    const addedMemberIds = await addGroupMembers(
      groupId,
      memberIds,
      authenticatedUserId
    );
    if (addedMemberIds.length === 0) return;

    setGroupMemberIdsById((current) => ({
      ...current,
      [groupId]: [
        ...new Set([...(current[groupId] ?? []), ...addedMemberIds]),
      ],
    }));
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

    const conversation =
      selectedChat?.kind === "group"
        ? await getGroupConversation(authenticatedUserId, chatId)
        : await getConversation(authenticatedUserId, chatId);
    setMessages(
      toVisibleChatMessages(
        conversation.messages,
        authenticatedUserId
      ).sort(
        (left, right) =>
          new Date(left.created_at).getTime() -
          new Date(right.created_at).getTime()
      )
    );
    replaceChatActivity(
      chatId,
      mostRecentMessage(conversation.messages)
    );
    try {
      const summaries = await getUnreadConversationSummaries(authenticatedUserId);
      setUnreadSummaries(summaries);
      setUnreadError(null);
    } catch (error) {
      console.error("Could not refresh unread messages after deletion:", error);
      setUnreadError(error instanceof Error ? error.message : String(error));
    }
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

  const handlePreferencesChange = (
    nextPreferences: ChatPreferences
  ) => {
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

  // ==========================================
  // RESPONSIVE NAVIGATION
  // ==========================================

  const showLeftPanelOnMobile =
    activeView === "conversation" &&
    selectedChatId === null;

  return (
    <main
      data-theme={theme}
      className={`page-navigation-enter mobile-hide-scrollbars touch-pan-y h-[100dvh] w-full overflow-hidden p-0 ${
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
        className={`mx-auto flex h-full w-full max-w-[1600px] overflow-hidden md:my-0 md:h-full md:shadow-2xl ${
          theme === "dark"
            ? "bg-[#090714] md:shadow-black/30"
            : "bg-white md:shadow-slate-200/50"
        } md:rounded-2xl`}
      >
        {/* ===================================
            LEFT PANEL
        ==================================== */}

        <aside
          className={`${
            showLeftPanelOnMobile
              ? "flex"
              : "hidden"
          } h-full w-full shrink-0 md:flex md:w-[350px] lg:w-[380px]`}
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
            onSelectChat={handleSelectChat}
            onNewGroup={() => setActiveView("create-group")}
            onOpenSettings={handleOpenSettings}
            onOpenUpdate={handleOpenUpdate}
          />
        </aside>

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
            members={members}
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
            isLoadingMessages={isLoadingMessages}
            messagesError={messagesError}
            isConversationReady={
              Boolean(conversationId) &&
              conversationUserId === selectedChatId
            }
            view={activeView}
            theme={theme}
            preferences={preferences}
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
            onBack={handleBack}
            onSendMessage={handleSendMessage}
            onDeleteMessage={handleDeleteMessage}
            onCreateGroup={handleCreateGroup}
            onAddGroupMembers={handleAddGroupMembers}
            onUpdateProfile={handleUpdateProfile}
            onThemeChange={handleThemeChange}
            onPreferencesChange={handlePreferencesChange}
            onSignOut={handleSignOut}
            isSigningOut={isSigningOut}
            signOutError={signOutError}
          />
        </section>
      </div>
      {activeView !== "create-group" &&
        (activeView !== "conversation" || selectedChatId === null) && (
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