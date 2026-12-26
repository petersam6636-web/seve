"use client";

import {
  startTransition,
  useEffect,
  useLayoutEffect,
  useMemo,
  useOptimistic,
  useRef,
  useState,
  type FormEvent,
} from "react";

import {
  ArrowLeft,
  MessageCircle,
  Users,
  Headphones,
  Megaphone,
  Sun,
  Moon,
  Bell,
  Volume2,
  Eye,
  CircleDot,
  Check,
  CheckCheck,
  Lock,
  LogOut,
  Copy,
  Forward,
  Trash2,
  UploadCloud,
  Camera,
  Pencil,
  X,
  UserPlus,
  ZoomIn,
  RotateCcw,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import ChatInput, { type ChatInputPayload } from "@/components/ChatInput";
import { playSentSound } from "@/components/PlaySound";
import StatusPage from "@/components/status/StatusPage";
import type {
  ConversationGroup,
  ForwardMessagesResult,
  Member,
} from "@/types";
import type { UpdatedProfile } from "@/lib/profile-service";

import type {
  ChatListItem,
  ChatMessageItem,
  ChatPreferences,
  ChatTheme,
  ChatUser,
  ChatView,
} from "./chat.types";

interface RightPanelProps {
  currentUser: ChatUser;

  members: Member[];

  blockedMembers?: Member[];

  blockedGroups?: ConversationGroup[];

  membersError?: string | null;

  groupMemberIds?: string[];

  groupMembersError?: string | null;

  chat: ChatListItem | null;

  messages: ChatMessageItem[];

  view: ChatView;

  theme: ChatTheme;

  preferences: ChatPreferences;

  showDeleteHint?: boolean;

  typingUserIds?: string[];

  presenceLoading: boolean;

  presenceError: string | null;

  ownPresenceError: string | null;

  presenceNow: number;

  isLoadingMessages?: boolean;

  messagesError?: string | null;

  isConversationReady?: boolean;

  notificationError?: string | null;

  onBack: () => void;

  onSelectMemberChat?: (memberId: string) => void;

  onSelectGroupChat?: (groupId: string) => void;

  onPermanentlyDeleteMembers?: (memberIds: string[]) => Promise<void>;

  onRestoreMembers?: (memberIds: string[]) => Promise<void>;

  onRestoreGroups?: (groupIds: string[]) => Promise<void>;

  onSendMessage?: (
    recipientUserId: string,
    payload: ChatInputPayload
  ) => Promise<void> | void;

  onTypingChange?: (isTyping: boolean) => void;

  onDeleteMessage?: (
    conversationId: string,
    messageId: string,
    mode: "for-me" | "permanently"
  ) => Promise<void>;

  onForwardMessages?: (
    messageIds: string[],
    recipientIds: string[]
  ) => Promise<ForwardMessagesResult>;

  onCreateGroup?: (
    name: string,
    description: string,
    participantUserIds: string[],
    groupLogo: File | null,
    addMemeber: boolean
  ) => Promise<void>;

  onAddGroupMembers?: (
    groupId: string,
    memberIds: string[]
  ) => Promise<void>;

  onUpdateProfile?: (
    name: string,
    profileImage: File | null
  ) => Promise<UpdatedProfile>;

  onThemeChange: (theme: ChatTheme) => void;

  onPreferencesChange: (
    preferences: ChatPreferences
  ) => void;

  onSignOut: () => void;

  isSigningOut: boolean;

  signOutError: string | null;

  onOverlayVisibilityChange?: (open: boolean) => void;
}

type PreferenceKey = keyof ChatPreferences;
type MessageSelectionMode = "forward" | "for-me" | "permanently";

interface MessageMenuAnchor {
  element: HTMLElement;
  isMine: boolean;
}

interface MessageMenuPosition {
  top: number;
  left: number;
  maxHeight: number;
}

type OptimisticMessageAction =
  | { type: "add"; message: ChatMessageItem }
  | { type: "remove"; messageId: string }
  | { type: "remove-many"; messageIds: string[] };

interface OptimisticMessagesState {
  conversationId: string | null;
  messages: ChatMessageItem[];
}

function updateOptimisticMessages(
  current: OptimisticMessagesState,
  action: OptimisticMessageAction
): OptimisticMessagesState {
  if (action.type === "remove" || action.type === "remove-many") {
    const messageIds = new Set(
      action.type === "remove" ? [action.messageId] : action.messageIds
    );
    return {
      ...current,
      messages: current.messages.filter((message) => !messageIds.has(message.id)),
    };
  }
  if (
    current.conversationId !== action.message.conversation_id ||
    current.messages.some((message) => message.id === action.message.id)
  ) {
    return current;
  }
  return {
    ...current,
    messages: [...current.messages, action.message].sort(
      (left, right) =>
        new Date(left.created_at).getTime() -
        new Date(right.created_at).getTime()
    ),
  };
}

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

const PROFILE_CROP_SIZE = 240;

async function createCroppedProfileImage(
  file: File,
  image: HTMLImageElement,
  zoom: number,
  offset: { x: number; y: number }
): Promise<File> {
  const scale = Math.max(
    PROFILE_CROP_SIZE / image.naturalWidth,
    PROFILE_CROP_SIZE / image.naturalHeight
  );
  const cropWidth = PROFILE_CROP_SIZE / (scale * zoom);
  const cropHeight = PROFILE_CROP_SIZE / (scale * zoom);
  const cropX = Math.max(
    0,
    Math.min(
      image.naturalWidth - cropWidth,
      (image.naturalWidth - cropWidth) / 2 - offset.x / (scale * zoom)
    )
  );
  const cropY = Math.max(
    0,
    Math.min(
      image.naturalHeight - cropHeight,
      (image.naturalHeight - cropHeight) / 2 - offset.y / (scale * zoom)
    )
  );
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not prepare your profile photo.");
  context.drawImage(
    image,
    cropX,
    cropY,
    cropWidth,
    cropHeight,
    0,
    0,
    canvas.width,
    canvas.height
  );

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, file.type, 0.92)
  );
  if (!blob) throw new Error("Could not crop your profile photo.");

  const croppedFile = new File([blob], file.name, {
    type: blob.type || file.type,
    lastModified: Date.now(),
  });
  if (croppedFile.size > 5 * 1024 * 1024) {
    throw new Error("The cropped photo must be 5 MB or smaller.");
  }
  return croppedFile;
}

function formatMessageTime(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleTimeString("en-GH", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatLastSeen(value: string | null | undefined, now: number): string {
  if (!value) return "Last seen unavailable";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Last seen unavailable";

  const elapsed = Math.max(0, now - date.getTime());
  if (elapsed < 60_000) return "Last seen just now";
  if (elapsed < 60 * 60_000) {
    return `Last seen ${Math.floor(elapsed / 60_000)} min ago`;
  }

  const time = date.toLocaleTimeString("en-GH", {
    hour: "numeric",
    minute: "2-digit",
  });
  const today = new Date(now);
  if (date.toDateString() === today.toDateString()) {
    return `Last seen today at ${time}`;
  }

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) {
    return `Last seen yesterday at ${time}`;
  }

  return `Last seen ${date.toLocaleDateString("en-GH", {
    day: "numeric",
    month: "short",
    year: date.getFullYear() === today.getFullYear() ? undefined : "numeric",
  })} at ${time}`;
}

function Avatar({
  name,
  url,
  size = "normal",
  online = false,
}: {
  name: string;
  url?: string | null;
  size?: "normal" | "large";
  online?: boolean;
}) {
  return (
    <div className="relative shrink-0">
      <div
        className={`flex items-center justify-center overflow-hidden rounded-full bg-emerald-100 font-bold text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200 ${
          size === "large"
            ? "h-16 w-16 text-lg"
            : "h-11 w-11 text-sm"
        }`}
        style={
          url
            ? {
                backgroundImage: `url("${url}")`,
                backgroundSize: "cover",
                backgroundPosition: "center",
              }
            : undefined
        }
      >
        {!url && getInitials(name)}
      </div>
      {online && (
        <span className="absolute bottom-0 right-0 size-3 rounded-full border-2 border-white bg-emerald-500 dark:border-[#151225]" />
      )}
    </div>
  );
}

function PhotoPreview({
  photo,
  isDark,
  onClose,
}: {
  photo: { url: string; name: string };
  isDark: boolean;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-[140] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={`${photo.name}'s profile photo`}
        className={`relative h-[min(80vh,640px)] w-full max-w-[640px] rounded-2xl ${
          isDark ? "bg-[#151225]" : "bg-white"
        }`}
      >
        <button
          type="button"
          autoFocus
          aria-label="Close enlarged photo"
          onClick={onClose}
          className="absolute right-3 top-3 z-10 flex size-10 items-center justify-center rounded-full bg-black/55 text-white transition hover:bg-black/75"
        >
          <X size={20} />
        </button>
        <div
          role="img"
          aria-label={photo.name}
          className="h-full w-full rounded-2xl"
          style={{
            backgroundImage: `url("${photo.url}")`,
            backgroundPosition: "center",
            backgroundRepeat: "no-repeat",
            backgroundSize: "contain",
          }}
        />
      </section>
    </div>
  );
}

function PreferenceRow({
  icon: Icon,
  title,
  description,
  checked,
  onToggle,
  isDark,
}: {
  icon: typeof Bell;
  title: string;
  description: string;
  checked: boolean;
  onToggle: () => void;
  isDark: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-4">
      <div className="flex min-w-0 items-center gap-3">
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
            isDark
              ? "bg-[#201A35] text-emerald-300"
              : "bg-emerald-50 text-emerald-600"
          }`}
        >
          <Icon size={19} />
        </div>

        <div className="min-w-0">
          <p className="text-sm font-semibold">
            {title}
          </p>

          <p
            className={`mt-1 text-xs leading-5 ${
              isDark
                ? "text-emerald-100/50"
                : "text-slate-500"
            }`}
          >
            {description}
          </p>
        </div>
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={title}
        onClick={onToggle}
        className={`relative h-6 w-11 shrink-0 rounded-full transition ${
          checked
            ? "bg-emerald-600"
            : isDark
              ? "bg-[#302844]"
              : "bg-slate-300"
        }`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition ${
            checked ? "left-[22px]" : "left-0.5"
          }`}
        />
      </button>
    </div>
  );
}

export default function RightPanel({
  currentUser,
  members,
  blockedMembers = [],
  blockedGroups = [],
  membersError,
  groupMemberIds,
  groupMembersError,
  chat,
  messages,
  view,
  theme,
  preferences,
  showDeleteHint = false,
  typingUserIds = [],
  presenceLoading,
  presenceError,
  ownPresenceError,
  presenceNow,
  isLoadingMessages = false,
  messagesError,
  isConversationReady = false,
  notificationError,
  onBack,
  onSelectMemberChat,
  onSelectGroupChat,
  onPermanentlyDeleteMembers,
  onRestoreMembers,
  onRestoreGroups,
  onSendMessage,
  onTypingChange,
  onDeleteMessage,
  onForwardMessages,
  onCreateGroup,
  onAddGroupMembers,
  onUpdateProfile,
  onThemeChange,
  onPreferencesChange,
  onSignOut,
  isSigningOut,
  signOutError,
  onOverlayVisibilityChange,
}: RightPanelProps) {
  const isDark = theme === "dark";
  const typingParticipants = typingUserIds.map((typingUserId) => {
    if (typingUserId === chat?.id) {
      return {
        userId: typingUserId,
        name: chat.title,
        avatarUrl: chat.avatarUrl ?? null,
      };
    }
    const member = members.find(({ user_id }) => user_id === typingUserId);
    return {
      userId: typingUserId,
      name: member?.full_name?.trim() || member?.email || "A member",
      avatarUrl: member?.profile_image ?? null,
    };
  });
  const typingNames = typingParticipants.map(({ name }) => name);
  const typingLabel =
    typingNames.length === 1
      ? `${typingNames[0]} is typing`
      : typingNames.length === 2
        ? `${typingNames[0]} and ${typingNames[1]} are typing`
        : typingNames.length > 2
          ? `${typingNames[0]}, ${typingNames[1]} and ${typingNames.length - 2} more are typing`
          : "";
  const typingUserIdsKey = typingUserIds.join("|");
  const isTypingVisible =
    !isLoadingMessages &&
    chat?.kind !== "announcement" &&
    typingParticipants.length > 0;
  const [cachedTypingDisplay, setCachedTypingDisplay] = useState<{
    participants: typeof typingParticipants;
    label: string;
  } | null>(null);

  useEffect(() => {
    if (isTypingVisible) {
      const timer = window.setTimeout(() => {
        setCachedTypingDisplay({
          participants: typingParticipants,
          label: typingLabel,
        });
      }, 0);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => {
      setCachedTypingDisplay(null);
    }, 240);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTypingVisible, typingUserIdsKey, typingLabel]);

  const activeTypingDisplay = isTypingVisible
    ? { participants: typingParticipants, label: typingLabel }
    : cachedTypingDisplay;
  const optimisticBase = useMemo(
    () => ({ conversationId: chat?.id ?? null, messages }),
    [chat?.id, messages]
  );
  const [optimisticMessageState, addOptimisticMessage] = useOptimistic(
    optimisticBase,
    updateOptimisticMessages
  );
  const optimisticMessages = optimisticMessageState.messages;

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const [isSending, setIsSending] = useState(false);

  const [sendError, setSendError] = useState<string | null>(
    null
  );
  const [inviteUrl, setInviteUrl] = useState("");
  const [copyMessage, setCopyMessage] = useState("");
  const [profileName, setProfileName] = useState(currentUser.name);
  const [profileImageFile, setProfileImageFile] = useState<File | null>(null);
  const [profileImagePreview, setProfileImagePreview] = useState(
    currentUser.avatarUrl ?? null
  );
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [expandedPhoto, setExpandedPhoto] = useState<{
    url: string;
    name: string;
  } | null>(null);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isProfileEditorOpen, setIsProfileEditorOpen] = useState(false);
  const [isStatusOverlayOpen, setIsStatusOverlayOpen] = useState(false);
  const [isForwardDialogOpen, setIsForwardDialogOpen] = useState(false);
  const [messageSelectionMode, setMessageSelectionMode] =
    useState<MessageSelectionMode | null>(null);
  const isSelectingMessages =
    chat?.kind !== "announcement" && messageSelectionMode !== null;
  const [selectedMessageIds, setSelectedMessageIds] = useState<string[]>([]);
  const [forwardRecipientIds, setForwardRecipientIds] = useState<string[]>([]);
  const [forwardNotice, setForwardNotice] = useState<{
    kind: "pending" | "success" | "partial" | "error";
    message: string;
  } | null>(null);
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(
    null
  );
  const profileImageInputRef = useRef<HTMLInputElement>(null);
  const [profileCropSource, setProfileCropSource] = useState<{
    file: File;
    url: string;
  } | null>(null);
  const [profileCropZoom, setProfileCropZoom] = useState(1);
  const [profileCropOffset, setProfileCropOffset] = useState({ x: 0, y: 0 });
  const [profileCropImageSize, setProfileCropImageSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [isCroppingProfileImage, setIsCroppingProfileImage] = useState(false);
  const profileCropImageRef = useRef<HTMLImageElement>(null);
  const profileCropDragRef = useRef<{
    x: number;
    y: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);
  const [isGroupInfoOpen, setIsGroupInfoOpen] = useState(false);
  const [pendingPermanentMemberDeleteIds, setPendingPermanentMemberDeleteIds] =
    useState<string[]>([]);
  const [isDeletingBlockedMembers, setIsDeletingBlockedMembers] =
    useState(false);
  const [pendingBlockedRestore, setPendingBlockedRestore] = useState<{
    kind: "member" | "group";
    id: string;
    name: string;
  } | null>(null);
  const [isRestoringBlockedItem, setIsRestoringBlockedItem] =
    useState(false);
  const [blockedMembersError, setBlockedMembersError] = useState<string | null>(
    null
  );
  const [showAddGroupMembers, setShowAddGroupMembers] = useState(false);
  const [isAddingGroupMembers, setIsAddingGroupMembers] = useState(false);
  const [selectedNewGroupMembers, setSelectedNewGroupMembers] = useState<string[]>([]);
  const [groupActionError, setGroupActionError] = useState<string | null>(null);
  const [contextMenuMessageId, setContextMenuMessageId] = useState<string | null>(null);
  const [pendingPermanentDeleteIds, setPendingPermanentDeleteIds] =
    useState<string[]>([]);
  const [isDeletingMessages, setIsDeletingMessages] = useState(false);
  const [messageMenuAnchor, setMessageMenuAnchor] =
    useState<MessageMenuAnchor | null>(null);
  const [messageMenuPosition, setMessageMenuPosition] =
    useState<MessageMenuPosition | null>(null);
  const [messageActionError, setMessageActionError] = useState<string | null>(null);
  const [messageActionNotice, setMessageActionNotice] = useState<string | null>(null);
  const [deletingMessageId, setDeletingMessageId] = useState<string | null>(null);
  const [groupName, setGroupName] = useState("");
  const [groupDescription, setGroupDescription] = useState("");
  const [groupLogo, setGroupLogo] = useState<File | null>(null);
  const [addMemeber, setAddMemeber] = useState(false);
  const [groupLogoPreview, setGroupLogoPreview] = useState<string | null>(null);
  const [isDraggingGroupLogo, setIsDraggingGroupLogo] = useState(false);
  const groupLogoInputRef = useRef<HTMLInputElement>(null);
  const groupLogoPreviewRef = useRef<string | null>(null);
  const groupDescriptionRef = useRef<HTMLTextAreaElement>(null);
  const [selectedGroupMembers, setSelectedGroupMembers] = useState<string[]>([]);
  const [groupError, setGroupError] = useState<string | null>(null);
  const [isCreatingGroup, setIsCreatingGroup] = useState(false);

  useEffect(() => {
    const settingsOverlayOpen =
      view === "settings" &&
      (isProfileEditorOpen ||
        Boolean(profileCropSource) ||
        Boolean(expandedPhoto) ||
        Boolean(pendingBlockedRestore) ||
        pendingPermanentMemberDeleteIds.length > 0);
    onOverlayVisibilityChange?.(
      settingsOverlayOpen || isStatusOverlayOpen || isForwardDialogOpen
    );
  }, [
    expandedPhoto,
    isProfileEditorOpen,
    isStatusOverlayOpen,
    isForwardDialogOpen,
    onOverlayVisibilityChange,
    pendingBlockedRestore,
    pendingPermanentMemberDeleteIds,
    profileCropSource,
    view,
  ]);

  useEffect(() => {
    return () => onOverlayVisibilityChange?.(false);
  }, [onOverlayVisibilityChange]);
  const longPressTimer = useRef<number | null>(null);
  const messageMenuTimer = useRef<number | null>(null);
  const messageActionMenuRef = useRef<HTMLDivElement>(null);
  const messagesViewportRef = useRef<HTMLDivElement>(null);
  const cancelDeleteButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setProfileName(currentUser.name);
    setProfileImageFile(null);
    setProfileImagePreview(currentUser.avatarUrl ?? null);
  }, [currentUser.name, currentUser.avatarUrl]);

  useEffect(() => {
    if (!profileImageFile) {
      setProfileImagePreview(currentUser.avatarUrl ?? null);
      return;
    }

    const previewUrl = URL.createObjectURL(profileImageFile);
    setProfileImagePreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [currentUser.avatarUrl, profileImageFile]);

  useEffect(
    () => () => {
      if (profileCropSource) URL.revokeObjectURL(profileCropSource.url);
    },
    [profileCropSource]
  );

  useEffect(() => {
    if (!profileCropImageSize) return;
    const scale = Math.max(
      PROFILE_CROP_SIZE / profileCropImageSize.width,
      PROFILE_CROP_SIZE / profileCropImageSize.height
    );
    const maxX = Math.max(
      0,
      (profileCropImageSize.width * scale * profileCropZoom -
        PROFILE_CROP_SIZE) /
        2
    );
    const maxY = Math.max(
      0,
      (profileCropImageSize.height * scale * profileCropZoom -
        PROFILE_CROP_SIZE) /
        2
    );
    setProfileCropOffset((current) => ({
      x: Math.max(-maxX, Math.min(maxX, current.x)),
      y: Math.max(-maxY, Math.min(maxY, current.y)),
    }));
  }, [profileCropImageSize, profileCropZoom]);

  useEffect(() => {
    if (
      !selectedProfileId &&
      !isProfileEditorOpen &&
      !isGroupInfoOpen &&
      !isForwardDialogOpen &&
      !isSelectingMessages &&
      pendingPermanentMemberDeleteIds.length === 0 &&
      !profileCropSource &&
      !expandedPhoto
    ) {
      return;
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || isDeletingBlockedMembers) return;
      if (expandedPhoto) {
        setExpandedPhoto(null);
      } else if (profileCropSource) {
        setProfileCropSource(null);
      } else if (isGroupInfoOpen) {
        setIsGroupInfoOpen(false);
        setShowAddGroupMembers(false);
        setSelectedNewGroupMembers([]);
        setGroupActionError(null);
      } else if (pendingPermanentMemberDeleteIds.length > 0) {
        setPendingPermanentMemberDeleteIds([]);
        setBlockedMembersError(null);
      } else if (isForwardDialogOpen) {
        setIsForwardDialogOpen(false);
      } else if (isSelectingMessages) {
        setMessageSelectionMode(null);
        setSelectedMessageIds([]);
        setForwardRecipientIds([]);
      } else if (isProfileEditorOpen) {
        setIsProfileEditorOpen(false);
        setProfileName(currentUser.name);
        setProfileImageFile(null);
        setProfileError(null);
      } else {
        setSelectedProfileId(null);
      }
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [
    currentUser.name,
    isGroupInfoOpen,
    isForwardDialogOpen,
    isProfileEditorOpen,
    pendingPermanentMemberDeleteIds,
    isDeletingBlockedMembers,
    isSelectingMessages,
    profileCropSource,
    expandedPhoto,
    selectedProfileId,
  ]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "end",
    });
  }, [optimisticMessages.length, view]);

  useEffect(() => {
    if (!typingUserIdsKey || view !== "conversation") return;
    const viewport = messagesViewportRef.current;
    if (!viewport) return;
    const distanceFromBottom =
      viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
    if (distanceFromBottom < 180) {
      messagesEndRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "end",
      });
    }
  }, [typingUserIdsKey, view]);

  useEffect(() => {
    setInviteUrl(
      `${window.location.origin}/link?id=${encodeURIComponent(currentUser.id)}`
    );
  }, [currentUser.id]);

  useEffect(() => {
    setSendError(null);
    setSelectedProfileId(null);
    setIsGroupInfoOpen(false);
    setShowAddGroupMembers(false);
    setSelectedNewGroupMembers([]);
    setGroupActionError(null);
    setContextMenuMessageId(null);
    setIsForwardDialogOpen(false);
    setMessageSelectionMode(null);
    setSelectedMessageIds([]);
    setPendingPermanentDeleteIds([]);
    setIsDeletingMessages(false);
    setForwardRecipientIds([]);
    setMessageMenuAnchor(null);
    setMessageMenuPosition(null);
    setMessageActionError(null);
    setMessageActionNotice(null);
    if (messageMenuTimer.current !== null) {
      window.clearTimeout(messageMenuTimer.current);
      messageMenuTimer.current = null;
    }
  }, [chat?.id]);

  useEffect(() => {
    if (view !== "create-group") return;
    setGroupName("");
    setGroupDescription("");
    if (groupDescriptionRef.current) {
      groupDescriptionRef.current.style.height = "auto";
    }
    setGroupLogo(null);
    setAddMemeber(false);
    if (groupLogoPreviewRef.current) {
      URL.revokeObjectURL(groupLogoPreviewRef.current);
      groupLogoPreviewRef.current = null;
    }
    setGroupLogoPreview(null);
    if (groupLogoInputRef.current) groupLogoInputRef.current.value = "";
    setSelectedGroupMembers([]);
    setGroupError(null);
  }, [view]);

  useEffect(
    () => () => {
      if (groupLogoPreviewRef.current) {
        URL.revokeObjectURL(groupLogoPreviewRef.current);
      }
    },
    []
  );

  useEffect(() => {
    if (!contextMenuMessageId) return;

    const closeOnOutsideClick = (event: PointerEvent) => {
      if (
        messageActionMenuRef.current &&
        !messageActionMenuRef.current.contains(event.target as Node)
      ) {
        if (messageMenuTimer.current !== null) {
          window.clearTimeout(messageMenuTimer.current);
          messageMenuTimer.current = null;
        }
        setContextMenuMessageId(null);
        setMessageMenuAnchor(null);
        setMessageMenuPosition(null);
      }
    };

    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
    };
  }, [contextMenuMessageId]);

  useLayoutEffect(() => {
    if (!contextMenuMessageId || !messageMenuAnchor) return;

    const updatePosition = () => {
      const menu = messageActionMenuRef.current;
      const viewport = messagesViewportRef.current;
      if (!menu || !viewport || !messageMenuAnchor.element.isConnected) return;

      const menuRect = menu.getBoundingClientRect();
      const anchorRect = messageMenuAnchor.element.getBoundingClientRect();
      const viewportRect = viewport.getBoundingClientRect();
      const gutter = 8;
      const minLeft = viewportRect.left + gutter;
      const maxLeft = Math.max(
        minLeft,
        viewportRect.right - menuRect.width - gutter
      );
      const preferredLeft = messageMenuAnchor.isMine
        ? anchorRect.right - menuRect.width
        : anchorRect.left;
      const left = Math.min(Math.max(preferredLeft, minLeft), maxLeft);

      const spaceBelow = viewportRect.bottom - anchorRect.bottom - gutter;
      const spaceAbove = anchorRect.top - viewportRect.top - gutter;
      const openAbove =
        spaceBelow < menuRect.height && spaceAbove > spaceBelow;
      const preferredTop = openAbove
        ? anchorRect.top - menuRect.height - gutter
        : anchorRect.bottom + gutter;
      const minTop = viewportRect.top + gutter;
      const maxTop = Math.max(
        minTop,
        viewportRect.bottom - menuRect.height - gutter
      );
      const top = Math.min(Math.max(preferredTop, minTop), maxTop);

      setMessageMenuPosition({
        top,
        left,
        maxHeight: Math.max(0, viewportRect.height - gutter * 2),
      });
    };

    updatePosition();
    const viewport = messagesViewportRef.current;
    window.addEventListener("resize", updatePosition);
    viewport?.addEventListener("scroll", updatePosition, { passive: true });

    return () => {
      window.removeEventListener("resize", updatePosition);
      viewport?.removeEventListener("scroll", updatePosition);
    };
  }, [contextMenuMessageId, messageMenuAnchor]);

  useEffect(
    () => () => {
      if (longPressTimer.current !== null) {
        window.clearTimeout(longPressTimer.current);
      }
      if (messageMenuTimer.current !== null) {
        window.clearTimeout(messageMenuTimer.current);
      }
    },
    []
  );

  useEffect(() => {
    if (pendingPermanentDeleteIds.length === 0) return;

    cancelDeleteButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isDeletingMessages) {
        setPendingPermanentDeleteIds([]);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [pendingPermanentDeleteIds.length, isDeletingMessages]);

  const openMessageActions = (
    messageId: string,
    element: HTMLElement,
    isMine: boolean
  ) => {
    if (!chat || chat.kind === "announcement") return;

    if (messageMenuTimer.current !== null) {
      window.clearTimeout(messageMenuTimer.current);
    }
    setMessageMenuAnchor({ element, isMine });
    setMessageMenuPosition(null);
    setMessageActionError(null);
    setMessageActionNotice(null);
    setContextMenuMessageId(messageId);
    messageMenuTimer.current = window.setTimeout(() => {
      setContextMenuMessageId(null);
      setMessageMenuAnchor(null);
      setMessageMenuPosition(null);
      messageMenuTimer.current = null;
    }, 5000);
  };

  const startMessageLongPress = (
    messageId: string,
    element: HTMLElement,
    isMine: boolean
  ) => {
    if (!chat || chat.kind === "announcement") return;

    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current);
    }

    longPressTimer.current = window.setTimeout(() => {
      openMessageActions(messageId, element, isMine);
      longPressTimer.current = null;
    }, 1000);
  };

  const clearMessageLongPress = () => {
    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const deleteMessage = (
    messageId: string,
    mode: "for-me" | "permanently"
  ): Promise<boolean> => {
    if (!chat || !onDeleteMessage || deletingMessageId) {
      return Promise.resolve(false);
    }

    setDeletingMessageId(messageId);
    setMessageActionError(null);

    return new Promise<boolean>((resolve) => {
      startTransition(async () => {
        addOptimisticMessage({ type: "remove", messageId });
        try {
          await onDeleteMessage(chat.id, messageId, mode);
          if (messageMenuTimer.current !== null) {
            window.clearTimeout(messageMenuTimer.current);
            messageMenuTimer.current = null;
          }
          setContextMenuMessageId(null);
          setMessageMenuAnchor(null);
          setMessageMenuPosition(null);
          resolve(true);
        } catch (error) {
          console.error("Could not delete the message:", error);
          setMessageActionError(
            error instanceof Error ? error.message : String(error)
          );
          resolve(false);
        } finally {
          setDeletingMessageId(null);
        }
      });
    });
  };

  const deleteSelectedMessages = async (
    mode: "for-me" | "permanently",
    messageIds: string[]
  ) => {
    if (!chat || !onDeleteMessage || messageIds.length === 0 || isDeletingMessages) {
      return [];
    }

    setIsDeletingMessages(true);
    setMessageActionError(null);
    const uniqueMessageIds = [...new Set(messageIds)];
    return new Promise<string[]>((resolve) => {
      startTransition(async () => {
        addOptimisticMessage({
          type: "remove-many",
          messageIds: uniqueMessageIds,
        });

        const failedIds: string[] = [];
        for (const messageId of uniqueMessageIds) {
          try {
            await onDeleteMessage(chat.id, messageId, mode);
          } catch (error) {
            console.error(`Could not ${mode} message "${messageId}":`, error);
            failedIds.push(messageId);
          }
        }

        setContextMenuMessageId(null);
        setMessageMenuAnchor(null);
        setMessageMenuPosition(null);
        setIsDeletingMessages(false);
        if (failedIds.length > 0) {
          setMessageActionError(
            `${failedIds.length} message${
              failedIds.length === 1 ? "" : "s"
            } could not be deleted. They may still appear in the conversation.`
          );
        }
        resolve(failedIds);
      });
    });
  };

  const deleteSelectedMessagesForMe = () => {
    if (
      messageSelectionMode !== "for-me" ||
      selectedMessageIds.length === 0 ||
      isDeletingMessages
    ) {
      return;
    }

    const messageIds = [...selectedMessageIds];
    cancelMessageSelection();
    void deleteSelectedMessages("for-me", messageIds);
  };

  const confirmPermanentDelete = () => {
    if (pendingPermanentDeleteIds.length === 0 || isDeletingMessages) return;

    const messageIds = [...pendingPermanentDeleteIds];
    setPendingPermanentDeleteIds([]);
    cancelMessageSelection();
    void deleteSelectedMessages("permanently", messageIds);
  };

  const confirmPermanentMemberDelete = async () => {
    if (
      !onPermanentlyDeleteMembers ||
      pendingPermanentMemberDeleteIds.length === 0 ||
      isDeletingBlockedMembers
    ) {
      return;
    }

    setIsDeletingBlockedMembers(true);
    setBlockedMembersError(null);
    try {
      await onPermanentlyDeleteMembers(pendingPermanentMemberDeleteIds);
      setPendingPermanentMemberDeleteIds([]);
    } catch (error) {
      console.error("Could not permanently delete blocked members:", error);
      setBlockedMembersError(
        error instanceof Error
          ? error.message
          : "The blocked members could not be permanently deleted."
      );
    } finally {
      setIsDeletingBlockedMembers(false);
    }
  };

  const confirmBlockedRestore = async () => {
    if (!pendingBlockedRestore || isRestoringBlockedItem) return;
    const restore =
      pendingBlockedRestore.kind === "member"
        ? onRestoreMembers
        : onRestoreGroups;
    if (!restore) return;

    setIsRestoringBlockedItem(true);
    setBlockedMembersError(null);
    try {
      await restore([pendingBlockedRestore.id]);
      setPendingBlockedRestore(null);
    } catch (error) {
      console.error(
        `Could not restore the blocked ${pendingBlockedRestore.kind}:`,
        error
      );
      setBlockedMembersError(
        error instanceof Error
          ? error.message
          : `The ${pendingBlockedRestore.kind} could not be restored.`
      );
    } finally {
      setIsRestoringBlockedItem(false);
    }
  };

  const closeMessageActions = () => {
    if (messageMenuTimer.current !== null) {
      window.clearTimeout(messageMenuTimer.current);
      messageMenuTimer.current = null;
    }
    setContextMenuMessageId(null);
    setMessageMenuAnchor(null);
    setMessageMenuPosition(null);
  };

  const startMessageSelection = (
    messageId: string,
    mode: MessageSelectionMode
  ) => {
    closeMessageActions();
    setMessageSelectionMode(mode);
    setSelectedMessageIds([messageId]);
    setForwardRecipientIds([]);
    setMessageActionError(null);
    setIsForwardDialogOpen(false);
  };

  const toggleSelectedMessage = (messageId: string) => {
    if (
      messageSelectionMode === "permanently" &&
      !optimisticMessages.some(
        (message) =>
          message.id === messageId && message.sender_id === currentUser.id
      )
    ) {
      return;
    }

    setSelectedMessageIds((current) =>
      current.includes(messageId)
        ? current.filter((id) => id !== messageId)
        : [...current, messageId]
    );
  };

  const cancelMessageSelection = () => {
    setMessageSelectionMode(null);
    setIsForwardDialogOpen(false);
    setSelectedMessageIds([]);
    setForwardRecipientIds([]);
    setPendingPermanentDeleteIds([]);
    setMessageActionError(null);
  };

  const openForwardRecipients = () => {
    if (
      messageSelectionMode !== "forward" ||
      selectedMessageIds.length === 0 ||
      !onForwardMessages
    ) {
      return;
    }
    setForwardRecipientIds([]);
    setIsForwardDialogOpen(true);
  };

  const copyMessageContent = async (content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setMessageActionError(null);
      setMessageActionNotice("Message text copied.");
      closeMessageActions();
    } catch (error) {
      console.error("Could not copy message text:", error);
      setMessageActionError(
        error instanceof Error
          ? error.message
          : "Message text could not be copied."
      );
      closeMessageActions();
    }
  };

  const startForwarding = () => {
    if (
      !onForwardMessages ||
      messageSelectionMode !== "forward" ||
      selectedMessageIds.length === 0
    ) {
      return;
    }

    const messageIds = [...selectedMessageIds];
    const recipientIds = [...forwardRecipientIds];
    setIsForwardDialogOpen(false);
    setMessageSelectionMode(null);
    setSelectedMessageIds([]);
    setForwardRecipientIds([]);
    setForwardNotice({
      kind: "pending",
      message: "Forwarding messages in the background…",
    });

    void onForwardMessages(messageIds, recipientIds)
      .then((result) => {
        setForwardNotice({
          kind: result.success ? "success" : "partial",
          message: result.success
            ? `Forwarded ${result.messages_forwarded} ${
                result.messages_forwarded === 1 ? "message" : "messages"
              } to ${result.recipients_processed} ${
                result.recipients_processed === 1 ? "member" : "members"
              }.`
            : `Forwarding finished with issues: ${result.messages_forwarded} messages reached ${result.recipients_processed} members.`,
        });
      })
      .catch((error: unknown) => {
        console.error("Could not forward messages:", error);
        setForwardNotice({
          kind: "error",
          message:
            error instanceof Error
              ? error.message
              : "Messages could not be forwarded.",
        });
      });
  };

  const clearGroupLogo = () => {
    if (groupLogoPreviewRef.current) {
      URL.revokeObjectURL(groupLogoPreviewRef.current);
      groupLogoPreviewRef.current = null;
    }
    setGroupLogo(null);
    setGroupLogoPreview(null);
    if (groupLogoInputRef.current) groupLogoInputRef.current.value = "";
  };

  const selectGroupLogo = (file: File | null) => {
    if (!file) return;

    const supportedTypes = new Set([
      "image/avif",
      "image/gif",
      "image/jpeg",
      "image/png",
      "image/webp",
    ]);
    if (!supportedTypes.has(file.type)) {
      setGroupError("Choose an AVIF, GIF, JPEG, PNG, or WEBP image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setGroupError("The group logo must be 5 MB or smaller.");
      return;
    }

    setGroupError(null);
    if (groupLogoPreviewRef.current) {
      URL.revokeObjectURL(groupLogoPreviewRef.current);
    }
    const previewUrl = URL.createObjectURL(file);
    groupLogoPreviewRef.current = previewUrl;
    setGroupLogoPreview(previewUrl);
    setGroupLogo(file);
  };

  const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!onUpdateProfile || isSavingProfile) return;

    setProfileError(null);
    setProfileNotice(null);
    setIsSavingProfile(true);
    try {
      const updatedProfile = await onUpdateProfile(
        profileName,
        profileImageFile
      );
      setProfileName(updatedProfile.name);
      setProfileImageFile(null);
      setProfileNotice(
        updatedProfile.warning ?? "Your profile has been updated."
      );
      setIsProfileEditorOpen(false);
    } catch (error) {
      console.error("Could not save your profile:", error);
      setProfileError(
        error instanceof Error
          ? error.message
          : "Could not save your profile. Please try again."
      );
    } finally {
      setIsSavingProfile(false);
    }
  };

  const selectProfileImage = (file: File | null) => {
    if (!file) return;
    setProfileError(null);
    setProfileNotice(null);
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setProfileImageFile(null);
      setProfileError("Choose a JPEG, PNG, or WEBP image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setProfileImageFile(null);
      setProfileError("Your profile image must be 5 MB or smaller.");
      return;
    }

    setProfileCropZoom(1);
    setProfileCropOffset({ x: 0, y: 0 });
    setProfileCropImageSize(null);
    setProfileCropSource({ file, url: URL.createObjectURL(file) });
  };

  const confirmProfileCrop = async () => {
    const image = profileCropImageRef.current;
    if (!profileCropSource || !image || !profileCropImageSize) return;

    setIsCroppingProfileImage(true);
    setProfileError(null);
    try {
      const croppedImage = await createCroppedProfileImage(
        profileCropSource.file,
        image,
        profileCropZoom,
        profileCropOffset
      );
      setProfileImageFile(croppedImage);
      setProfileCropSource(null);
    } catch (error) {
      console.error("Could not crop the profile image:", error);
      setProfileError(
        error instanceof Error
          ? error.message
          : "Could not crop your profile photo."
      );
      setProfileCropSource(null);
    } finally {
      setIsCroppingProfileImage(false);
    }
  };

  const addSelectedGroupMembers = async () => {
    if (
      !chat ||
      chat.kind !== "group" ||
      chat.createdBy !== currentUser.id ||
      !onAddGroupMembers ||
      selectedNewGroupMembers.length === 0 ||
      isAddingGroupMembers
    ) {
      return;
    }

    setIsAddingGroupMembers(true);
    setGroupActionError(null);
    try {
      await onAddGroupMembers(chat.id, selectedNewGroupMembers);
      setSelectedNewGroupMembers([]);
      setShowAddGroupMembers(false);
      setIsGroupInfoOpen(false);
    } catch (error) {
      console.error("Could not add group members:", error);
      setGroupActionError(
        error instanceof Error
          ? error.message
          : "Could not add members to this group."
      );
    } finally {
      setIsAddingGroupMembers(false);
    }
  };

  const closeProfileEditor = () => {
    if (isSavingProfile) return;
    setIsProfileEditorOpen(false);
    setProfileCropSource(null);
    setProfileName(currentUser.name);
    setProfileImageFile(null);
    setProfileError(null);
  };

  const openProfileEditor = () => {
    setProfileName(currentUser.name);
    setProfileImageFile(null);
    setProfileError(null);
    setProfileNotice(null);
    setIsProfileEditorOpen(true);
  };

  const submitGroup = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!onCreateGroup || isCreatingGroup) return;

    setGroupError(null);
    setIsCreatingGroup(true);
    try {
      await onCreateGroup(
        groupName,
        groupDescription,
        selectedGroupMembers,
        groupLogo,
        addMemeber
      );
    } catch (error) {
      console.error("Could not create group:", error);
      setGroupError(error instanceof Error ? error.message : String(error));
    } finally {
      setIsCreatingGroup(false);
    }
  };

  const updatePreference = (key: PreferenceKey) => {
    onPreferencesChange({
      ...preferences,
      [key]: !preferences[key],
    });
  };

  const changeTheme = (nextTheme: ChatTheme) => {
    onThemeChange(nextTheme);
  };

  const copyInviteUrl = async () => {
    if (!inviteUrl) return;

    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopyMessage("Invite link copied.");
    } catch (error) {
      console.error("Failed to copy the invite link:", error);
      setCopyMessage("Could not copy the link. Select and copy it below.");
    }
  };

  const panelBackground = isDark
    ? "bg-[#090714] text-white"
    : "bg-[#F8F7FC] text-slate-900";

  const subtleText = isDark
    ? "text-emerald-100/50"
    : "text-slate-500";
  const viewedMember = members.find(
    (member) => member.user_id === selectedProfileId
  );
  const isViewingCurrentUser = selectedProfileId === currentUser.id;
  const viewedProfileName = isViewingCurrentUser
    ? currentUser.name
    : viewedMember?.full_name || viewedMember?.email || "Group member";
  const viewedProfileAvatar = isViewingCurrentUser
    ? currentUser.avatarUrl
    : viewedMember?.profile_image;
  const viewedGroupAvatar = chat?.avatarUrl;
  const viewedProfileEmail = isViewingCurrentUser
    ? currentUser.email
    : viewedMember?.email;
  const viewedProfilePhone = isViewingCurrentUser
    ? null
    : viewedMember?.phone_number;
  const groupMemberEntries = (groupMemberIds ?? []).map((userId) => {
    const member = members.find((candidate) => candidate.user_id === userId);
    const isCurrentUser = userId === currentUser.id;
    return {
      userId,
      name: isCurrentUser
        ? currentUser.name
        : member?.full_name?.trim() || member?.email || "Group member",
      email: isCurrentUser ? currentUser.email : member?.email,
      avatarUrl: isCurrentUser ? currentUser.avatarUrl : member?.profile_image,
      isCreator: userId === chat?.createdBy,
    };
  });
  const groupMemberIdSet = new Set(groupMemberIds ?? []);
  const addableGroupMembers = members.filter(
    (member) =>
      member.user_id !== currentUser.id &&
      !groupMemberIdSet.has(member.user_id)
  );

  if (view === "update") {
    return (
      <section
        key={view}
        className="page-navigation-enter fixed inset-0 z-[80] h-[100dvh] w-full min-w-0 overflow-y-auto"
      >
        <StatusPage
          userId={currentUser.id}
          currentUserName={currentUser.name}
          currentUserAvatar={currentUser.avatarUrl}
          isDark={isDark}
          onBack={onBack}
          onOverlayVisibilityChange={setIsStatusOverlayOpen}
        />
      </section>
    );
  }

  // ==========================================
  // SETTINGS VIEW
  // ==========================================

  if (view === "settings") {
    return (
      <section
        key={view}
        className={`page-navigation-enter fixed inset-0 z-[80] flex h-[100dvh] w-full min-w-0 flex-col overflow-hidden ${panelBackground}`}
      >
        {/* SETTINGS HEADER */}

        <header
          className={`h-[76px] shrink-0 border-b ${isDark ? "border-[#302844]" : "border-[#E8E2F0]"}`}
        >
          <div className="mx-auto flex h-full w-full max-w-6xl items-center gap-3 px-5 md:px-8">
            <button
              type="button"
              onClick={onBack}
              aria-label="Go back"
              className={`flex h-10 w-10 items-center justify-center rounded-xl transition ${
                isDark
                  ? "text-[#C4B5FD] hover:bg-[#201A35]"
                  : "text-[#7C3AED] hover:bg-[#F1EDFA]"
              }`}
            >
              <ArrowLeft size={21} />
            </button>

            <div>
              <h2 className="text-base font-bold">
                Settings
              </h2>

              <p className={`text-xs ${subtleText}`}>
                Manage your chat experience
              </p>
            </div>
          </div>
        </header>

        {/* SETTINGS CONTENT */}

        <div className="min-h-0 flex-1 overflow-y-auto p-5 pb-28 md:p-8 md:pb-8">
          <div className="mx-auto w-full max-w-4xl space-y-7">
            {membersError && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
              >
                Could not refresh members and groups: {membersError}
              </p>
            )}

            {/* PROFILE */}

            <section>
              <h3 className="mb-4 text-sm font-bold">
                Your account
              </h3>

              <div
                className={`rounded-2xl border p-5 ${
                  isDark
                    ? "border-[#302844] bg-[#151225]"
                    : "border-slate-200 bg-white"
                }`}
              >
                <div className="flex items-center gap-4">
                  {currentUser.avatarUrl ? (
                    <button
                      type="button"
                      aria-label="View larger profile photo"
                      onClick={() => {
                        const url = currentUser.avatarUrl;
                        if (url) {
                          setExpandedPhoto({
                            url,
                            name: currentUser.name,
                          });
                        }
                      }}
                      className="shrink-0 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
                    >
                      <Avatar
                        name={currentUser.name}
                        url={currentUser.avatarUrl}
                        size="large"
                      />
                    </button>
                  ) : (
                    <Avatar name={currentUser.name} size="large" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{currentUser.name}</p>
                    <p className={`mt-1 truncate text-xs ${subtleText}`}>
                      {currentUser.email || "Update your display name and photo"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={openProfileEditor}
                    disabled={!onUpdateProfile}
                    className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-[#7C3AED]/20 bg-[#F1EDFA] px-3 py-2.5 text-sm font-semibold text-[#6D28D9] transition hover:bg-[#E9DDFB] disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#A78BFA]/25 dark:bg-[#201A35] dark:text-[#C4B5FD] dark:hover:bg-[#302844]"
                  >
                    <Pencil size={15} aria-hidden="true" />
                    Edit profile
                  </button>
                </div>
                {(profileError || profileNotice) && (
                  <p
                    className={`mt-4 text-sm ${
                      profileError ? "text-red-500" : "text-emerald-600"
                    }`}
                    role={profileError ? "alert" : "status"}
                  >
                    {profileError || profileNotice}
                  </p>
                )}
              </div>
            </section>

            {/* MEMBER LINK */}

            <section>
              <h3 className="mb-4 text-sm font-bold">
                Link a member
              </h3>

              <div
                className={`flex flex-col items-center gap-5 rounded-2xl border p-5 sm:flex-row ${
                  isDark
                    ? "border-[#302844] bg-[#151225]"
                    : "border-slate-200 bg-white"
                }`}
              >
                <div className="shrink-0 rounded-2xl bg-white p-3">
                  {inviteUrl ? (
                    <QRCodeSVG
                      value={inviteUrl}
                      size={176}
                      level="M"
                      includeMargin
                      bgColor="#FFFFFF"
                      fgColor="#191329"
                      aria-label="QR code to link a member to your account"
                    />
                  ) : (
                    <div className="h-44 w-44 animate-pulse rounded-lg bg-slate-100" />
                  )}
                </div>

                <div className="min-w-0 flex-1 text-center sm:text-left">
                  <p className="text-sm font-semibold">
                    Scan to connect with you
                  </p>
                  <p className={`mt-1 text-xs leading-5 ${subtleText}`}>
                    Share this QR code or link. After signing in, the person
                    who scans it will be added to your members.
                  </p>

                  <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                    <input
                      aria-label="Member invite link"
                      className={`min-w-0 flex-1 rounded-xl border px-3 py-2 text-xs ${
                        isDark
                          ? "border-[#302844] bg-[#090714] text-white"
                          : "border-slate-200 bg-slate-50 text-slate-700"
                      }`}
                      readOnly
                      value={inviteUrl}
                    />
                    <button
                      type="button"
                      onClick={copyInviteUrl}
                      disabled={!inviteUrl}
                      className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <Copy size={16} />
                      Copy link
                    </button>
                  </div>

                  {copyMessage && (
                    <p
                      className={`mt-2 text-xs ${
                        copyMessage.startsWith("Could not")
                          ? "text-red-500"
                          : "text-emerald-600"
                      }`}
                      aria-live="polite"
                    >
                      {copyMessage}
                    </p>
                  )}
                </div>
              </div>

              {isProfileEditorOpen && (
                <div
                  className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 p-4"
                  onClick={(event) => {
                    if (event.target === event.currentTarget) closeProfileEditor();
                  }}
                >
                  <section
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="edit-profile-title"
                    className={`chat-pop-in w-full max-w-md rounded-3xl border p-6 shadow-2xl ${
                      isDark
                        ? "border-[#302844] bg-[#151225] text-[#F5F3FF]"
                        : "border-[#E8E2F0] bg-white text-[#191329]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <h2 id="edit-profile-title" className="text-lg font-bold">
                          Edit your profile
                        </h2>
                        <p className={`mt-1 text-sm ${subtleText}`}>
                          Choose how your name and photo appear to others.
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label="Close profile editor"
                        onClick={closeProfileEditor}
                        disabled={isSavingProfile}
                        className={`flex size-9 shrink-0 items-center justify-center rounded-full transition disabled:opacity-50 ${
                          isDark
                            ? "text-[#AAA3BB] hover:bg-white/[0.07]"
                            : "text-[#706B80] hover:bg-[#F1EDFA]"
                        }`}
                      >
                        <X size={18} />
                      </button>
                    </div>

                    <form onSubmit={saveProfile} className="mt-6">
                      <input
                        ref={profileImageInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        aria-label="Upload a profile photo"
                        onChange={(event) => {
                          const file = event.currentTarget.files?.[0] ?? null;
                          event.currentTarget.value = "";
                          selectProfileImage(file);
                        }}
                      />

                      <div className="flex flex-col items-center">
                        <button
                          type="button"
                          onClick={() => profileImageInputRef.current?.click()}
                          aria-label="Change profile photo"
                          className="group relative rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
                        >
                          <Avatar
                            name={profileName || currentUser.name}
                            url={profileImagePreview}
                            size="large"
                          />
                          <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/45 text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">
                            <Camera size={19} />
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => profileImageInputRef.current?.click()}
                          className="mt-3 text-sm font-semibold text-[#7C3AED] hover:underline dark:text-[#C4B5FD]"
                        >
                          Change photo
                        </button>
                      </div>

                      <label
                        htmlFor="profile-display-name"
                        className="mb-2 mt-6 block text-sm font-semibold"
                      >
                        Display name
                      </label>
                      <input
                        id="profile-display-name"
                        value={profileName}
                        onChange={(event) => setProfileName(event.target.value)}
                        maxLength={80}
                        required
                        className={`w-full rounded-xl border px-4 py-3 text-sm outline-none transition focus:border-[#7C3AED] focus:ring-2 focus:ring-[#7C3AED]/15 ${
                          isDark
                            ? "border-[#302844] bg-[#090714] text-[#F5F3FF]"
                            : "border-[#E8E2F0] bg-[#F8F7FC] text-[#191329]"
                        }`}
                      />

                      {profileError && (
                        <p className="mt-3 break-words text-sm text-red-500" role="alert">
                          {profileError}
                        </p>
                      )}

                      <div className="mt-6 flex justify-end gap-3">
                        <button
                          type="button"
                          onClick={closeProfileEditor}
                          disabled={isSavingProfile}
                          className={`rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:opacity-50 ${
                            isDark
                              ? "text-[#AAA3BB] hover:bg-white/[0.06]"
                              : "text-[#706B80] hover:bg-[#F1EDFA]"
                          }`}
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={
                            !onUpdateProfile ||
                            isSavingProfile ||
                            !profileName.trim()
                          }
                          className="rounded-xl bg-[#7C3AED] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#6D28D9] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {isSavingProfile ? "Saving..." : "Save changes"}
                        </button>
                      </div>
                    </form>
                  </section>
                </div>
              )}
              {profileCropSource && (
                <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
                  <section
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="profile-photo-crop-title"
                    className={`chat-pop-in w-full max-w-md rounded-3xl border p-5 shadow-2xl sm:p-6 ${
                      isDark
                        ? "border-[#302844] bg-[#151225] text-[#F5F3FF]"
                        : "border-[#E8E2F0] bg-white text-[#191329]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <h2
                          id="profile-photo-crop-title"
                          className="text-lg font-bold"
                        >
                          Adjust photo
                        </h2>
                        <p className={`mt-1 text-sm ${subtleText}`}>
                          Drag to position, then zoom to frame your photo.
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label="Cancel photo crop"
                        onClick={() => setProfileCropSource(null)}
                        disabled={isCroppingProfileImage}
                        className={`flex size-9 shrink-0 items-center justify-center rounded-full transition disabled:opacity-50 ${
                          isDark
                            ? "text-[#AAA3BB] hover:bg-white/[0.07]"
                            : "text-[#706B80] hover:bg-[#F1EDFA]"
                        }`}
                      >
                        <X size={18} />
                      </button>
                    </div>

                    <div
                      className="relative mx-auto mt-6 size-[240px] max-w-full touch-none cursor-grab overflow-hidden rounded-full bg-[#090714] active:cursor-grabbing"
                      onPointerDown={(event) => {
                        if (!profileCropImageSize) return;
                        event.currentTarget.setPointerCapture(event.pointerId);
                        profileCropDragRef.current = {
                          x: event.clientX,
                          y: event.clientY,
                          offsetX: profileCropOffset.x,
                          offsetY: profileCropOffset.y,
                        };
                      }}
                      onPointerMove={(event) => {
                        const drag = profileCropDragRef.current;
                        if (!drag || !profileCropImageSize) return;
                        const imageScale = Math.max(
                          PROFILE_CROP_SIZE / profileCropImageSize.width,
                          PROFILE_CROP_SIZE / profileCropImageSize.height
                        );
                        const maxX = Math.max(
                          0,
                          (profileCropImageSize.width *
                            imageScale *
                            profileCropZoom -
                            PROFILE_CROP_SIZE) /
                            2
                        );
                        const maxY = Math.max(
                          0,
                          (profileCropImageSize.height *
                            imageScale *
                            profileCropZoom -
                            PROFILE_CROP_SIZE) /
                            2
                        );
                        setProfileCropOffset({
                          x: Math.max(
                            -maxX,
                            Math.min(
                              maxX,
                              drag.offsetX + event.clientX - drag.x
                            )
                          ),
                          y: Math.max(
                            -maxY,
                            Math.min(
                              maxY,
                              drag.offsetY + event.clientY - drag.y
                            )
                          ),
                        });
                      }}
                      onPointerUp={() => {
                        profileCropDragRef.current = null;
                      }}
                      onPointerCancel={() => {
                        profileCropDragRef.current = null;
                      }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        ref={profileCropImageRef}
                        src={profileCropSource.url}
                        alt="Profile photo crop preview"
                        draggable={false}
                        onLoad={(event) => {
                          setProfileCropImageSize({
                            width: event.currentTarget.naturalWidth,
                            height: event.currentTarget.naturalHeight,
                          });
                        }}
                        onError={() => {
                          setProfileError("Could not read this photo. Choose another image.");
                          setProfileCropSource(null);
                        }}
                        className="pointer-events-none absolute left-1/2 top-1/2 max-w-none select-none"
                        style={{
                          width: profileCropImageSize
                            ? `${
                                profileCropImageSize.width *
                                Math.max(
                                  PROFILE_CROP_SIZE /
                                    profileCropImageSize.width,
                                  PROFILE_CROP_SIZE /
                                    profileCropImageSize.height
                                )
                              }px`
                            : undefined,
                          height: profileCropImageSize
                            ? `${
                                profileCropImageSize.height *
                                Math.max(
                                  PROFILE_CROP_SIZE /
                                    profileCropImageSize.width,
                                  PROFILE_CROP_SIZE /
                                    profileCropImageSize.height
                                )
                              }px`
                            : undefined,
                          transform: `translate(-50%, -50%) translate(${profileCropOffset.x}px, ${profileCropOffset.y}px) scale(${profileCropZoom})`,
                        }}
                      />
                      {!profileCropImageSize && (
                        <span className="absolute inset-0 animate-pulse bg-[#201A35]" />
                      )}
                    </div>

                    <label className="mt-6 flex items-center gap-3 text-sm font-medium">
                      <ZoomIn size={18} className="shrink-0 text-[#7C3AED]" />
                      <span className="sr-only">Zoom photo</span>
                      <input
                        type="range"
                        min="1"
                        max="3"
                        step="0.01"
                        value={profileCropZoom}
                        onChange={(event) =>
                          setProfileCropZoom(Number(event.target.value))
                        }
                        className="w-full accent-[#7C3AED]"
                      />
                      <span className="w-12 text-right text-xs tabular-nums">
                        {Math.round(profileCropZoom * 100)}%
                      </span>
                    </label>

                    <div className="mt-6 flex justify-end gap-3">
                      <button
                        type="button"
                        onClick={() => setProfileCropSource(null)}
                        disabled={isCroppingProfileImage}
                        className={`rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:opacity-50 ${
                          isDark
                            ? "text-[#AAA3BB] hover:bg-white/[0.06]"
                            : "text-[#706B80] hover:bg-[#F1EDFA]"
                        }`}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => void confirmProfileCrop()}
                        disabled={
                          !profileCropImageSize || isCroppingProfileImage
                        }
                        className="rounded-xl bg-[#7C3AED] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#6D28D9] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {isCroppingProfileImage ? "Applying…" : "Use photo"}
                      </button>
                    </div>
                  </section>
                </div>
              )}
            </section>

            {/* APPEARANCE */}

            <section>
              <h3 className="mb-4 text-sm font-bold">
                Appearance
              </h3>

              <div
                className={`rounded-2xl border p-5 ${
                  isDark
                    ? "border-[#302844] bg-[#151225]"
                    : "border-slate-200 bg-white"
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                      isDark
                        ? "bg-[#201A35] text-emerald-300"
                        : "bg-emerald-50 text-emerald-600"
                    }`}
                  >
                    {isDark ? (
                      <Moon size={19} />
                    ) : (
                      <Sun size={19} />
                    )}
                  </div>

                  <div>
                    <p className="text-sm font-semibold">
                      Chat theme
                    </p>

                    <p className={`mt-1 text-xs ${subtleText}`}>
                      Choose your preferred appearance
                    </p>
                  </div>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => changeTheme("light")}
                    className={`flex items-center justify-center gap-2 rounded-xl border p-3 text-sm font-semibold transition ${
                      theme === "light"
                        ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950"
                        : isDark
                          ? "border-[#302844] text-emerald-100/70 hover:bg-[#201A35]"
                          : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <Sun size={18} />
                    Light

                    {theme === "light" && (
                      <Check size={16} />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => changeTheme("dark")}
                    className={`flex items-center justify-center gap-2 rounded-xl border p-3 text-sm font-semibold transition ${
                      theme === "dark"
                        ? "border-emerald-500 bg-emerald-950 text-emerald-200"
                        : isDark
                          ? "border-[#302844] text-emerald-100/70 hover:bg-[#201A35]"
                          : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <Moon size={18} />
                    Dark

                    {theme === "dark" && (
                      <Check size={16} />
                    )}
                  </button>
                </div>
              </div>
            </section>

            {/* NOTIFICATIONS */}

            <section>
              <h3 className="mb-4 text-sm font-bold">
                Notifications
              </h3>

              <div
                className={`divide-y rounded-2xl border px-5 ${
                  isDark
                    ? "divide-[#302844] border-[#302844] bg-[#151225]"
                    : "divide-slate-100 border-slate-200 bg-white"
                }`}
              >
                <PreferenceRow
                  icon={Bell}
                  title="Desktop notifications"
                  description="Receive notifications when new messages arrive"
                  checked={preferences.desktopNotifications}
                  onToggle={() =>
                    updatePreference("desktopNotifications")
                  }
                  isDark={isDark}
                />

                <PreferenceRow
                  icon={Volume2}
                  title="Notification sounds"
                  description="Play a sound when a new message arrives"
                  checked={preferences.soundNotifications}
                  onToggle={() =>
                    updatePreference("soundNotifications")
                  }
                  isDark={isDark}
                />
                {notificationError && (
                  <p
                    role="alert"
                    className="py-3 text-xs text-red-600 dark:text-red-300"
                  >
                    {notificationError}
                  </p>
                )}
                {ownPresenceError && (
                  <p
                    role="alert"
                    className="py-3 text-xs text-red-600 dark:text-red-300"
                  >
                    {ownPresenceError}
                  </p>
                )}
              </div>
            </section>

            {/* PRIVACY */}

            <section>
              <h3 className="mb-4 text-sm font-bold">
                Privacy and visibility
              </h3>

              <div
                className={`divide-y rounded-2xl border px-5 ${
                  isDark
                    ? "divide-[#302844] border-[#302844] bg-[#151225]"
                    : "divide-slate-100 border-slate-200 bg-white"
                }`}
              >
                <PreferenceRow
                  icon={Eye}
                  title="Read receipts"
                  description="Allow conversation participants to see when messages are read"
                  checked={preferences.readReceipts}
                  onToggle={() =>
                    updatePreference("readReceipts")
                  }
                  isDark={isDark}
                />

                <PreferenceRow
                  icon={CircleDot}
                  title="Online visibility"
                  description="Show your online presence to other members"
                  checked={preferences.showOnlineStatus}
                  onToggle={() =>
                    updatePreference("showOnlineStatus")
                  }
                  isDark={isDark}
                />
              </div>
            </section>

            {/* BLOCKED MEMBERS */}

            <section>
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold">Blocked members</h3>
                  <p className={`mt-1 text-xs ${subtleText}`}>
                    Hidden from your main conversation list.
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                    isDark
                      ? "bg-[#201A35] text-[#C4B5FD]"
                      : "bg-[#F1EDFA] text-[#6D28D9]"
                  }`}
                >
                  {blockedMembers.length}
                </span>
              </div>

              <div
                className={`divide-y overflow-hidden rounded-2xl border ${
                  isDark
                    ? "divide-[#302844] border-[#302844] bg-[#151225]"
                    : "divide-[#E8E2F0] border-[#E8E2F0] bg-white"
                }`}
              >
                {blockedMembers.length === 0 ? (
                  <p className={`p-5 text-sm ${subtleText}`}>
                    You have no blocked members.
                  </p>
                ) : (
                  blockedMembers.map((member) => {
                    const name =
                      member.full_name?.trim() || member.email || "Member";
                    return (
                      <div
                        key={member.user_id}
                        className="flex items-center gap-3 p-4"
                      >
                        <Avatar
                          name={name}
                          url={member.profile_image ?? null}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">
                            {name}
                          </p>
                          {member.email && (
                            <p className={`mt-0.5 truncate text-xs ${subtleText}`}>
                              {member.email}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={!onRestoreMembers || isRestoringBlockedItem}
                          onClick={() => {
                            setBlockedMembersError(null);
                            setPendingBlockedRestore({
                              kind: "member",
                              id: member.user_id,
                              name,
                            });
                          }}
                          aria-label={`Restore ${name}`}
                          title="Restore member"
                          className={`flex size-9 shrink-0 items-center justify-center rounded-full transition disabled:cursor-not-allowed disabled:opacity-50 ${
                            isDark
                              ? "text-[#C4B5FD] hover:bg-violet-400/10"
                              : "text-[#7C3AED] hover:bg-[#F1EDFA]"
                          }`}
                        >
                          <RotateCcw size={17} />
                        </button>
                        <button
                          type="button"
                          disabled={!onSelectMemberChat}
                          onClick={() =>
                            onSelectMemberChat?.(member.user_id)
                          }
                          aria-label={`Open chat with ${name}`}
                          title="Open chat"
                          className={`flex size-9 shrink-0 items-center justify-center rounded-full transition disabled:cursor-not-allowed disabled:opacity-50 ${
                            isDark
                              ? "text-[#C4B5FD] hover:bg-white/[0.07]"
                              : "text-[#7C3AED] hover:bg-[#F1EDFA]"
                          }`}
                        >
                          <MessageCircle size={18} />
                        </button>
                        <button
                          type="button"
                          disabled={!onPermanentlyDeleteMembers}
                          onClick={() => {
                            setBlockedMembersError(null);
                            setPendingPermanentMemberDeleteIds([
                              member.user_id,
                            ]);
                          }}
                          aria-label={`Permanently delete ${name}`}
                          title="Permanently delete member"
                          className="flex size-9 shrink-0 items-center justify-center rounded-full text-red-600 transition hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-300 dark:hover:bg-red-950/40"
                        >
                          <Trash2 size={17} />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
              {blockedMembersError && pendingPermanentMemberDeleteIds.length === 0 && (
                <p className="mt-3 text-sm text-red-600 dark:text-red-300" role="alert">
                  {blockedMembersError}
                </p>
              )}
            </section>

            <section>
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold">Blocked groups</h3>
                  <p className={`mt-1 text-xs ${subtleText}`}>
                    Hidden from your main group list. Other members keep access.
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                    isDark
                      ? "bg-[#201A35] text-[#C4B5FD]"
                      : "bg-[#F1EDFA] text-[#6D28D9]"
                  }`}
                >
                  {blockedGroups.length}
                </span>
              </div>

              <div
                className={`divide-y overflow-hidden rounded-2xl border ${
                  isDark
                    ? "divide-[#302844] border-[#302844] bg-[#151225]"
                    : "divide-[#E8E2F0] border-[#E8E2F0] bg-white"
                }`}
              >
                {blockedGroups.length === 0 ? (
                  <p className={`p-5 text-sm ${subtleText}`}>
                    You have no blocked groups.
                  </p>
                ) : (
                  blockedGroups.map((group) => (
                    <div
                      key={group.id}
                      className="flex items-center gap-3 p-4"
                    >
                      <Avatar
                        name={group.name}
                        url={group.group_logo ?? null}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">
                          {group.name}
                        </p>
                        {group.description && (
                          <p className={`mt-0.5 truncate text-xs ${subtleText}`}>
                            {group.description}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={!onRestoreGroups || isRestoringBlockedItem}
                        onClick={() => {
                          setBlockedMembersError(null);
                          setPendingBlockedRestore({
                            kind: "group",
                            id: group.id,
                            name: group.name,
                          });
                        }}
                        aria-label={`Restore ${group.name}`}
                        title="Restore group"
                        className={`flex size-9 shrink-0 items-center justify-center rounded-full transition disabled:cursor-not-allowed disabled:opacity-50 ${
                          isDark
                            ? "text-[#C4B5FD] hover:bg-violet-400/10"
                            : "text-[#7C3AED] hover:bg-[#F1EDFA]"
                        }`}
                      >
                        <RotateCcw size={17} />
                      </button>
                      <button
                        type="button"
                        disabled={!onSelectGroupChat}
                        onClick={() => onSelectGroupChat?.(group.id)}
                        aria-label={`Open ${group.name} group chat`}
                        title="Open group chat"
                        className={`flex size-9 shrink-0 items-center justify-center rounded-full transition disabled:cursor-not-allowed disabled:opacity-50 ${
                          isDark
                            ? "text-[#C4B5FD] hover:bg-white/[0.07]"
                            : "text-[#7C3AED] hover:bg-[#F1EDFA]"
                        }`}
                      >
                        <MessageCircle size={18} />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* SECURITY INFORMATION */}

            <section
              className={`flex items-start gap-3 rounded-2xl border p-4 ${
                isDark
                  ? "border-[#302844] bg-[#151225]"
                  : "border-emerald-100 bg-emerald-50/70"
              }`}
            >
              <Lock
                size={19}
                className="mt-0.5 shrink-0 text-emerald-600"
              />

              <div>
                <p className="text-sm font-semibold">
                  Your conversations matter
                </p>

                <p
                  className={`mt-1 text-xs leading-5 ${
                    isDark
                      ? "text-emerald-100/50"
                      : "text-slate-600"
                  }`}
                >
                  ServeNext conversations are restricted
                  according to your account permissions and
                  conversation membership.
                </p>
              </div>
            </section>

            <section
              className={`rounded-2xl border p-5 ${
                isDark
                  ? "border-[#302844] bg-[#151225]"
                  : "border-slate-200 bg-white"
              }`}
            >
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <h3 className="text-sm font-bold">
                    Sign out
                  </h3>
                  <p className={`mt-1 text-xs ${subtleText}`}>
                    Sign out of your ServeNext account on this device.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={onSignOut}
                  disabled={isSigningOut}
                  className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                    isDark
                      ? "border-red-900/50 bg-red-950/30 text-red-300 hover:bg-red-950/60"
                      : "border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                  }`}
                >
                  <LogOut size={17} />
                  {isSigningOut ? "Signing out..." : "Sign out"}
                </button>
              </div>

              {signOutError && (
                <p className="mt-3 text-sm text-red-600" role="alert">
                  {signOutError}
                </p>
              )}
            </section>
          </div>
        </div>
        {pendingBlockedRestore && (
          <div
            className="fixed inset-0 z-[210] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
            onClick={(event) => {
              if (
                event.target === event.currentTarget &&
                !isRestoringBlockedItem
              ) {
                setPendingBlockedRestore(null);
                setBlockedMembersError(null);
              }
            }}
          >
            <section
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="restore-blocked-item-title"
              aria-describedby="restore-blocked-item-description"
              className={`w-full max-w-sm rounded-3xl border p-5 shadow-2xl ${
                isDark
                  ? "border-[#302844] bg-[#151225] text-[#F5F3FF]"
                  : "border-[#E8E2F0] bg-white text-[#191329]"
              }`}
            >
              <h2
                id="restore-blocked-item-title"
                className="text-base font-bold"
              >
                Restore {pendingBlockedRestore.name}?
              </h2>
              <p
                id="restore-blocked-item-description"
                className={`mt-2 text-sm leading-6 ${subtleText}`}
              >
                This {pendingBlockedRestore.kind} will return to your active
                conversation list.
              </p>
              {blockedMembersError && (
                <p
                  role="alert"
                  className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-200"
                >
                  {blockedMembersError}
                </p>
              )}
              <div className="mt-5 flex justify-end gap-3">
                <button
                  type="button"
                  disabled={isRestoringBlockedItem}
                  onClick={() => {
                    setPendingBlockedRestore(null);
                    setBlockedMembersError(null);
                  }}
                  className={`rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:opacity-50 ${
                    isDark
                      ? "text-[#AAA3BB] hover:bg-white/[0.06]"
                      : "text-[#706B80] hover:bg-[#F1EDFA]"
                  }`}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isRestoringBlockedItem}
                  onClick={() => void confirmBlockedRestore()}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#7C3AED] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#6D28D9] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isRestoringBlockedItem ? "Restoring..." : "Restore"}
                </button>
              </div>
            </section>
          </div>
        )}
        {pendingPermanentMemberDeleteIds.length > 0 && (
          <div
            className="fixed inset-0 z-[200] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
            onClick={(event) => {
              if (
                event.target === event.currentTarget &&
                !isDeletingBlockedMembers
              ) {
                setPendingPermanentMemberDeleteIds([]);
                setBlockedMembersError(null);
              }
            }}
          >
            <section
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="permanent-member-delete-title"
              aria-describedby="permanent-member-delete-description"
              className={`w-full max-w-sm rounded-3xl border p-5 shadow-2xl ${
                isDark
                  ? "border-[#302844] bg-[#151225] text-[#F5F3FF]"
                  : "border-[#E8E2F0] bg-white text-[#191329]"
              }`}
            >
              <h2
                id="permanent-member-delete-title"
                className="text-base font-bold"
              >
                Permanently delete{" "}
                {pendingPermanentMemberDeleteIds.length === 1
                  ? "this member"
                  : "these members"}
                ?
              </h2>
              <p
                id="permanent-member-delete-description"
                className={`mt-2 text-sm leading-6 ${subtleText}`}
              >
                This marks the blocked member links for permanent deletion.
                They will disappear from this list and be removed by the
                cleanup job.
              </p>
              {blockedMembersError && (
                <p
                  role="alert"
                  className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-200"
                >
                  {blockedMembersError}
                </p>
              )}
              <div className="mt-5 flex justify-end gap-3">
                <button
                  type="button"
                  disabled={isDeletingBlockedMembers}
                  onClick={() => {
                    setPendingPermanentMemberDeleteIds([]);
                    setBlockedMembersError(null);
                  }}
                  className={`rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:opacity-50 ${
                    isDark
                      ? "text-[#AAA3BB] hover:bg-white/[0.06]"
                      : "text-[#706B80] hover:bg-[#F1EDFA]"
                  }`}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isDeletingBlockedMembers || !onPermanentlyDeleteMembers}
                  onClick={() => void confirmPermanentMemberDelete()}
                  className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isDeletingBlockedMembers
                    ? "Deleting..."
                    : "Delete permanently"}
                </button>
              </div>
            </section>
          </div>
        )}
        {expandedPhoto && (
          <PhotoPreview
            photo={expandedPhoto}
            isDark={isDark}
            onClose={() => setExpandedPhoto(null)}
          />
        )}
      </section>
    );
  }

  if (view === "create-group") {
    return (
      <section
        key={view}
        className={`page-navigation-enter fixed inset-0 z-[80] flex h-[100dvh] w-full min-w-0 flex-col overflow-hidden ${panelBackground}`}
      >
        <header
          className="flex h-[76px] shrink-0 items-center gap-3 px-5 md:px-8"
        >
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to conversations"
            className={`flex h-10 w-10 items-center justify-center rounded-xl transition ${
              isDark
                ? "text-[#C4B5FD] hover:bg-[#201A35]"
                : "text-[#7C3AED] hover:bg-[#F1EDFA]"
            }`}
          >
            <ArrowLeft size={21} />
          </button>
          <div>
            <h2 className="text-base font-bold">Create a group</h2>
            <p className={`text-xs ${subtleText}`}>
              Bring your people together in one conversation.
            </p>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto p-5 md:p-8">
          <form
            onSubmit={submitGroup}
            className={`mx-auto max-w-2xl space-y-6 rounded-3xl border p-5 sm:p-7 ${
              isDark
                ? "border-[#302844] bg-[#151225]"
                : "border-[#E8E2F0] bg-white shadow-sm"
            }`}
          >
            <div>
              <label
                htmlFor="group-name"
                className="mb-2 block text-sm font-semibold"
              >
                Group name
              </label>
              <input
                id="group-name"
                value={groupName}
                onChange={(event) => setGroupName(event.target.value)}
                maxLength={80}
                required
                placeholder="e.g. Project team"
                className={`w-full rounded-xl border px-4 py-3 text-sm outline-none transition focus:border-[#7C3AED] focus:ring-2 focus:ring-[#7C3AED]/15 ${
                  isDark
                    ? "border-[#302844] bg-[#090714] text-[#F5F3FF] placeholder:text-[#AAA3BB]"
                    : "border-[#E8E2F0] bg-[#F8F7FC] text-[#191329] placeholder:text-[#706B80]"
                }`}
              />
            </div>

            <div>
              <label
                htmlFor="group-logo"
                className="mb-2 block text-sm font-semibold"
              >
                Group logo <span className={subtleText}>(optional, up to 5 MB)</span>
              </label>
              <input
                ref={groupLogoInputRef}
                id="group-logo"
                type="file"
                accept="image/avif,image/gif,image/jpeg,image/png,image/webp"
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0] ?? null;
                  event.currentTarget.value = "";
                  selectGroupLogo(file);
                }}
                className="sr-only"
              />
              <label
                htmlFor="group-logo"
                onDragOver={(event) => {
                  event.preventDefault();
                  setIsDraggingGroupLogo(true);
                }}
                onDragLeave={(event) => {
                  const relatedTarget = event.relatedTarget;
                  if (
                    !(relatedTarget instanceof Node) ||
                    !event.currentTarget.contains(relatedTarget)
                  ) {
                    setIsDraggingGroupLogo(false);
                  }
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  setIsDraggingGroupLogo(false);
                  selectGroupLogo(event.dataTransfer.files[0] ?? null);
                }}
                className={`group flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-5 py-7 text-center outline-none transition duration-200 hover:-translate-y-0.5 hover:shadow-lg focus-within:ring-2 focus-within:ring-[#7C3AED]/30 ${
                  isDraggingGroupLogo
                    ? "scale-[1.01] border-[#7C3AED] bg-[#7C3AED]/10 shadow-lg shadow-[#7C3AED]/10"
                    : isDark
                      ? "border-[#493b68] bg-[#090714]/70 hover:border-[#A78BFA] hover:bg-[#201A35]"
                      : "border-[#d8c8f4] bg-white/70 hover:border-[#7C3AED] hover:bg-[#F1EDFA]"
                }`}
              >
                {groupLogoPreview ? (
                  <span className="flex size-20 items-center justify-center overflow-hidden rounded-2xl border border-[#E8E2F0] bg-[#F1EDFA] shadow-md dark:border-[#493b68] dark:bg-[#201A35]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={groupLogoPreview}
                      alt=""
                      className="size-full object-cover"
                    />
                  </span>
                ) : (
                  <span
                    className={`flex size-14 items-center justify-center rounded-2xl transition duration-200 group-hover:scale-105 group-hover:rotate-3 ${
                      isDark
                        ? "bg-[#201A35] text-[#C4B5FD]"
                        : "bg-[#F1EDFA] text-[#7C3AED]"
                    }`}
                  >
                    <UploadCloud size={25} />
                  </span>
                )}
                <span>
                  <span className="block text-sm font-semibold">
                    {groupLogo ? groupLogo.name : "Drop your group logo here"}
                  </span>
                  <span className={`mt-1 block text-xs ${subtleText}`}>
                    Click to browse | AVIF, GIF, JPEG, PNG, or WEBP
                  </span>
                </span>
              </label>
              {groupLogo && groupLogoPreview && (
                <div className="mt-3 flex items-center gap-3">
                  <span className={`text-xs ${subtleText}`}>
                    Logo ready to upload
                  </span>
                  <button
                    type="button"
                    onClick={clearGroupLogo}
                    className={`ml-auto rounded-lg px-3 py-1.5 text-xs font-semibold transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 ${
                      isDark ? "text-[#C4B5FD]" : "text-[#7C3AED]"
                    }`}
                  >
                    Remove
                  </button>
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="group-description"
                className="mb-2 block text-sm font-semibold"
              >
                Description <span className={subtleText}>(optional)</span>
              </label>
              <textarea
                ref={groupDescriptionRef}
                id="group-description"
                value={groupDescription}
                onChange={(event) => {
                  setGroupDescription(event.target.value);
                  event.currentTarget.style.height = "auto";
                  event.currentTarget.style.height = `${event.currentTarget.scrollHeight}px`;
                }}
                maxLength={240}
                rows={3}
                placeholder="What is this group for?"
                className={`w-full resize-none overflow-hidden rounded-xl border px-4 py-3 text-sm outline-none transition focus:border-[#7C3AED] focus:ring-2 focus:ring-[#7C3AED]/15 ${
                  isDark
                    ? "border-[#302844] bg-[#090714] text-[#F5F3FF] placeholder:text-[#AAA3BB]"
                    : "border-[#E8E2F0] bg-[#F8F7FC] text-[#191329] placeholder:text-[#706B80]"
                }`}
              />
            </div>

            <div>
              <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold">Add members</h3>
                  <p className={`mt-1 text-xs ${subtleText}`}>
                    You will also be added as the group creator.
                  </p>
                </div>
                <span className="rounded-full bg-[#F1EDFA] px-2.5 py-1 text-xs font-semibold text-[#6D28D9] dark:bg-[#201A35] dark:text-[#C4B5FD]">
                  {selectedGroupMembers.length} selected
                </span>
              </div>

              <label
                className={`mb-3 flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm ${
                  isDark
                    ? "border-[#302844] bg-[#090714]/70"
                    : "border-[#E8E2F0] bg-[#F8F7FC]"
                }`}
              >
                <input
                  type="checkbox"
                  checked={addMemeber}
                  onChange={(event) => setAddMemeber(event.target.checked)}
                  className="mt-0.5 size-4 accent-[#7C3AED]"
                />
                <span>
                  <span className="block font-semibold">
                    Let group members add people
                  </span>
                  <span className={`mt-1 block text-xs ${subtleText}`}>
                    Off by default. When off, only the group creator can add
                    members.
                  </span>
                </span>
              </label>

              <div
                className={`max-h-72 overflow-y-auto rounded-2xl border ${
                  isDark ? "border-[#302844]" : "border-[#E8E2F0]"
                }`}
              >
                {members.length === 0 ? (
                  <p className={`p-4 text-sm ${subtleText}`}>
                    No linked members are available to add.
                  </p>
                ) : (
                  members.map((member) => {
                    const checked = selectedGroupMembers.includes(member.user_id);
                    return (
                      <label
                        key={member.user_id}
                        className={`flex cursor-pointer items-center gap-3 border-b px-4 py-3 last:border-b-0 ${
                          isDark
                            ? "border-[#302844] hover:bg-white/[0.04]"
                            : "border-[#E8E2F0] hover:bg-[#F8F7FC]"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedGroupMembers((current) =>
                              checked
                                ? current.filter((id) => id !== member.user_id)
                                : [...current, member.user_id]
                            )
                          }
                          className="size-4 accent-[#7C3AED]"
                        />
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#F1EDFA] text-xs font-bold text-[#6D28D9] dark:bg-[#201A35] dark:text-[#C4B5FD]">
                          {getInitials(
                            member.full_name || member.email || "Member"
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">
                            {member.full_name || member.email || "Member"}
                          </span>
                          <span className={`block truncate text-xs ${subtleText}`}>
                            {member.email || ""}
                          </span>
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>

            {groupError && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
              >
                {groupError}
              </p>
            )}

            <div className="flex flex-col-reverse justify-end gap-3 sm:flex-row">
              <button
                type="button"
                onClick={onBack}
                className={`rounded-xl px-5 py-3 text-sm font-semibold transition ${
                  isDark
                    ? "text-[#AAA3BB] hover:bg-white/[0.06]"
                    : "text-[#706B80] hover:bg-[#F1EDFA]"
                }`}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  !onCreateGroup ||
                  !groupName.trim() ||
                  selectedGroupMembers.length === 0 ||
                  isCreatingGroup
                }
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#7C3AED] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#6D28D9] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isCreatingGroup ? "Creating..." : "Create group"}
              </button>
            </div>
          </form>
        </div>
      </section>
    );
  }

  // ==========================================
  // EMPTY CONVERSATION VIEW
  // ==========================================

  if (!chat) {
    return (
      <section
        key={view}
        className={`page-navigation-enter relative flex h-full min-w-0 flex-1 flex-col items-center justify-center overflow-hidden pb-24 md:pb-0 ${panelBackground}`}
      >
        <div
          className={`absolute inset-0 opacity-30 ${
            isDark
              ? "bg-[radial-gradient(circle_at_center,#7C3AED_0%,transparent_65%)]"
              : "bg-[radial-gradient(circle_at_center,#EDE9FE_0%,transparent_65%)]"
          }`}
        />

        <div className="relative flex max-w-sm flex-col items-center px-6 text-center">
          <div
            className={`mb-6 flex h-24 w-24 items-center justify-center rounded-[30px] ${
              isDark
                ? "bg-[#151225] text-emerald-300"
                : "bg-emerald-50 text-emerald-600"
            }`}
          >
            <MessageCircle size={42} strokeWidth={1.5} />
          </div>

          <h2 className="text-2xl font-bold tracking-tight">
            Welcome to ServeNext Chat
          </h2>

          <p
            className={`mt-3 text-sm leading-6 ${subtleText}`}
          >
            Connect with your members, customers and support
            teams. Select a conversation from the left to
            get started.
          </p>

          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <div
              className={`flex items-center gap-2 rounded-full px-4 py-2 text-xs font-medium ${
                isDark
                  ? "bg-[#151225] text-emerald-200"
                  : "bg-white text-slate-600 shadow-sm"
              }`}
            >
              <Users size={15} />
              Members
            </div>

            <div
              className={`flex items-center gap-2 rounded-full px-4 py-2 text-xs font-medium ${
                isDark
                  ? "bg-[#151225] text-emerald-200"
                  : "bg-white text-slate-600 shadow-sm"
              }`}
            >
              <MessageCircle size={15} />
              Groups
            </div>

            <div
              className={`flex items-center gap-2 rounded-full px-4 py-2 text-xs font-medium ${
                isDark
                  ? "bg-[#151225] text-emerald-200"
                  : "bg-white text-slate-600 shadow-sm"
              }`}
            >
              <Headphones size={15} />
              Support
            </div>
          </div>
        </div>
      </section>
    );
  }

  // ==========================================
  // CONVERSATION VIEW
  // ==========================================

  return (
    <section
      key={view}
      className={`page-navigation-enter mobile-hide-scrollbars flex h-full min-w-0 flex-1 flex-col overflow-hidden ${panelBackground}`}
    >
      {/* CHAT HEADER */}

      <header
        className={`flex h-[76px] shrink-0 items-center gap-3 px-4 md:px-6 ${
          isDark
            ? "bg-[#151225]"
            : "bg-white"
        }`}
      >
        {isSelectingMessages ? (
          <>
            <button
              type="button"
              onClick={cancelMessageSelection}
              aria-label="Cancel message selection"
              className={`flex size-10 shrink-0 items-center justify-center rounded-full transition ${
                isDark
                  ? "text-[#F5F3FF] hover:bg-white/[0.07]"
                  : "text-[#191329] hover:bg-[#F1EDFA]"
              }`}
            >
              <X size={21} />
            </button>
            <h2
              aria-live="polite"
              className="min-w-0 flex-1 truncate text-base font-bold"
            >
              {selectedMessageIds.length} selected
            </h2>
            {messageSelectionMode === "forward" && (
              <button
                type="button"
                disabled={selectedMessageIds.length === 0 || !onForwardMessages}
                onClick={openForwardRecipients}
                className="inline-flex shrink-0 items-center gap-2 rounded-full bg-[#7C3AED] px-4 py-2.5 text-sm font-bold text-white shadow-md shadow-[#7C3AED]/20 transition hover:bg-[#6D28D9] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Forward size={18} />
                <span>Forward</span>
              </button>
            )}
            {messageSelectionMode === "for-me" && (
              <button
                type="button"
                disabled={selectedMessageIds.length === 0 || isDeletingMessages}
                onClick={() => void deleteSelectedMessagesForMe()}
                aria-label={
                  isDeletingMessages
                    ? "Deleting selected messages"
                    : "Delete selected messages for me"
                }
                title={isDeletingMessages ? "Deleting..." : "Delete for me"}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-red-600 px-3 py-2.5 text-sm font-bold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Trash2
                  size={18}
                  className={isDeletingMessages ? "animate-pulse" : ""}
                />
                <span>{isDeletingMessages ? "Deleting..." : "Delete"}</span>
              </button>
            )}
            {messageSelectionMode === "permanently" && (
              <button
                type="button"
                disabled={selectedMessageIds.length === 0 || isDeletingMessages}
                onClick={() =>
                  setPendingPermanentDeleteIds([...selectedMessageIds])
                }
                aria-label="Permanently delete selected messages"
                title="Delete permanently"
                className="flex size-10 shrink-0 items-center justify-center rounded-full bg-red-600 text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Trash2 size={18} />
              </button>
            )}
          </>
        ) : (
          <>
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to conversations"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-emerald-600 transition hover:bg-emerald-50 md:hidden"
        >
          <ArrowLeft size={21} />
        </button>

        {chat.kind === "group" ? (
          <button
            type="button"
            aria-label={`View ${chat.title} group details`}
            aria-haspopup="dialog"
            onClick={() => {
              setGroupActionError(null);
              setShowAddGroupMembers(false);
              setSelectedNewGroupMembers([]);
              setIsGroupInfoOpen(true);
            }}
            className="shrink-0 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
          >
            <Avatar name={chat.title} url={chat.avatarUrl} />
          </button>
        ) : chat.kind === "member" ? (
          <button
            type="button"
            aria-label={`View ${chat.title}'s profile`}
            aria-haspopup="dialog"
            onClick={() => setSelectedProfileId(chat.id)}
            className="shrink-0 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
          >
            <Avatar
              name={chat.title}
              url={chat.avatarUrl}
              online={chat.isOnline}
            />
          </button>
        ) : (
          <Avatar name={chat.title} url={chat.avatarUrl} />
        )}

        <div className="min-w-0 flex-1">
          {chat.kind === "group" ? (
            <button
              type="button"
              aria-label={`View ${chat.title} group details`}
              aria-haspopup="dialog"
              onClick={() => {
                setGroupActionError(null);
                setShowAddGroupMembers(false);
                setSelectedNewGroupMembers([]);
                setIsGroupInfoOpen(true);
              }}
              className="block max-w-full truncate text-left text-sm font-bold outline-none focus-visible:rounded focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
            >
              {chat.title}
            </button>
          ) : (
            <h2 className="truncate text-sm font-bold">{chat.title}</h2>
          )}

          <div className="mt-1 flex items-center gap-2">
            {chat.kind !== "group" && (
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  typingNames.length
                    ? "animate-pulse bg-[#7C3AED] dark:bg-[#C4B5FD]"
                    : chat.kind === "member" && chat.isOnline
                      ? "bg-emerald-500"
                      : "bg-slate-400"
                }`}
              />
            )}

            <p
              className={`truncate text-xs ${
                typingNames.length
                  ? "font-semibold text-[#7C3AED] dark:text-[#C4B5FD]"
                  : subtleText
              }`}
              role="status"
              aria-live="polite"
              title={presenceError ?? undefined}
            >
              {typingLabel
                ? `${typingLabel}…`
                : chat.kind === "group"
                ? typeof chat.membersCount === "number"
                  ? typeof chat.onlineMembersCount === "number"
                    ? `${chat.onlineMembersCount} online · ${chat.membersCount} members`
                    : `${chat.membersCount} members`
                  : presenceError
                    ? "Online count unavailable"
                    : "Group conversation"
                : chat.kind === "member"
                  ? chat.isOnline
                    ? "Online"
                    : presenceLoading && !chat.lastSeenAt
                      ? "Checking status..."
                      : presenceError && !chat.lastSeenAt
                        ? "Status unavailable"
                        : formatLastSeen(chat.lastSeenAt, presenceNow)
                  : chat.subtitle || "Conversation"}
            </p>
          </div>
        </div>

        {chat.kind === "support" && (
          <span className="hidden rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 sm:inline-flex">
            Support
          </span>
        )}

        {chat.kind === "announcement" && (
          <span className="hidden items-center rounded-full bg-[#F1EDFA] px-3 py-1.5 text-xs font-semibold text-[#6D28D9] dark:bg-[#201A35] dark:text-[#C4B5FD] sm:inline-flex">
            <Megaphone className="mr-1.5" size={14} />
            Announcement
          </span>
        )}

        {chat.kind === "group" && (
          <span className="hidden rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 sm:inline-flex">
            Group
          </span>
        )}
          </>
        )}
      </header>

      {/* MESSAGE AREA */}

      <div
        ref={messagesViewportRef}
        className={`chat-messages-scrollbar relative min-h-0 flex-1 select-none overflow-y-auto px-4 py-6 md:px-8 ${
          isDark
            ? "bg-[#090714]"
            : "bg-[#F8F7FC]"
        }`}
      >
        {showDeleteHint && chat.kind === "member" && (
          <div className="pointer-events-none absolute left-1/2 top-3 z-20 hidden -translate-x-1/2 md:block">
            <div
              role="status"
              className={`rounded-full border px-4 py-2 text-center text-xs shadow-lg ${
                isDark
                  ? "border-[#302844] bg-[#201A35] text-[#F5F3FF]"
                  : "border-[#E8E2F0] bg-white text-[#191329]"
              }`}
            >
              Press and hold a message for 1 second to see deletion options.
            </div>
          </div>
        )}
        {messageActionError && (
          <div
            role="alert"
            className="mx-auto mb-4 max-w-4xl rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
          >
            {messageActionError}
          </div>
        )}
        {messageActionNotice && (
          <div
            role="status"
            className="mx-auto mb-4 max-w-4xl rounded-xl border border-[#D8CDEA] bg-white px-4 py-3 text-sm text-[#6D28D9] dark:border-[#302844] dark:bg-[#151225] dark:text-[#C4B5FD]"
          >
            {messageActionNotice}
          </div>
        )}
        {forwardNotice && (
          <div
            role={forwardNotice.kind === "error" ? "alert" : "status"}
            className={`mx-auto mb-4 flex max-w-4xl items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
              forwardNotice.kind === "error"
                ? "border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
                : forwardNotice.kind === "partial"
                  ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
                  : "border-[#D8CDEA] bg-white text-[#6D28D9] dark:border-[#302844] dark:bg-[#151225] dark:text-[#C4B5FD]"
            }`}
          >
            <span>{forwardNotice.message}</span>
            <button
              type="button"
              onClick={() => setForwardNotice(null)}
              aria-label="Dismiss forwarding status"
              className="shrink-0 rounded-full p-0.5 opacity-70 transition hover:opacity-100"
            >
              <X size={15} />
            </button>
          </div>
        )}
        {messagesError && optimisticMessages.length > 0 && (
          <div
            role="alert"
            className="mx-auto mb-4 max-w-4xl rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
          >
            {messagesError}
          </div>
        )}
        <div className="mx-auto flex max-w-4xl flex-col gap-4">
          <div className="mb-3 self-center">
            <span
              className={`rounded-full px-4 py-2 text-[11px] ${
                isDark
                  ? "bg-[#151225] text-emerald-100/50"
                  : "bg-white text-slate-400 shadow-sm"
              }`}
            >
              This is the beginning of your conversation
            </span>
          </div>

          {isLoadingMessages ? (
            <div
              role="status"
              aria-label={`Loading conversation with ${chat?.title ?? "chat"}`}
              className="space-y-5 py-4"
            >
              {[0, 1, 2, 3].map((item) => (
                <div
                  key={item}
                  className={`flex ${
                    item % 2 === 0 ? "justify-start" : "justify-end"
                  }`}
                >
                  <div
                    className={`h-16 w-52 animate-pulse rounded-2xl ${
                      isDark ? "bg-[#151225]" : "bg-slate-200"
                    }`}
                  />
                </div>
              ))}
            </div>
          ) : messagesError && optimisticMessages.length === 0 ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
            >
              <p className="font-semibold">Could not load conversation</p>
              <p className="mt-1 whitespace-pre-wrap break-words">
                {messagesError}
              </p>
            </div>
          ) : optimisticMessages.length === 0 ? (
            <div className="flex flex-col items-center py-16 text-center">
              <div
                className={`flex h-14 w-14 items-center justify-center rounded-2xl ${
                  isDark
                    ? "bg-[#151225] text-emerald-300"
                    : "bg-emerald-50 text-emerald-600"
                }`}
              >
                <MessageCircle size={25} />
              </div>

              <p className="mt-4 text-sm font-semibold">
                No messages yet
              </p>

              <p className={`mt-1 text-xs ${subtleText}`}>
                {onSendMessage
                  ? "Send the first message to get the conversation started."
                  : "This member is linked. Message sending is not configured yet."}
              </p>
            </div>
          ) : (
            optimisticMessages.map((message) => {
              const isMine =
                message.sender_id === currentUser.id;

              const body =
                message.content ||
                (message.message_type === "image"
                  ? "Image attachment"
                  : message.message_type === "file"
                    ? "File attachment"
                    : "");
              const hasCopyableContent = Boolean(message.content?.trim());
              const isMessageSelectable =
                messageSelectionMode !== "permanently" || isMine;

              return (
                <div
                  key={message.id}
                  role={
                    isSelectingMessages && isMessageSelectable
                      ? "checkbox"
                      : undefined
                  }
                  aria-checked={
                    isSelectingMessages && isMessageSelectable
                      ? selectedMessageIds.includes(message.id)
                      : undefined
                  }
                  tabIndex={
                    isSelectingMessages && isMessageSelectable ? 0 : undefined
                  }
                  onClick={(event) => {
                    if (!isSelectingMessages || !isMessageSelectable) return;
                    if (
                      event.target instanceof Element &&
                      event.target.closest("button, a")
                    ) {
                      return;
                    }
                    toggleSelectedMessage(message.id);
                  }}
                  onKeyDown={(event) => {
                    if (
                      isSelectingMessages &&
                      isMessageSelectable &&
                      (event.key === " " || event.key === "Enter")
                    ) {
                      event.preventDefault();
                      toggleSelectedMessage(message.id);
                    }
                  }}
                  className={
                    isSelectingMessages
                      ? `relative flex w-full items-center gap-3 rounded-2xl px-3 py-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
                          isMessageSelectable
                            ? "bg-transparent"
                            : "cursor-not-allowed bg-transparent opacity-60"
                        }`
                      : `relative flex ${
                          isMine ? "justify-end" : "justify-start"
                        }`
                  }
                >
                  {isSelectingMessages && (
                    <span
                      aria-hidden="true"
                      className={`flex size-6 shrink-0 items-center justify-center rounded-full border transition ${
                        selectedMessageIds.includes(message.id)
                          ? "border-[#7C3AED] bg-[#7C3AED] text-white"
                          : !isMessageSelectable
                            ? "border-transparent text-transparent"
                          : isDark
                            ? "border-[#655781] text-transparent"
                            : "border-[#B8ACC9] text-transparent"
                      }`}
                    >
                      <Check size={15} strokeWidth={3} />
                    </span>
                  )}
                  <div
                    className={
                      isSelectingMessages
                        ? `flex w-full min-w-0 flex-col ${
                            isMine ? "items-end" : "items-start"
                          }`
                        : `flex max-w-[85%] flex-col sm:max-w-[75%] ${
                            isMine ? "items-end" : "items-start"
                          }`
                    }
                  >
                    <div
                      className={`group relative select-none rounded-2xl px-4 py-3 shadow-sm ${
                        isMine
                          ? `rounded-br-md ${
                              chat.kind === "group"
                                ? "bg-violet-600"
                                : "bg-emerald-600"
                            } text-white`
                          : isDark
                            ? "rounded-bl-md border border-[#302844] bg-[#151225] text-white"
                            : "rounded-bl-md border border-slate-100 bg-white text-slate-800"
                      }`}
                      onPointerDown={(event) => {
                        if (
                          isSelectingMessages ||
                          chat.kind === "announcement"
                        ) {
                          return;
                        }
                        if (event.pointerType === "mouse" && event.button !== 0) {
                          return;
                        }
                        startMessageLongPress(
                          message.id,
                          event.currentTarget,
                          isMine
                        );
                      }}
                      onPointerUp={clearMessageLongPress}
                      onPointerLeave={clearMessageLongPress}
                      onPointerCancel={clearMessageLongPress}
                      onContextMenu={(event) => {
                        event.preventDefault();
                        if (
                          isSelectingMessages ||
                          chat.kind === "announcement"
                        ) {
                          return;
                        }
                        openMessageActions(
                          message.id,
                          event.currentTarget,
                          isMine
                        );
                      }}
                    >
                      {chat.kind === "group" && (
                        <button
                          type="button"
                          aria-haspopup="dialog"
                          aria-label={`View ${
                            message.sender_name ||
                            (isMine
                              ? currentUser.name
                              : members.find(
                                  (member) =>
                                    member.user_id === message.sender_id
                                )?.full_name) ||
                            "group member"
                          }'s profile`}
                          onClick={() => setSelectedProfileId(message.sender_id)}
                          className={`mb-1.5 border-b pb-1 text-left text-[11px] font-semibold ${
                            isMine
                              ? "border-white/20 text-white/85 hover:text-white"
                              : isDark
                                ? "border-[#302844] text-violet-300 hover:text-violet-200"
                                : "border-[#E8E2F0] text-violet-700 hover:text-violet-800"
                          }`}
                        >
                          {message.sender_name ||
                            (isMine
                              ? currentUser.name
                              : members.find(
                                  (member) =>
                                    member.user_id === message.sender_id
                                )?.full_name) ||
                            "Group member"}
                        </button>
                      )}

                      {chat.kind !== "announcement" &&
                        contextMenuMessageId === message.id && (
                        <div
                          ref={messageActionMenuRef}
                          style={
                            messageMenuPosition
                              ? {
                                  position: "fixed",
                                  top: messageMenuPosition.top,
                                  left: messageMenuPosition.left,
                                  maxHeight: messageMenuPosition.maxHeight,
                                }
                              : { position: "fixed", visibility: "hidden" }
                          }
                          className={`z-[80] w-52 overflow-y-auto rounded-2xl p-2 shadow-xl ring-1 chat-pop-in ${
                            isDark
                              ? "bg-[#201A35] text-[#F5F3FF] shadow-black/40 ring-[#302844]"
                              : "bg-white text-[#191329] shadow-slate-900/15 ring-[#E8E2F0]"
                          }`}
                          onPointerDown={(event) => event.stopPropagation()}
                        >
                          <p
                            className={`px-3 py-2 text-[11px] font-semibold uppercase tracking-wide ${
                              isDark ? "text-[#AAA3BB]" : "text-[#706B80]"
                            }`}
                          >
                            Message options
                          </p>
                          {hasCopyableContent && (
                            <button
                              type="button"
                              onClick={() => {
                                if (message.content) {
                                  void copyMessageContent(message.content);
                                }
                              }}
                              className={`flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm transition ${
                                isDark
                                  ? "hover:bg-white/[0.07]"
                                  : "hover:bg-[#F1EDFA]"
                              }`}
                            >
                              <Copy size={15} />
                              Copy text
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              startMessageSelection(message.id, "forward")
                            }
                            className={`flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm transition ${
                              isDark
                                ? "hover:bg-white/[0.07]"
                                : "hover:bg-[#F1EDFA]"
                            }`}
                          >
                            <Forward size={15} />
                            Forward
                          </button>
                          <button
                            type="button"
                            disabled={deletingMessageId === message.id}
                            onClick={() =>
                              startMessageSelection(message.id, "for-me")
                            }
                            className={`flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm transition disabled:opacity-50 ${
                              isDark
                                ? "hover:bg-white/[0.07]"
                                : "hover:bg-[#F1EDFA]"
                            }`}
                          >
                            <Trash2 size={15} />
                            Delete for me
                          </button>
                          {isMine && (
                            <button
                              type="button"
                              disabled={deletingMessageId === message.id}
                              onClick={() =>
                                startMessageSelection(
                                  message.id,
                                  "permanently"
                                )
                              }
                              className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm text-red-600 transition hover:bg-red-50 disabled:opacity-50 dark:text-red-300 dark:hover:bg-red-950/40"
                            >
                              <Trash2 size={15} />
                              Delete permanently
                            </button>
                          )}
                        </div>
                      )}

                      {body && (
                        <p
                          className="whitespace-pre-wrap break-words text-sm leading-6"
                          style={{
                            textAlign: message.text_alignment ?? "left",
                            fontWeight: message.text_bold ? 700 : 400,
                            fontStyle: message.text_italic ? "italic" : "normal",
                          }}
                        >
                          {message.text_runs?.length
                            ? message.text_runs.map((run, index) => (
                                <span
                                  key={`${message.id}-run-${index}`}
                                  className={`${
                                    run.bold ? "font-bold" : ""
                                  } ${run.italic ? "italic" : ""}`}
                                >
                                  {run.text}
                                </span>
                              ))
                            : body}
                        </p>
                      )}

                      {message.attachments.map((attachment) => (
                        <a
                          key={attachment.path}
                          href={attachment.url}
                          target="_blank"
                          rel="noreferrer"
                          download={attachment.name}
                          className="mt-2 block max-w-full overflow-hidden rounded-xl"
                        >
                          {attachment.content_type.startsWith("image/") &&
                          attachment.url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={attachment.url}
                              alt={attachment.name}
                              className="max-h-72 max-w-full rounded-xl object-contain"
                            />
                          ) : (
                            <span
                              className={`block max-w-[260px] truncate rounded-lg px-3 py-2 text-xs ${
                                isMine
                                  ? "bg-white/15 text-white"
                                  : isDark
                                    ? "bg-white/5 text-white"
                                    : "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {attachment.name}
                            </span>
                          )}
                        </a>
                      ))}

                      <div
                        className={`mt-2 flex items-center justify-end gap-1.5 ${
                          isMine
                            ? "text-emerald-100/80"
                            : isDark
                              ? "text-emerald-100/40"
                              : "text-slate-400"
                        }`}
                      >
                        <span className="text-[10px]">
                          {message.id.startsWith("optimistic-")
                            ? "Sending…"
                            : formatMessageTime(message.created_at)}
                        </span>

                        {isMine &&
                          (message.delivery_status === "read" ? (
                            <CheckCheck size={14} />
                          ) : message.delivery_status ===
                            "delivered" ? (
                            <CheckCheck size={14} />
                          ) : (
                            <Check size={14} />
                          ))}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}

          <div ref={messagesEndRef} />
        </div>
      </div>

      {chat.kind !== "announcement" && (
        <div
          className={`shrink-0 px-4 md:px-8 ${
            isDark ? "bg-[#090714]" : "bg-[#F8F7FC]"
          }`}
        >
          <div className="mx-auto max-w-4xl">
            <div
              className={`typing-slot ${
                isTypingVisible ? "typing-slot-open" : "typing-slot-closed"
              }`}
              aria-hidden={!isTypingVisible}
            >
              <div className="typing-slot-inner">
                {activeTypingDisplay && (
                  <div
                    role="status"
                    aria-live="polite"
                    aria-label={`${activeTypingDisplay.label}…`}
                    className="flex justify-start pb-3 pt-1"
                  >
                    <div className="flex max-w-[85%] items-end gap-2 sm:max-w-[75%]">
                      <div className="flex shrink-0 -space-x-2 pb-0.5">
                        {activeTypingDisplay.participants
                          .slice(0, 3)
                          .map((participant) => (
                            <div
                              key={participant.userId}
                              title={participant.name}
                              className={`flex size-7 items-center justify-center overflow-hidden rounded-full border-2 text-[10px] font-bold ${
                                isDark
                                  ? "border-[#090714] bg-emerald-900 text-emerald-200"
                                  : "border-[#F8F7FC] bg-emerald-100 text-emerald-800"
                              }`}
                              style={
                                participant.avatarUrl
                                  ? {
                                      backgroundImage: `url("${participant.avatarUrl}")`,
                                      backgroundSize: "cover",
                                      backgroundPosition: "center",
                                    }
                                  : undefined
                              }
                            >
                              {!participant.avatarUrl &&
                                getInitials(participant.name)}
                            </div>
                          ))}
                      </div>

                      <div className="flex flex-col items-start gap-1">
                        <span
                          className={`px-1 text-[11px] font-medium ${
                            isDark ? "text-[#C4B5FD]" : "text-[#7C3AED]"
                          }`}
                        >
                          {activeTypingDisplay.label}…
                        </span>
                        <div
                          className={`inline-flex items-center gap-1.5 rounded-2xl rounded-bl-md border px-4 py-3 shadow-sm ${
                            isDark
                              ? "border-[#302844] bg-[#151225]"
                              : "border-slate-100 bg-white"
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`typing-dot typing-dot-1 size-2 rounded-full ${
                              isDark ? "bg-[#A78BFA]" : "bg-[#7C3AED]"
                            }`}
                          />
                          <span
                            aria-hidden="true"
                            className={`typing-dot typing-dot-2 size-2 rounded-full ${
                              isDark ? "bg-[#A78BFA]" : "bg-[#7C3AED]"
                            }`}
                          />
                          <span
                            aria-hidden="true"
                            className={`typing-dot typing-dot-3 size-2 rounded-full ${
                              isDark ? "bg-[#A78BFA]" : "bg-[#7C3AED]"
                            }`}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {onSendMessage ? (
        <>
          {sendError && (
            <div className="border-t border-red-200 bg-red-50 px-5 py-2 text-xs text-red-600">
              {sendError}
            </div>
          )}

          <div className="shrink-0">
            <ChatInput
              theme={theme}
              onTypingChange={onTypingChange}
              onSend={async (payload) => {
                if (!chat || !onSendMessage || isSending) return;
                setIsSending(true);
                setSendError(null);
                const previewUrls = payload.attachments.map((file) =>
                  URL.createObjectURL(file)
                );
                const now = new Date().toISOString();
                const optimisticMessage: ChatMessageItem = {
                  id: `optimistic-${crypto.randomUUID()}`,
                  conversation_id: chat.id,
                  sender_id: currentUser.id,
                  name: currentUser.name,
                  content: payload.content || null,
                  text_alignment: payload.text_alignment ?? "left",
                  text_bold: payload.text_bold ?? false,
                  text_italic: payload.text_italic ?? false,
                  text_runs: payload.text_runs,
                  attachments: payload.attachments.map((file, index) => ({
                    path: `optimistic/${index}/${file.name}`,
                    name: file.name,
                    content_type: file.type || "application/octet-stream",
                    size: file.size,
                    url: previewUrls[index],
                  })),
                  user_delete: false,
                  link_delete: false,
                  is_read: false,
                  created_at: now,
                  delivery_status: "sent",
                  sender_name: currentUser.name,
                };

                return new Promise<void>((resolve, reject) => {
                  startTransition(async () => {
                    addOptimisticMessage({
                      type: "add",
                      message: optimisticMessage,
                    });
                    try {
                      await onSendMessage(chat.id, payload);
                      addOptimisticMessage({
                        type: "remove",
                        messageId: optimisticMessage.id,
                      });
                      if (preferences.soundNotifications) {
                        void playSentSound().catch((error: unknown) => {
                          console.error(
                            "Could not play the sent-message sound:",
                            error
                          );
                        });
                      }
                      resolve();
                    } catch (error) {
                      setSendError(
                        error instanceof Error
                          ? error.message
                          : "Your message could not be sent. Please try again."
                      );
                      reject(error);
                    } finally {
                      previewUrls.forEach((url) => URL.revokeObjectURL(url));
                      setIsSending(false);
                    }
                  });
                });
              }}
              onSendError={(error) => {
                setSendError(
                  error instanceof Error
                    ? error.message
                    : "Your message could not be sent. Please try again."
                );
              }}
              disabled={!isConversationReady}
              isSending={isSending}
              placeholder={
                isConversationReady
                  ? "Write a message..."
                  : "Opening conversation..."
              }
            />
          </div>
        </>
      ) : (
        <div
          className={`shrink-0 px-5 py-4 text-center text-xs ${
            isDark
              ? "bg-[#151225] text-emerald-100/50"
              : "bg-white text-slate-500"
          }`}
        >
          Messaging will be available when the message service is connected.
        </div>
      )}

      {isForwardDialogOpen && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setIsForwardDialogOpen(false);
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="forward-messages-title"
            className={`chat-pop-in flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border shadow-2xl ${
              isDark
                ? "border-[#302844] bg-[#151225] text-[#F5F3FF]"
                : "border-[#E8E2F0] bg-white text-[#191329]"
            }`}
          >
            <header className="flex items-start justify-between gap-4 border-b border-[#E8E2F0]/70 p-5 dark:border-[#302844] sm:p-6">
              <div>
                <h2 id="forward-messages-title" className="text-lg font-bold">
                  Forward {selectedMessageIds.length}{" "}
                  {selectedMessageIds.length === 1 ? "message" : "messages"}
                </h2>
                <p className={`mt-1 text-sm ${subtleText}`}>
                  Choose people to receive these messages.
                </p>
              </div>
              <button
                type="button"
                autoFocus
                aria-label="Close forward messages"
                onClick={() => setIsForwardDialogOpen(false)}
                className={`flex size-9 shrink-0 items-center justify-center rounded-full transition ${
                  isDark
                    ? "text-[#AAA3BB] hover:bg-white/[0.07]"
                    : "text-[#706B80] hover:bg-[#F1EDFA]"
                }`}
              >
                <X size={18} />
              </button>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
              {members.filter((member) => member.user_id !== currentUser.id)
                .length === 0 ? (
                <p className={`py-8 text-center text-sm ${subtleText}`}>
                  You do not have any linked members to forward to.
                </p>
              ) : (
                <ul className="space-y-2">
                  {members
                    .filter((member) => member.user_id !== currentUser.id)
                    .map((member) => (
                        <li key={member.user_id}>
                          <label
                            className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-3 transition ${
                              forwardRecipientIds.includes(member.user_id)
                                ? isDark
                                  ? "border-[#7C3AED] bg-[#7C3AED]/10"
                                  : "border-[#A78BFA] bg-[#F8F5FF]"
                                : isDark
                                  ? "border-[#302844] hover:bg-white/[0.04]"
                                  : "border-[#E8E2F0] hover:bg-[#F8F7FC]"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={forwardRecipientIds.includes(
                                member.user_id
                              )}
                              onChange={(event) =>
                                setForwardRecipientIds((current) =>
                                  event.target.checked
                                    ? [...new Set([...current, member.user_id])]
                                    : current.filter(
                                        (id) => id !== member.user_id
                                      )
                                )
                              }
                              className="size-4 shrink-0 accent-[#7C3AED]"
                              aria-label={`Select ${
                                member.full_name || member.email || "member"
                              }`}
                            />
                            <Avatar
                              name={member.full_name || member.email || "Member"}
                              url={member.profile_image ?? null}
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-semibold">
                                {member.full_name || member.email || "Member"}
                              </span>
                              {member.email && (
                                <span className={`mt-0.5 block truncate text-xs ${subtleText}`}>
                                  {member.email}
                                </span>
                              )}
                            </span>
                          </label>
                        </li>
                    ))}
                </ul>
              )}
            </div>

            <footer className={`flex items-center justify-between gap-3 border-t p-4 sm:p-5 ${
              isDark ? "border-[#302844]" : "border-[#E8E2F0]"
            }`}>
              <button
                type="button"
                onClick={() => setIsForwardDialogOpen(false)}
                className={`rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
                  isDark
                    ? "text-[#AAA3BB] hover:bg-white/[0.06]"
                    : "text-[#706B80] hover:bg-[#F1EDFA]"
                }`}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  forwardRecipientIds.length === 0 || !onForwardMessages
                }
                onClick={startForwarding}
                className="rounded-xl bg-[#7C3AED] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#6D28D9] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Forward
              </button>
            </footer>
          </section>
        </div>
      )}

      {pendingPermanentDeleteIds.length > 0 && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4"
          onClick={(event) => {
            if (
              event.target === event.currentTarget &&
              !isDeletingMessages
            ) {
              setPendingPermanentDeleteIds([]);
            }
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-message-title"
            aria-describedby="delete-message-description"
            className={`w-full max-w-sm rounded-2xl border p-5 shadow-2xl ${
              isDark
                ? "border-[#302844] bg-[#151225] text-[#F5F3FF]"
                : "border-[#E8E2F0] bg-white text-[#191329]"
            }`}
          >
            <h2 id="delete-message-title" className="text-base font-bold">
              Delete {pendingPermanentDeleteIds.length}{" "}
              {pendingPermanentDeleteIds.length === 1 ? "message" : "messages"}?
            </h2>
            <p
              id="delete-message-description"
              className={`mt-2 text-sm leading-6 ${subtleText}`}
            >
              This permanently removes the message for everyone in this conversation.
            </p>
            {messageActionError && (
              <p
                role="alert"
                className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-200"
              >
                {messageActionError}
              </p>
            )}
            <div className="mt-5 flex justify-end gap-3">
              <button
                ref={cancelDeleteButtonRef}
                type="button"
                disabled={isDeletingMessages}
                onClick={() => {
                  setPendingPermanentDeleteIds([]);
                  setMessageActionError(null);
                }}
                className={`rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:opacity-50 ${
                  isDark
                    ? "text-[#AAA3BB] hover:bg-white/[0.06]"
                    : "text-[#706B80] hover:bg-[#F1EDFA]"
                }`}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  isDeletingMessages ||
                  !onDeleteMessage
                }
                onClick={confirmPermanentDelete}
                className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isDeletingMessages
                  ? "Deleting..."
                  : `Delete ${pendingPermanentDeleteIds.length} for everyone`}
              </button>
            </div>
          </div>
        </div>
      )}

      {isGroupInfoOpen && chat?.kind === "group" && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setIsGroupInfoOpen(false);
              setShowAddGroupMembers(false);
              setSelectedNewGroupMembers([]);
              setGroupActionError(null);
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="group-info-title"
            className={`chat-pop-in w-full max-w-lg overflow-hidden rounded-3xl border shadow-2xl ${
              isDark
                ? "border-[#302844] bg-[#151225] text-[#F5F3FF]"
                : "border-[#E8E2F0] bg-white text-[#191329]"
            }`}
          >
            <header className="flex items-start justify-between gap-4 border-b border-[#E8E2F0]/70 p-5 dark:border-[#302844] sm:p-6">
              <div>
                <h2 id="group-info-title" className="text-lg font-bold">
                  {showAddGroupMembers ? "Add members" : "Group details"}
                </h2>
                <p className={`mt-1 text-sm ${subtleText}`}>
                  {showAddGroupMembers
                    ? "Choose people from your contacts to add."
                    : `${groupMemberEntries.length} ${
                        groupMemberEntries.length === 1 ? "member" : "members"
                      }`}
                </p>
              </div>
              <button
                type="button"
                autoFocus
                aria-label="Close group details"
                onClick={() => {
                  setIsGroupInfoOpen(false);
                  setShowAddGroupMembers(false);
                  setSelectedNewGroupMembers([]);
                  setGroupActionError(null);
                }}
                className={`flex size-9 shrink-0 items-center justify-center rounded-full transition ${
                  isDark
                    ? "text-[#AAA3BB] hover:bg-white/[0.07]"
                    : "text-[#706B80] hover:bg-[#F1EDFA]"
                }`}
              >
                <X size={18} />
              </button>
            </header>

            {!showAddGroupMembers ? (
              <>
                <div className="flex items-center gap-4 p-5 sm:p-6">
                  {viewedGroupAvatar ? (
                    <button
                      type="button"
                      aria-label={`View larger photo of ${chat.title}`}
                      onClick={() =>
                        setExpandedPhoto({
                          url: viewedGroupAvatar,
                          name: chat.title,
                        })
                      }
                      className="shrink-0 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
                    >
                      <Avatar
                        name={chat.title}
                        url={viewedGroupAvatar}
                        size="large"
                      />
                    </button>
                  ) : (
                    <Avatar name={chat.title} size="large" />
                  )}
                  <div className="min-w-0">
                    <h3 className="truncate text-base font-bold">{chat.title}</h3>
                    <p className={`mt-1 text-sm ${subtleText}`}>
                      {chat.subtitle?.trim() || "No group description"}
                    </p>
                  </div>
                </div>
                <div className="max-h-[42vh] overflow-y-auto px-5 pb-5 sm:px-6">
                  <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-[#706B80] dark:text-[#AAA3BB]">
                    Members
                  </h3>
                  {groupMemberIds === undefined && !groupMembersError ? (
                    <p className={`py-5 text-center text-sm ${subtleText}`}>
                      Loading group members…
                    </p>
                  ) : groupMembersError ? (
                    <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
                      Could not load group members. Please try again.
                    </p>
                  ) : groupMemberEntries.length === 0 ? (
                    <p className={`py-5 text-center text-sm ${subtleText}`}>
                      No members are listed in this group.
                    </p>
                  ) : (
                    <ul className="space-y-1">
                      {groupMemberEntries.map((member) => (
                        <li
                          key={member.userId}
                          className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 ${
                            isDark ? "hover:bg-white/[0.04]" : "hover:bg-[#F8F7FC]"
                          }`}
                        >
                          <Avatar
                            name={member.name}
                            url={member.avatarUrl}
                            size="normal"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold">
                              {member.name}
                              {member.userId === currentUser.id ? " (you)" : ""}
                            </p>
                            {member.email && (
                              <p className={`truncate text-xs ${subtleText}`}>
                                {member.email}
                              </p>
                            )}
                          </div>
                          {member.isCreator && (
                            <span className="rounded-full bg-[#F1EDFA] px-2.5 py-1 text-[11px] font-semibold text-[#6D28D9] dark:bg-[#302844] dark:text-[#C4B5FD]">
                              Admin
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                  {groupActionError && (
                    <p
                      className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
                      role="alert"
                    >
                      {groupActionError}
                    </p>
                  )}
                </div>
                {chat.createdBy === currentUser.id && onAddGroupMembers && (
                  <footer className="border-t border-[#E8E2F0]/70 p-5 dark:border-[#302844] sm:px-6">
                    <button
                      type="button"
                      disabled={groupMemberIds === undefined || Boolean(groupMembersError)}
                      onClick={() => {
                        setShowAddGroupMembers(true);
                        setSelectedNewGroupMembers([]);
                        setGroupActionError(null);
                      }}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#7C3AED] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#6D28D9] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <UserPlus size={17} />
                      Add members
                    </button>
                  </footer>
                )}
              </>
            ) : (
              <>
                <div className="max-h-[48vh] overflow-y-auto p-5 sm:p-6">
                  {addableGroupMembers.length === 0 ? (
                    <p className={`py-6 text-center text-sm ${subtleText}`}>
                      Everyone in your contacts is already in this group.
                    </p>
                  ) : (
                    <ul className="space-y-1">
                      {addableGroupMembers.map((member) => {
                        const checked = selectedNewGroupMembers.includes(
                          member.user_id
                        );
                        const name =
                          member.full_name?.trim() || member.email || "Member";
                        return (
                          <li key={member.user_id}>
                            <label
                              className={`flex cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 transition ${
                                isDark
                                  ? "hover:bg-white/[0.04]"
                                  : "hover:bg-[#F8F7FC]"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setSelectedNewGroupMembers((current) =>
                                    checked
                                      ? current.filter(
                                          (id) => id !== member.user_id
                                        )
                                      : [...current, member.user_id]
                                  )
                                }
                                className="size-4 accent-[#7C3AED]"
                              />
                              <Avatar
                                name={name}
                                url={member.profile_image}
                                size="normal"
                              />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-semibold">
                                  {name}
                                </span>
                                {member.email && (
                                  <span className={`block truncate text-xs ${subtleText}`}>
                                    {member.email}
                                  </span>
                                )}
                              </span>
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {groupActionError && (
                    <p
                      className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
                      role="alert"
                    >
                      {groupActionError}
                    </p>
                  )}
                </div>
                <footer className="flex justify-end gap-3 border-t border-[#E8E2F0]/70 p-5 dark:border-[#302844] sm:px-6">
                  <button
                    type="button"
                    disabled={isAddingGroupMembers}
                    onClick={() => {
                      setShowAddGroupMembers(false);
                      setSelectedNewGroupMembers([]);
                      setGroupActionError(null);
                    }}
                    className={`rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:opacity-50 ${
                      isDark
                        ? "text-[#AAA3BB] hover:bg-white/[0.06]"
                        : "text-[#706B80] hover:bg-[#F1EDFA]"
                    }`}
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={
                      selectedNewGroupMembers.length === 0 ||
                      isAddingGroupMembers
                    }
                    onClick={() => void addSelectedGroupMembers()}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#7C3AED] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#6D28D9] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <UserPlus size={16} />
                    {isAddingGroupMembers
                      ? "Adding…"
                      : `Add ${selectedNewGroupMembers.length || ""} ${
                          selectedNewGroupMembers.length === 1
                            ? "member"
                            : "members"
                        }`}
                  </button>
                </footer>
              </>
            )}
          </section>
        </div>
      )}

      {selectedProfileId && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/55 p-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setSelectedProfileId(null);
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="member-profile-title"
            className={`w-full max-w-sm rounded-3xl border p-6 shadow-2xl ${
              isDark
                ? "border-[#302844] bg-[#151225] text-[#F5F3FF]"
                : "border-[#E8E2F0] bg-white text-[#191329]"
            }`}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="member-profile-title" className="text-base font-bold">
                  Profile
                </h2>
                <p className={`mt-1 text-xs ${subtleText}`}>
                  Contact details
                </p>
              </div>
              <button
                type="button"
                autoFocus
                aria-label="Close profile"
                onClick={() => setSelectedProfileId(null)}
                className={`flex size-9 items-center justify-center rounded-full transition ${
                  isDark
                    ? "text-[#AAA3BB] hover:bg-white/[0.07]"
                    : "text-[#706B80] hover:bg-[#F1EDFA]"
                }`}
              >
                <X size={18} />
              </button>
            </div>

            <div className="mt-6 flex flex-col items-center text-center">
              {viewedProfileAvatar ? (
                <button
                  type="button"
                  aria-label={`View larger photo of ${viewedProfileName}`}
                  onClick={() =>
                    setExpandedPhoto({
                      url: viewedProfileAvatar,
                      name: viewedProfileName,
                    })
                  }
                  className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
                >
                  <Avatar
                    name={viewedProfileName}
                    url={viewedProfileAvatar}
                    size="large"
                  />
                </button>
              ) : (
                <Avatar name={viewedProfileName} size="large" />
              )}
              <h3 className="mt-3 max-w-full truncate text-lg font-bold">
                {viewedProfileName}
              </h3>
            </div>

            <div
              className={`mt-5 space-y-3 rounded-2xl p-4 text-sm ${
                isDark ? "bg-[#090714]" : "bg-[#F8F7FC]"
              }`}
            >
              {viewedProfileEmail && (
                <div>
                  <p className={`text-xs ${subtleText}`}>Email</p>
                  <p className="mt-1 break-all">{viewedProfileEmail}</p>
                </div>
              )}
              {viewedProfilePhone && (
                <div>
                  <p className={`text-xs ${subtleText}`}>Phone</p>
                  <p className="mt-1">{viewedProfilePhone}</p>
                </div>
              )}
              {!viewedProfileEmail && !viewedProfilePhone && (
                <p className={subtleText}>No additional profile details are available.</p>
              )}
            </div>
          </section>
        </div>
      )}
      {expandedPhoto && (
        <PhotoPreview
          photo={expandedPhoto}
          isDark={isDark}
          onClose={() => setExpandedPhoto(null)}
        />
      )}
    </section>
  );
}