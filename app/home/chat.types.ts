import type {
  ConversationGroup,
  Member,
  Message,
} from "@/types";

export type ChatTheme = "light" | "dark";

export type ChatView = "conversation" | "settings" | "update" | "create-group";

export interface ChatUser {
  id: string;
  name: string;
  email: string | null;
  avatarPath: string | null;
  avatarUrl: string | null;
}

export interface ChatListItem {
  id: string;
  title: string;
  subtitle?: string | null;
  avatarUrl?: string | null;
  kind: "member" | "group" | "support" | "announcement";
  preview?: string | null;
  unreadCount?: number;
  lastMessageAt?: string | null;
  isOnline?: boolean;
  lastSeenAt?: string | null;
  createdBy?: string;
  membersCount?: number;
  onlineMembersCount?: number;
  phoneNumber?: string | null;
}

export interface ChatMessageItem extends Message {
  delivery_status?: "read" | "delivered" | "sent";
  sender_name?: string | null;
  message_type?: string;
}

export interface ChatPreferences {
  desktopNotifications: boolean;
  soundNotifications: boolean;
  readReceipts: boolean;
  showOnlineStatus: boolean;
}

export interface HomePageProps {
  authenticatedUserId: string;
  currentUser: ChatUser;
  members: Member[];
  groups: ConversationGroup[];
  membersError: string | null;
  initialTheme: ChatTheme;
  initialView?: ChatView;
}
