
/**
 * SUPABASE DATABASE TYPES
 *
 * These types represent the actual Supabase database.
 *
 * Rules:
 * - UUID = string
 * - TIMESTAMPTZ = string
 * - JSONB = Json
 * - Nullable database columns use | null
 * - Generated columns cannot be inserted or updated.
 * - Keep these types synchronized with Supabase.
 */

// JSONB data
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

// Reusable table structure
type Table<Row, Insert, Update> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
};

export interface Member {
  id: string;
  user_id: string;
  email: string | null;
  full_name: string | null;
  profile_image?: string | null;
  phone_number?: string | null;
  block?: boolean;
  deleted?: boolean;
  created_at?: string;
  updated_at?: string;
  [key: string]: unknown;
}

export interface ConversationGroup {
  id: string;
  name: string;
  description?: string | null;
  group_logo?: string | null;
  created_by: string;
  created_at?: string;
  block?: boolean;
  deleted?: boolean;
}

export interface GetMembersResult {
  members: Member[];
  groups: ConversationGroup[];
}

export type GetMembersResponse = GetMembersResult;

export interface ForwardMessagesParams {
  p_user_id: string;
  p_message_ids: string[];
  p_recipient_ids: string[];
}

export interface ForwardMessagesResult {
  success: boolean;
  recipients_processed: number;
  messages_forwarded: number;
}

export interface ConversationGroupRecord {
  id: string;
  name: string;
  description: string | null;
  group_logo: string | null;
  created_by: string;
  created_at: string;
}

export interface CreateGroupParams {
  name: string;
  user_ids: string[];
  description?: string | null;
  group_logo?: string | null;
  addMemeber?: boolean;
}

interface ProfileRow extends Member {
  block: boolean;
  deleted: boolean;
  email: string;
  full_name: string;
  phone_number: string | null;
  profile_image: string | null;
  created_at: string;
  updated_at: string;
}

export type MemberProfile = Pick<
  ProfileRow,
  "user_id" | "email" | "full_name"
>;

// ======================================================
// DATABASE TABLES
// ======================================================

export type Database = {
  public: {
    Tables: {

      // User profiles
      profiles: Table<
        ProfileRow,
        {
          id?: string;
          user_id: string;
          email: string;
          phone_number?: string | null;
          profile_image?: string | null;
          full_name: string;
          block?: boolean;
          deleted?: boolean;
          created_at?: string;
          updated_at?: string;
        },
        {
          id?: string;
          user_id?: string;
          email?: string;
          phone_number?: string | null;
          profile_image?: string | null;
          full_name?: string;
          block?: boolean;
          deleted?: boolean;
          created_at?: string;
          updated_at?: string;
        }
      >;

      // Conversations and their message content
      conversations: Table<
        {
          id: string;
          created_at: string;
          updated_at: string;
          conversation_id: string | null;
          sender_id: string | null;
          name: string | null;
          content: string | null;
          attachments: Json;
          user_delete: boolean;
          link_delete: boolean;
          is_read: boolean;
        },
        {
          id?: string;
          created_at?: string;
          updated_at?: string;
          conversation_id?: string | null;
          sender_id?: string | null;
          name?: string | null;
          content?: string | null;
          attachments?: Json;
          user_delete?: boolean;
          link_delete?: boolean;
          is_read?: boolean;
        },
        {
          id?: string;
          created_at?: string;
          updated_at?: string;
          conversation_id?: string | null;
          sender_id?: string | null;
          name?: string | null;
          content?: string | null;
          attachments?: Json;
          user_delete?: boolean;
          link_delete?: boolean;
          is_read?: boolean;
        }
      >;

      // Per-user read state for group messages
      conversation_message_reads: Table<
        ConversationMessageRead,
        {
          id?: string;
          message_id: string;
          user_id: string;
          is_read?: boolean;
          read_at?: string | null;
          created_at?: string;
        },
        {
          id?: string;
          message_id?: string;
          user_id?: string;
          is_read?: boolean;
          read_at?: string | null;
          created_at?: string;
        }
      >;

      // Users participating in conversations
      conversation_members: Table<
        {
          id: string;
          conversation_id: string;
          user_id: string;
          created_at: string;
        },
        {
          id?: string;
          conversation_id: string;
          user_id: string;
          created_at?: string;
        },
        {
          id?: string;
          conversation_id?: string;
          user_id?: string;
          created_at?: string;
        }
      >;

      // Group conversation details
      conversation_groups: Table<
        ConversationGroupRecord,
        {
          id: string;
          name: string;
          description?: string | null;
          group_logo?: string | null;
          created_by: string;
          created_at?: string;
        },
        {
          id?: string;
          name?: string;
          description?: string | null;
          group_logo?: string | null;
          created_by?: string;
          created_at?: string;
        }
      >;

      user_groups: Table<
        {
          id: string;
          user_id: string;
          group_id: string;
          created_at: string;
          block: boolean;
          deleted: boolean;
        },
        {
          id?: string;
          user_id: string;
          group_id: string;
          created_at?: string;
          block?: boolean;
          deleted?: boolean;
        },
        {
          id?: string;
          user_id?: string;
          group_id?: string;
          created_at?: string;
          block?: boolean;
          deleted?: boolean;
        }
      >;

      // User connections or links
      links: Table<
        {
          id: string;
          user_id: string;
          link_user_id: string;
          block: boolean;
          deleted: boolean;
          created_at: string;
        },
        {
          id?: string;
          user_id: string;
          link_user_id: string;
          block?: boolean;
          deleted?: boolean;
          created_at?: string;
        },
        {
          id?: string;
          user_id?: string;
          link_user_id?: string;
          block?: boolean;
          deleted?: boolean;
          created_at?: string;
        }
      >;

      // User online presence
      user_presence: Table<
        {
          user_id: string;
          last_seen: string;
          updated_at: string;
        },
        {
          user_id: string;
          last_seen?: string;
          updated_at?: string;
        },
        {
          user_id?: string;
          last_seen?: string;
          updated_at?: string;
        }
      >;

      // Messages sent by the admin
      admin_message: Table<
        {
          id: string;
          content: string | null;
          attachments: Json;
          created_at: string;
        },
        {
          id?: string;
          content?: string | null;
          attachments?: Json;
          created_at?: string;
        },
        {
          id?: string;
          content?: string | null;
          attachments?: Json;
          created_at?: string;
        }
      >;

      // Admin messages assigned to individual users
      admin_message_users: Table<
        {
          id: string;
          admin_message_id: string;
          content: string | null;
          attachments: Json;
          user_id: string;
          is_read: boolean;
          created_at: string;
        },
        {
          id?: string;
          admin_message_id: string;
          content?: string | null;
          attachments?: Json;
          user_id: string;
          is_read?: boolean;
          created_at?: string;
        },
        {
          id?: string;
          admin_message_id?: string;
          content?: string | null;
          attachments?: Json;
          user_id?: string;
          is_read?: boolean;
          created_at?: string;
        }
      >;
    };

    Views: Record<string, never>;
    Functions: {
      getMembers: {
        Args: {
          p_user_id: string;
        };
        Returns: GetMembersResponse;
      };
      getConversation: {
        Args: {
          p_user_id: string;
          p_other_user_id: string;
        };
        Returns: GetConversationResponse;
      };
      getUserGroups: {
        Args: Record<string, never>;
        Returns: ConversationGroupRecord[];
      };
      add_group_members: {
        Args: {
          p_group_id: string;
          p_user_ids: string[];
        };
        Returns: undefined;
      };
      forward_messages: {
        Args: {
          p_user_id: string;
          p_message_ids: string[];
          p_recipient_ids: string[];
        };
        Returns: Json;
      };
      blockMemebers: {
        Args: {
          p_user_id: string;
          p_member_ids: string[];
        };
        Returns: undefined;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

// ======================================================
// REUSABLE TYPES
// ======================================================
//
// Get a table's Row, Insert, or Update type.
export type Tables<
  Name extends keyof Database["public"]["Tables"]
> = Database["public"]["Tables"][Name]["Row"];

export type TablesInsert<
  Name extends keyof Database["public"]["Tables"]
> = Database["public"]["Tables"][Name]["Insert"];

export type TablesUpdate<
  Name extends keyof Database["public"]["Tables"]
> = Database["public"]["Tables"][Name]["Update"];

// ======================================================
// EASY TABLE TYPE NAMES
// ======================================================

export type Profile = Tables<"profiles">;
export type Conversation = Tables<"conversations">;
export type ConversationMember = Tables<"conversation_members">;
export type ConversationGroupRow = Tables<"conversation_groups">;
export type UserGroup = Tables<"user_groups">;
export type UserLink = Tables<"links">;
export type UserPresence = Tables<"user_presence">;
export type AdminMessage = Tables<"admin_message">;
export type AdminMessageUser = Tables<"admin_message_users">;

// ======================================================
// INSERT TYPES
// ======================================================

export type ProfileInsert = TablesInsert<"profiles">;
export type ConversationInsert = TablesInsert<"conversations">;
export type ConversationMemberInsert = TablesInsert<"conversation_members">;
export type ConversationGroupInsert = TablesInsert<"conversation_groups">;
export type UserGroupInsert = TablesInsert<"user_groups">;
export type UserLinkInsert = TablesInsert<"links">;
export type UserPresenceInsert = TablesInsert<"user_presence">;
export type AdminMessageInsert = TablesInsert<"admin_message">;
export type AdminMessageUserInsert = TablesInsert<"admin_message_users">;

// ======================================================
// UPDATE TYPES
// ======================================================

export type ProfileUpdate = TablesUpdate<"profiles">;
export type ConversationUpdate = TablesUpdate<"conversations">;
export type ConversationMemberUpdate = TablesUpdate<"conversation_members">;
export type ConversationGroupUpdate = TablesUpdate<"conversation_groups">;
export type UserGroupUpdate = TablesUpdate<"user_groups">;
export type UserLinkUpdate = TablesUpdate<"links">;
export type UserPresenceUpdate = TablesUpdate<"user_presence">;
export type AdminMessageUpdate = TablesUpdate<"admin_message">;
export type AdminMessageUserUpdate = TablesUpdate<"admin_message_users">;
 
export interface ConversationMember {
  id: string;
  conversation_id: string;
  user_id: string;
  created_at: string;
}



export interface MessageAttachment {
  path: string;
  name: string;
  content_type: string;
  size: number;
  url?: string;
}

export interface AdminMessageRead {
  id: string;
  admin_message_id: string;
  content: string | null;
  text_alignment?: "left" | "center" | "right" | "justify";
  text_bold?: boolean;
  text_italic?: boolean;
  text_runs?: { text: string; bold: boolean; italic: boolean }[];
  attachments: MessageAttachment[];
  user_id: string;
  is_read: boolean;
  created_at: string;
}

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  name?: string | null;
  content: string | null;
  text_alignment?: "left" | "center" | "right" | "justify";
  text_bold?: boolean;
  text_italic?: boolean;
  text_runs?: { text: string; bold: boolean; italic: boolean }[];
  attachments: MessageAttachment[];
  user_delete: boolean;
  link_delete: boolean;
  is_read: boolean;
  created_at: string;
  updated_at?: string;
}

export interface SendGroupMessageParams {
  conversation_id: string;
  sender_id?: never;
  member_ids: string[];
  content: string | null;
  text_alignment?: "left" | "center" | "right" | "justify";
  text_bold?: boolean;
  text_italic?: boolean;
  text_runs?: { text: string; bold: boolean; italic: boolean }[];
  name?: string | null;
  attachments?: Json;
  user_delete?: boolean;
  link_delete?: boolean;
}

export interface GroupMessage extends Message {
  [field: string]: unknown;
}

export interface GetConversationResponse {
  conversation_id: string;
  messages: Message[];
}


export interface ConversationMessageRead {
  id: string;
  message_id: string;
  user_id: string;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}