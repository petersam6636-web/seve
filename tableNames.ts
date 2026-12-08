
/**
 * SUPABASE TABLE NAMES
 *
 * Central reference for all database tables.
 * Import these constants instead of manually typing table names.
 */

export const TABLES = {
  PROFILES: "profiles",
  CONVERSATIONS: "conversations",
  CONVERSATION_MESSAGE_READS: "conversation_message_reads",
  CONVERSATION_MEMBERS: "conversation_members",
  CONVERSATION_GROUPS: "conversation_groups",
  USER_GROUPS: "user_groups",
  LINKS: "links",
  USER_PRESENCE: "user_presence",
  ADMIN_MESSAGE: "admin_message",
  ADMIN_MESSAGE_USERS: "admin_message_users",
} as const;

/**
 * Type-safe table name.
 */
export type TableName = keyof typeof TABLES;

/**
 * Actual Supabase table string values.
 */
export type TableValue = (typeof TABLES)[TableName];
