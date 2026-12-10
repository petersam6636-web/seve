import { supabase } from "@/lib/supabase";
import type { AddGroupMembersParams } from "@/types/member";
import type {
  GetMembersResult,
  GetConversationResponse,
  Json,
  MessageAttachment,
  Message,
  GroupMessage,
  SendGroupMessageParams,
  ConversationGroupRow as ConversationGroupRecord,
  ForwardMessagesParams,
  ForwardMessagesResult,
} from "@/types";
import type { ChatInputPayload } from "@/components/ChatInput";
import { parseGetMembersResult } from "@/lib/parseGetMembersResult";
import {
  decodeMessageContent,
  encodeMessageContent,
  type MessageTextFormatting,
  type MessageTextRun,
} from "@/lib/message-format";
import { TABLES } from "@/tableNames";

const ATTACHMENTS_BUCKET = "attachments";
const SIGNED_URL_TTL_SECONDS = 60 * 60;
const MAX_GROUP_LOGO_SIZE = 5 * 1024 * 1024;
const GROUP_LOGO_CONTENT_TYPES: Record<string, string> = {
  avif: "image/avif",
  gif: "image/gif",
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

interface SignedMessageAttachment extends MessageAttachment {
  url?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function formatSupabaseError(error: unknown): string {
  if (!isRecord(error)) {
    return error instanceof Error ? error.message : String(error);
  }

  const message =
    typeof error.message === "string" ? error.message : "Unknown Supabase error";
  const code = typeof error.code === "string" ? ` (${error.code})` : "";
  const details =
    typeof error.details === "string" ? ` Details: ${error.details}` : "";
  const hint = typeof error.hint === "string" ? ` Hint: ${error.hint}` : "";

  return `${message}${code}${details}${hint}`;
}

function parseMessage(value: unknown): Message {
  if (!isRecord(value)) {
    throw new Error("The conversation RPC returned invalid message data.");
  }

  const id = value.id;
  const conversationId = value.conversation_id;
  const senderId = value.sender_id;
  const name = value.name;
  const contentValue = value.content;
  const attachments = value.attachments;
  const userDelete = value.user_delete;
  const linkDelete = value.link_delete;
  const isRead = value.is_read;
  const createdAt = value.created_at;
  const updatedAt = value.updated_at;
  let content: string | null;
  let formatting: MessageTextFormatting & { runs?: MessageTextRun[] } = {
    alignment: "left",
    bold: false,
    italic: false,
  };

  if (typeof contentValue === "string") {
    const decoded = decodeMessageContent(contentValue);
    content = decoded.content;
    formatting = decoded;
  } else if (contentValue === null) {
    content = null;
  } else {
    throw new Error("The conversation RPC returned invalid message data.");
  }

  if (
    typeof id !== "string" ||
    typeof conversationId !== "string" ||
    typeof senderId !== "string" ||
    (name !== undefined && name !== null && typeof name !== "string") ||
    !Array.isArray(attachments) ||
    (userDelete !== undefined && typeof userDelete !== "boolean") ||
    (linkDelete !== undefined && typeof linkDelete !== "boolean") ||
    typeof isRead !== "boolean" ||
    typeof createdAt !== "string"
  ) {
    throw new Error("The conversation RPC returned invalid message data.");
  }

  return {
    id,
    conversation_id: conversationId,
    sender_id: senderId,
    name: typeof name === "string" ? name : null,
    content,
    text_alignment: formatting.alignment,
    text_bold: formatting.bold,
    text_italic: formatting.italic,
    text_runs: formatting.runs,
    attachments: attachments.map(parseAttachment),
    user_delete: userDelete === true,
    link_delete: linkDelete === true,
    is_read: isRead,
    created_at: createdAt,
    ...(typeof updatedAt === "string" ? { updated_at: updatedAt } : {}),
  };
}

function parseGroupMessage(value: unknown): GroupMessage {
  if (!isRecord(value)) {
    throw new Error("The group message RPC returned invalid message data.");
  }

  return {
    ...value,
    ...parseMessage(value),
  };
}

function parseConversation(value: unknown): GetConversationResponse {
  if (
    !isRecord(value) ||
    typeof value.conversation_id !== "string" ||
    !Array.isArray(value.messages)
  ) {
    throw new Error("The conversation RPC returned an invalid response.");
  }

  return {
    conversation_id: value.conversation_id,
    messages: value.messages.map(parseMessage),
  };
}

function parseAttachment(value: unknown): SignedMessageAttachment {
  if (
    !isRecord(value) ||
    typeof value.path !== "string" ||
    typeof value.name !== "string" ||
    typeof value.content_type !== "string" ||
    typeof value.size !== "number"
  ) {
    throw new Error("A message contains invalid attachment data.");
  }

  return {
    path: value.path,
    name: value.name,
    content_type: value.content_type,
    size: value.size,
    ...(typeof value.url === "string" ? { url: value.url } : {}),
  };
}

async function signAttachments(
  attachments: unknown[]
): Promise<SignedMessageAttachment[]> {
  const parsedAttachments = attachments.map(parseAttachment);
  const paths = [...new Set(parsedAttachments.map(({ path }) => path))];
  if (paths.length === 0) return [];

  const signedUrls = new Map<string, string>();
  for (let start = 0; start < paths.length; start += 100) {
    const batch = paths.slice(start, start + 100);
    const { data, error } = await supabase.storage
      .from(ATTACHMENTS_BUCKET)
      .createSignedUrls(batch, SIGNED_URL_TTL_SECONDS);

    if (error) {
      console.error("Could not create attachment URLs:", error);
      throw new Error("Could not load message attachments.");
    }

    for (const result of data ?? []) {
      if (typeof result.path === "string" && result.signedUrl) {
        signedUrls.set(result.path, result.signedUrl);
      }
    }
  }

  return parsedAttachments.map((attachment) => {
    const url = signedUrls.get(attachment.path);
    if (!url) {
      console.error("Could not create a signed URL for a message attachment.");
      throw new Error(`Could not load attachment "${attachment.name}".`);
    }
    return { ...attachment, url };
  });
}

async function signMessageAttachments(messages: Message[]): Promise<Message[]> {
  const attachments = messages.flatMap((message) => message.attachments);
  const signedAttachments = await signAttachments(attachments);
  let attachmentIndex = 0;

  return messages.map((message) => {
    const nextIndex = attachmentIndex + message.attachments.length;
    const messageAttachments = signedAttachments.slice(
      attachmentIndex,
      nextIndex
    );
    attachmentIndex = nextIndex;
    return { ...message, attachments: messageAttachments };
  });
}

async function hydrateMessageDeletionFlags(
  messages: Message[]
): Promise<Message[]> {
  if (messages.length === 0) return messages;

  const { data, error } = await supabase
    .from(TABLES.CONVERSATIONS)
    .select("id, user_delete, link_delete")
    .in(
      "id",
      messages.map((message) => message.id)
    );

  if (error) {
    console.error("Could not load message deletion state:", error);
    throw new Error(formatSupabaseError(error));
  }

  const flagsById = new Map<
    string,
    { user_delete: boolean; link_delete: boolean }
  >();

  for (const row of data ?? []) {
    flagsById.set(row.id, {
      user_delete: row.user_delete,
      link_delete: row.link_delete,
    });
  }

  return messages.map((message) => {
    const flags = flagsById.get(message.id);
    if (!flags) return message;

    return {
      ...message,
      user_delete: flags.user_delete,
      link_delete: flags.link_delete,
    };
  });
}

export async function getConversation(
  userId: string,
  otherUserId: string
): Promise<GetConversationResponse> {
  if (!userId || !otherUserId) {
    throw new Error("Both user IDs are required.");
  }

  if (userId === otherUserId) {
    throw new Error("You cannot chat with yourself.");
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) throw new Error(authError.message);
  if (!user || user.id !== userId) {
    throw new Error("Your session is no longer valid. Please sign in again.");
  }

  const { data, error } = await supabase.rpc("getConversation", {
    p_user_id: userId,
    p_other_user_id: otherUserId,
  });

  if (error) {
    console.error("Get conversation error:", error);
    throw new Error(formatSupabaseError(error));
  }

  if (!data) {
    throw new Error("No conversation data returned.");
  }

  const response = parseConversation(data);
  const messagesWithDeletionState = await hydrateMessageDeletionFlags(
    response.messages
  );
  const messages = await signMessageAttachments(messagesWithDeletionState);

  return { ...response, messages };
}

export type GroupConversation = ConversationGroupRecord & {
  members_count?: number;
};

export interface RecentConversationSummary {
  lastMessageAt: string;
  preview: string;
}

export async function getRecentConversationSummaries(
  userId: string
): Promise<Record<string, RecentConversationSummary>> {
  const { data: userMemberships, error: userMembershipsError } = await supabase
    .from(TABLES.CONVERSATION_MEMBERS)
    .select("conversation_id")
    .eq("user_id", userId);

  if (userMembershipsError) {
    console.error("Could not load conversation memberships:", userMembershipsError);
    throw new Error(formatSupabaseError(userMembershipsError));
  }

  const conversationIdSet = new Set<string>();
  for (const membership of userMemberships ?? []) {
    const conversationId = isRecord(membership)
      ? membership.conversation_id
      : null;
    if (typeof conversationId === "string") {
      conversationIdSet.add(conversationId);
    }
  }

  const conversationIds = Array.from(conversationIdSet);
  if (conversationIds.length === 0) return {};

  const { data: participants, error: participantsError } = await supabase
    .from(TABLES.CONVERSATION_MEMBERS)
    .select("conversation_id, user_id")
    .in("conversation_id", conversationIds);

  if (participantsError) {
    console.error("Could not map conversations to chat members:", participantsError);
    throw new Error(formatSupabaseError(participantsError));
  }

  const { data: groups, error: groupsError } = await supabase
    .from(TABLES.CONVERSATION_GROUPS)
    .select("id")
    .in("id", conversationIds);

  if (groupsError) {
    console.error("Could not identify group conversations:", groupsError);
    throw new Error(formatSupabaseError(groupsError));
  }

  const groupConversationIds = new Set<string>();
  for (const group of groups ?? []) {
    const conversationId = isRecord(group) ? group.id : null;
    if (typeof conversationId === "string") {
      groupConversationIds.add(conversationId);
    }
  }
  const participantsByConversation = new Map<string, Set<string>>();

  for (const participant of participants ?? []) {
    const conversationId = isRecord(participant)
      ? participant.conversation_id
      : null;
    const userId = isRecord(participant) ? participant.user_id : null;
    if (
      typeof conversationId !== "string" ||
      typeof userId !== "string"
    ) {
      continue;
    }

    const conversationParticipants =
      participantsByConversation.get(conversationId) ??
      new Set<string>();
    conversationParticipants.add(userId);
    participantsByConversation.set(
      conversationId,
      conversationParticipants
    );
  }

  const chatIdByConversation = new Map<string, string>();
  for (const conversationId of conversationIds) {
    if (groupConversationIds.has(conversationId)) {
      chatIdByConversation.set(conversationId, conversationId);
      continue;
    }

    const otherMembers = [
      ...(participantsByConversation.get(conversationId) ?? []),
    ].filter((participantId) => participantId !== userId);
    if (otherMembers.length === 1) {
      chatIdByConversation.set(conversationId, otherMembers[0]);
    }
  }

  const { data: recentMessages, error: recentMessagesError } = await supabase
    .from(TABLES.CONVERSATIONS)
    .select(
      "conversation_id, sender_id, content, attachments, created_at, user_delete, link_delete"
    )
    .in("conversation_id", conversationIds)
    .order("created_at", { ascending: false })
    .limit(1000);

  if (recentMessagesError) {
    console.error("Could not load recent conversation activity:", recentMessagesError);
    throw new Error(formatSupabaseError(recentMessagesError));
  }

  const summaries: Record<string, RecentConversationSummary> = {};
  const seenConversationIds = new Set<string>();

  for (const message of recentMessages ?? []) {
    if (!isRecord(message)) continue;

    const messageConversationId = message.conversation_id;
    const senderId = message.sender_id;
    const createdAt = message.created_at;
    if (
      typeof messageConversationId !== "string" ||
      typeof senderId !== "string" ||
      typeof createdAt !== "string" ||
      seenConversationIds.has(messageConversationId)
    ) {
      continue;
    }

    const isHidden =
      senderId === userId
        ? message.user_delete === true
        : message.link_delete === true;
    if (isHidden) continue;

    const chatId = chatIdByConversation.get(messageConversationId);
    if (!chatId) continue;
    seenConversationIds.add(messageConversationId);

    const attachments = Array.isArray(message.attachments)
      ? message.attachments
      : [];
    const content =
      typeof message.content === "string"
        ? decodeMessageContent(message.content).content.trim()
        : "";
    summaries[chatId] = {
      lastMessageAt: createdAt,
      preview:
        content ||
        (attachments.length > 0 ? "Photo or attachment" : "New message"),
    };
  }

  return summaries;
}

function parseGroup(value: unknown): GroupConversation {
  if (!isRecord(value)) {
    throw new Error("The getUserGroups function returned invalid group data.");
  }

  const description = value.description;
  const groupLogo = value.group_logo;

  if (
    typeof value.id !== "string" ||
    typeof value.name !== "string" ||
    !isNullableString(description) ||
    !isNullableString(groupLogo) ||
    typeof value.created_by !== "string" ||
    typeof value.created_at !== "string"
  ) {
    throw new Error("The getUserGroups function returned invalid group data.");
  }

  return {
    id: value.id,
    name: value.name,
    description,
    group_logo: groupLogo,
    created_by: value.created_by,
    created_at: value.created_at,
    ...(typeof value.members_count === "number"
      ? { members_count: value.members_count }
      : {}),
  };
}

async function signGroupLogo(
  group: GroupConversation
): Promise<GroupConversation> {
  const path = group.group_logo;
  if (!path || /^https?:\/\//i.test(path)) return group;

  const { data, error } = await supabase.storage
    .from(ATTACHMENTS_BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);

  if (error) {
    console.error("Could not create a group logo URL:", error);
    throw new Error(`Could not load the logo for "${group.name}".`);
  }

  return { ...group, group_logo: data.signedUrl };
}

export async function getUserGroups(): Promise<GroupConversation[]> {
  const { data, error } = await supabase.rpc("getUserGroups");

  if (error) {
    console.error("Get user groups error:", error);
    throw new Error(formatSupabaseError(error));
  }

  if (data == null) return [];
  if (!Array.isArray(data)) {
    throw new Error("The getUserGroups function returned invalid group data.");
  }

  return Promise.all(data.map((group) => signGroupLogo(parseGroup(group))));
}

export async function createGroupConversation(
  userId: string,
  name: string,
  description: string,
  participantUserIds: string[],
  groupLogo: File | null
): Promise<GroupConversation> {
  const trimmedName = name.trim();
  if (!trimmedName) throw new Error("Enter a name for the group.");

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) throw new Error(formatSupabaseError(authError));
  if (!user || user.id !== userId) {
    throw new Error("Your session is no longer valid. Please sign in again.");
  }

  const userIds = [...new Set([userId, ...participantUserIds])];
  if (userIds.length < 2) {
    throw new Error("Choose at least one member for the group.");
  }

  const { data: conversation, error: conversationError } = await supabase
    .from(TABLES.CONVERSATIONS)
    .insert({})
    .select("id")
    .single();

  if (conversationError) {
    console.error("Could not create the group conversation:", conversationError);
    throw new Error(formatSupabaseError(conversationError));
  }

  let groupLogoPath: string | null = null;
  if (groupLogo) {
    const extension = groupLogo.name.split(".").pop()?.toLowerCase();
    const expectedContentType = extension
      ? GROUP_LOGO_CONTENT_TYPES[extension]
      : undefined;

    if (
      !extension ||
      !expectedContentType ||
      groupLogo.type !== expectedContentType ||
      groupLogo.size > MAX_GROUP_LOGO_SIZE
    ) {
      const { error: cleanupError } = await supabase
        .from(TABLES.CONVERSATIONS)
        .delete()
        .eq("id", conversation.id);
      if (cleanupError) {
        console.error("Could not clean up the new group conversation:", cleanupError);
      }
      throw new Error("Choose a supported image under 5 MB for the group logo.");
    }

    groupLogoPath = `${userId}/${conversation.id}/group-logo/${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await supabase.storage
      .from(ATTACHMENTS_BUCKET)
      .upload(groupLogoPath, groupLogo, {
        cacheControl: "3600",
        contentType: expectedContentType,
        upsert: false,
      });

    if (uploadError) {
      console.error("Group logo upload failed:", uploadError);
      const { error: cleanupError } = await supabase
        .from(TABLES.CONVERSATIONS)
        .delete()
        .eq("id", conversation.id);
      if (cleanupError) {
        console.error("Could not clean up the new group conversation:", cleanupError);
      }
      throw new Error(`Could not upload the group logo: ${formatSupabaseError(uploadError)}`);
    }
  }

  const cleanupGroupLogo = async () => {
    if (!groupLogoPath) return;
    const { error } = await supabase.storage
      .from(ATTACHMENTS_BUCKET)
      .remove([groupLogoPath]);
    if (error) {
      console.error("Could not clean up the uploaded group logo:", error);
    }
  };

  const { data: group, error: groupError } = await supabase
    .from(TABLES.CONVERSATION_GROUPS)
    .insert({
      id: conversation.id,
      name: trimmedName,
      description: description.trim() || null,
      group_logo: groupLogoPath,
      created_by: userId,
    })
    .select("id, name, description, group_logo, created_by, created_at")
    .single();

  if (groupError) {
    console.error("Could not save group details:", groupError);
    await cleanupGroupLogo();
    const { error: cleanupError } = await supabase
      .from(TABLES.CONVERSATIONS)
      .delete()
      .eq("id", conversation.id);
    if (cleanupError) {
      console.error("Could not clean up the new group conversation:", cleanupError);
    }
    throw new Error(formatSupabaseError(groupError));
  }

  const { error: groupMembersError } = await supabase
    .from(TABLES.USER_GROUPS)
    .insert(
      userIds.map((participantId) => ({
        group_id: group.id,
        user_id: participantId,
      }))
    );

  if (groupMembersError) {
    console.error("Could not add group members:", groupMembersError);
    await cleanupGroupLogo();
    const { error: groupCleanupError } = await supabase
      .from(TABLES.CONVERSATION_GROUPS)
      .delete()
      .eq("id", group.id);
    if (groupCleanupError) {
      console.error("Could not clean up group details:", groupCleanupError);
    }

    const { error: conversationCleanupError } = await supabase
      .from(TABLES.CONVERSATIONS)
      .delete()
      .eq("id", conversation.id);
    if (conversationCleanupError) {
      console.error("Could not clean up the new group conversation:", conversationCleanupError);
    }
    throw new Error(formatSupabaseError(groupMembersError));
  }

  const { error: participantsError } = await supabase
    .from(TABLES.CONVERSATION_MEMBERS)
    .insert(
      userIds.map((participantId) => ({
        conversation_id: group.id,
        user_id: participantId,
      }))
    );

  if (participantsError) {
    console.error("Could not add group members:", participantsError);
    await cleanupGroupLogo();
    const { error: groupMembersCleanupError } = await supabase
      .from(TABLES.USER_GROUPS)
      .delete()
      .eq("group_id", group.id);
    if (groupMembersCleanupError) {
      console.error("Could not clean up group membership records:", groupMembersCleanupError);
    }

    const { error: groupCleanupError } = await supabase
      .from(TABLES.CONVERSATION_GROUPS)
      .delete()
      .eq("id", group.id);
    if (groupCleanupError) {
      console.error("Could not clean up group details:", groupCleanupError);
    }

    const { error: conversationCleanupError } = await supabase
      .from(TABLES.CONVERSATIONS)
      .delete()
      .eq("id", conversation.id);
    if (conversationCleanupError) {
      console.error("Could not clean up the new group conversation:", conversationCleanupError);
    }
    throw new Error(formatSupabaseError(participantsError));
  }

  return {
    ...await signGroupLogo(parseGroup(group)),
    members_count: userIds.length,
  };
}

export async function getGroupConversation(
  userId: string,
  conversationId: string
): Promise<GetConversationResponse> {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) throw new Error(formatSupabaseError(authError));
  if (!user || user.id !== userId) {
    throw new Error("Your session is no longer valid. Please sign in again.");
  }

  const { data, error } = await supabase
    .from(TABLES.CONVERSATIONS)
    .select("*")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });

  if (error) {
    console.error("Could not load group messages:", error);
    throw new Error(formatSupabaseError(error));
  }

  const visibleMessages = (data ?? [])
    .filter(
      (row) =>
        typeof row.sender_id === "string" &&
        !(row.sender_id === userId ? row.user_delete : row.link_delete)
    )
    .map(parseMessage);
  const messages = await signMessageAttachments(visibleMessages);

  return { conversation_id: conversationId, messages };
}

export async function deleteConversationMessage(
  conversationId: string,
  messageId: string,
  userId: string,
  mode: "for-me" | "permanently"
): Promise<void> {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) throw new Error(formatSupabaseError(authError));
  if (!user || user.id !== userId) {
    throw new Error("Your session is no longer valid. Please sign in again.");
  }

  if (mode === "permanently") {
    const { data: message, error: lookupError } = await supabase
      .from(TABLES.CONVERSATIONS)
      .select("sender_id")
      .eq("id", messageId)
      .eq("conversation_id", conversationId)
      .single();

    if (lookupError) {
      console.error("Could not find the message to delete:", lookupError);
      throw new Error(formatSupabaseError(lookupError));
    }
    if (message.sender_id !== userId) {
      throw new Error("Only the sender can permanently delete this message.");
    }

    const { data, error } = await supabase
      .from(TABLES.CONVERSATIONS)
      .delete()
      .eq("id", messageId)
      .eq("conversation_id", conversationId)
      .select("id")
      .maybeSingle();

    if (error) {
      console.error("Could not permanently delete the message:", error);
      throw new Error(formatSupabaseError(error));
    }
    if (!data) {
      throw new Error("The message was not found or cannot be deleted.");
    }
    return;
  }

  const { data: message, error: lookupError } = await supabase
    .from(TABLES.CONVERSATIONS)
    .select("sender_id, user_delete, link_delete")
    .eq("id", messageId)
    .eq("conversation_id", conversationId)
    .single();

  if (lookupError) {
    console.error("Could not find the message to delete:", lookupError);
    throw new Error(formatSupabaseError(lookupError));
  }

  const updates =
    message.sender_id === userId
      ? { user_delete: true }
      : { link_delete: true };
  const { data: updatedMessage, error: updateError } = await supabase
    .from(TABLES.CONVERSATIONS)
    .update(updates)
    .eq("id", messageId)
    .eq("conversation_id", conversationId)
    .select("user_delete, link_delete")
    .single();

  if (updateError) {
    console.error("Could not hide the message for this user:", updateError);
    throw new Error(formatSupabaseError(updateError));
  }

  if (updatedMessage.user_delete && updatedMessage.link_delete) {
    const { data: deletedMessage, error: deleteError } = await supabase
      .from(TABLES.CONVERSATIONS)
      .delete()
      .eq("id", messageId)
      .eq("conversation_id", conversationId)
      .select("id")
      .maybeSingle();

    if (deleteError) {
      console.error("Could not remove the hidden message:", deleteError);
      throw new Error(formatSupabaseError(deleteError));
    }
    if (!deletedMessage) {
      throw new Error("The hidden message could not be removed.");
    }
  }
}

export interface UnreadConversationSummary {
  unreadCount: number;
  lastMessageAt: string;
  preview: string;
}

export async function getMembersForUser(
  userId: string
): Promise<GetMembersResult> {
  const { data, error } = await supabase.rpc("getMembers", {
    p_user_id: userId,
  });

  if (error) {
    console.error("Get members error:", error);
    throw new Error(formatSupabaseError(error));
  }

  if (data === null) return { members: [], groups: [] };
  const result = parseGetMembersResult(data);
  const { data: groupMembershipStatuses, error: groupMembershipError } =
    await supabase
      .from(TABLES.USER_GROUPS)
      .select("group_id, block, deleted")
      .eq("user_id", userId);

  if (groupMembershipError) {
    console.error("Could not load group membership status:", groupMembershipError);
    throw new Error(formatSupabaseError(groupMembershipError));
  }

  const groupStatusById = new Map<
    string,
    { block: boolean; deleted: boolean }
  >();
  for (const membership of groupMembershipStatuses ?? []) {
    groupStatusById.set(membership.group_id, {
      block: membership.block === true,
      deleted: membership.deleted === true,
    });
  }
  const missingGroupIds = [...groupStatusById.keys()].filter(
    (groupId) => !result.groups.some((group) => group.id === groupId)
  );
  let groupsFromRpc = result.groups;
  if (missingGroupIds.length > 0) {
    const { data: missingGroups, error: missingGroupsError } = await supabase
      .from(TABLES.CONVERSATION_GROUPS)
      .select("id, name, description, group_logo, created_by, created_at")
      .in("id", missingGroupIds);

    if (missingGroupsError) {
      console.error("Could not load blocked group details:", missingGroupsError);
      throw new Error(formatSupabaseError(missingGroupsError));
    }

    const missingGroupsById = new Map(
      (missingGroups ?? []).map((group) => [group.id, group])
    );
    if (missingGroupIds.some((groupId) => !missingGroupsById.has(groupId))) {
      throw new Error("Could not load details for one or more group memberships.");
    }
    groupsFromRpc = [...groupsFromRpc, ...(missingGroups ?? [])];
  }
  const groupsWithStatus = groupsFromRpc
    .filter((group) => groupStatusById.has(group.id))
    .map((group) => {
      const membershipStatus = groupStatusById.get(group.id);
      return {
        ...group,
        block: membershipStatus?.block === true,
        deleted: membershipStatus?.deleted === true,
      };
    });
  const members = await Promise.all(
    result.members.map(async (member) => {
      const path = member.profile_image;
      if (!path || /^https?:\/\//i.test(path)) return member;

      const { data: signedUrl, error: signedUrlError } = await supabase.storage
        .from(ATTACHMENTS_BUCKET)
        .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);

      if (signedUrlError) {
        console.error("Could not create a member profile image URL:", signedUrlError);
        throw new Error(
          `Could not load the profile image for "${member.full_name || member.email || "Member"}".`
        );
      }

      return { ...member, profile_image: signedUrl.signedUrl };
    })
  );
  const groups = await Promise.all(
    groupsWithStatus.map(async (groupWithStatus) => {
      const path = groupWithStatus.group_logo;
      if (!path || /^https?:\/\//i.test(path)) return groupWithStatus;

      const { data: signedUrl, error: signedUrlError } = await supabase.storage
        .from(ATTACHMENTS_BUCKET)
        .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);

      if (signedUrlError) {
        console.error("Could not create a group logo URL:", signedUrlError);
        throw new Error(
          `Could not load the logo for "${groupWithStatus.name}": ${signedUrlError.message}`
        );
      }

      return { ...groupWithStatus, group_logo: signedUrl.signedUrl };
    })
  );

  return { members, groups };
}

export async function forwardMessages(
  params: ForwardMessagesParams
): Promise<ForwardMessagesResult> {
  const messageIds = [
    ...new Set(params.p_message_ids.map((id) => id.trim()).filter(Boolean)),
  ];
  const recipientIds = [
    ...new Set(params.p_recipient_ids.map((id) => id.trim()).filter(Boolean)),
  ];
  const userId = params.p_user_id.trim();

  if (!userId || messageIds.length === 0 || recipientIds.length === 0) {
    throw new Error("Choose at least one message and one linked member.");
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) {
    console.error(
      "Could not verify the current user before forwarding:",
      authError
    );
    throw new Error(formatSupabaseError(authError));
  }
  if (!user || user.id !== userId) {
    throw new Error("Your session is no longer valid. Please sign in again.");
  }

  const { data, error } = await supabase.rpc("forward_messages", {
    p_user_id: userId,
    p_message_ids: messageIds,
    p_recipient_ids: recipientIds,
  });

  if (error) {
    console.error("Forward messages error:", error);
    throw new Error(formatSupabaseError(error));
  }

  if (!isRecord(data)) {
    throw new Error("The forward messages RPC returned invalid response data.");
  }

  const success = data.success;
  const recipientsProcessed = data.recipients_processed;
  const messagesForwarded = data.messages_forwarded;
  if (
    typeof success !== "boolean" ||
    typeof recipientsProcessed !== "number" ||
    !Number.isInteger(recipientsProcessed) ||
    recipientsProcessed < 0 ||
    typeof messagesForwarded !== "number" ||
    !Number.isInteger(messagesForwarded) ||
    messagesForwarded < 0
  ) {
    throw new Error("The forward messages RPC returned invalid response data.");
  }

  return {
    success,
    recipients_processed: recipientsProcessed,
    messages_forwarded: messagesForwarded,
  };
}

export async function getGroupMembershipsForUser(
  userId: string,
  groupIds: string[]
): Promise<Record<string, string[]>> {
  const uniqueGroupIds = [...new Set(groupIds)];
  const membershipsByGroup: Record<string, string[]> = Object.fromEntries(
    uniqueGroupIds.map((groupId) => [groupId, []])
  );
  if (uniqueGroupIds.length === 0) return membershipsByGroup;

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) throw new Error(formatSupabaseError(authError));
  if (!user || user.id !== userId) {
    throw new Error("Your session is no longer valid. Please sign in again.");
  }

  const { data, error } = await supabase
    .from(TABLES.USER_GROUPS)
    .select("group_id, user_id")
    .in("group_id", uniqueGroupIds);

  if (error) {
    console.error("Could not load group memberships:", error);
    throw new Error(formatSupabaseError(error));
  }

  for (const membership of data ?? []) {
    const members = membershipsByGroup[membership.group_id];
    if (members && !members.includes(membership.user_id)) {
      members.push(membership.user_id);
    }
  }

  return membershipsByGroup;
}

export async function addGroupMembers(
  params: AddGroupMembersParams
): Promise<void> {
  try {
    const groupId = params.group_id?.trim();

    if (!groupId) {
      throw new Error("Group ID is required.");
    }

    if (!Array.isArray(params.user_ids) || params.user_ids.length === 0) {
      throw new Error("At least one member ID is required.");
    }

    const userIds = [
      ...new Set(
        params.user_ids
          .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
          .map((id) => id.trim())
      ),
    ];

    if (userIds.length === 0) {
      throw new Error("No valid member IDs were provided.");
    }

    const { error } = await supabase.rpc("add_group_members", {
      p_group_id: groupId,
      p_user_ids: userIds,
    });

    if (error) {
      console.error("Add group members error:", error);
      throw new Error(error.message);
    }
  } catch (error) {
    console.error("addGroupMembers failed:", error);
    throw new Error(
      error instanceof Error
        ? error.message
        : "An unexpected error occurred while adding group members."
    );
  }
}

export async function getUnreadConversationSummaries(
  userId: string
): Promise<Record<string, UnreadConversationSummary>> {
  const { data: memberships, error: membershipsError } = await supabase
    .from(TABLES.CONVERSATION_MEMBERS)
    .select("conversation_id")
    .eq("user_id", userId);

  if (membershipsError) {
    console.error("Could not load group memberships for unread counts:", membershipsError);
    throw new Error(formatSupabaseError(membershipsError));
  }

  const membershipConversationIds = [
    ...new Set((memberships ?? []).map(({ conversation_id }) => conversation_id)),
  ];
  const { data: groups, error: groupsError } = membershipConversationIds.length
    ? await supabase
        .from(TABLES.CONVERSATION_GROUPS)
        .select("id")
        .in("id", membershipConversationIds)
    : { data: [], error: null };

  if (groupsError) {
    console.error("Could not load group conversations for unread counts:", groupsError);
    throw new Error(formatSupabaseError(groupsError));
  }

  const groupConversationIds = new Set((groups ?? []).map(({ id }) => id));
  const { data, error } = await supabase
    .from(TABLES.CONVERSATIONS)
    .select("conversation_id, sender_id, content, attachments, created_at")
    .eq("is_read", false)
    .eq("link_delete", false)
    .neq("sender_id", userId)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Could not load unread messages:", error);
    throw new Error(formatSupabaseError(error));
  }

  const summaries: Record<string, UnreadConversationSummary> = {};

  for (const message of data ?? []) {
    if (
      !message.sender_id ||
      (message.conversation_id &&
        groupConversationIds.has(message.conversation_id))
    ) {
      continue;
    }

    const existing = summaries[message.sender_id];
    const attachments = Array.isArray(message.attachments)
      ? message.attachments
      : [];
    const preview =
      message.content?.trim() ||
      (attachments.length > 0 ? "Photo or attachment" : "New message");

    if (existing) {
      existing.unreadCount += 1;
      continue;
    }

    summaries[message.sender_id] = {
      unreadCount: 1,
      lastMessageAt: message.created_at,
      preview,
    };
  }

  const groupIds = [...groupConversationIds];
  if (groupIds.length > 0) {
    const { data: groupMessages, error: groupMessagesError } = await supabase
      .from(TABLES.CONVERSATIONS)
      .select("id, conversation_id, sender_id, content, attachments, created_at")
      .in("conversation_id", groupIds)
      .eq("link_delete", false)
      .neq("sender_id", userId)
      .order("created_at", { ascending: false });

    if (groupMessagesError) {
      console.error("Could not load group messages for unread counts:", groupMessagesError);
      throw new Error(formatSupabaseError(groupMessagesError));
    }

    const groupMessageIds = (groupMessages ?? []).map(({ id }) => id);
    const readMessageIds = new Set<string>();
    for (let start = 0; start < groupMessageIds.length; start += 100) {
      const batch = groupMessageIds.slice(start, start + 100);
      const { data: receipts, error: receiptsError } = await supabase
        .from(TABLES.CONVERSATION_MESSAGE_READS)
        .select("message_id, is_read")
        .eq("user_id", userId)
        .in("message_id", batch)
        .eq("is_read", true);

      if (receiptsError) {
        console.error("Could not load group message read receipts:", receiptsError);
        throw new Error(formatSupabaseError(receiptsError));
      }

      for (const receipt of receipts ?? []) {
        readMessageIds.add(receipt.message_id);
      }
    }

    for (const message of groupMessages ?? []) {
      const groupId = message.conversation_id;
      if (!groupId || !groupConversationIds.has(groupId) || readMessageIds.has(message.id)) {
        continue;
      }

      const existing = summaries[groupId];
      const attachments = Array.isArray(message.attachments)
        ? message.attachments
        : [];
      const preview =
        message.content?.trim() ||
        (attachments.length > 0 ? "Photo or attachment" : "New message");

      if (existing) {
        existing.unreadCount += 1;
      } else {
        summaries[groupId] = {
          unreadCount: 1,
          lastMessageAt: message.created_at,
          preview,
        };
      }
    }
  }

  return summaries;
}

export async function markConversationMessagesRead(
  conversationId: string,
  userId: string
): Promise<void> {
  const { error } = await supabase
    .from(TABLES.CONVERSATIONS)
    .update({ is_read: true })
    .eq("conversation_id", conversationId)
    .neq("sender_id", userId)
    .eq("is_read", false);

  if (error) {
    console.error("Could not mark conversation messages as read:", error);
    throw new Error(formatSupabaseError(error));
  }
}

export async function markGroupConversationAsRead(
  messageIds: string[],
  userId: string
): Promise<void> {
  if (!userId.trim()) {
    throw new Error("A group member is required to mark messages as read.");
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) throw new Error(formatSupabaseError(authError));
  if (!user || user.id !== userId) {
    throw new Error("Your session is no longer valid. Please sign in again.");
  }

  const uniqueMessageIds = [
    ...new Set(messageIds.filter((messageId) => messageId.trim())),
  ];
  if (uniqueMessageIds.length === 0) return;

  const { data: messages, error: messagesError } = await supabase
    .from(TABLES.CONVERSATIONS)
    .select("id, conversation_id")
    .in("id", uniqueMessageIds)
    .neq("sender_id", userId);

  if (messagesError) {
    console.error("Could not load group messages to mark as read:", messagesError);
    throw new Error(formatSupabaseError(messagesError));
  }

  const conversationIds = [
    ...new Set(
      (messages ?? [])
        .map(({ conversation_id }) => conversation_id)
        .filter((id): id is string => typeof id === "string")
    ),
  ];
  if (conversationIds.length === 0) return;

  const { data: groups, error: groupsError } = await supabase
    .from(TABLES.CONVERSATION_GROUPS)
    .select("id")
    .in("id", conversationIds);

  if (groupsError) {
    console.error("Could not verify group messages to mark as read:", groupsError);
    throw new Error(formatSupabaseError(groupsError));
  }

  const groupIds = new Set((groups ?? []).map(({ id }) => id));
  const groupMessageIds = [
    ...new Set(
      (messages ?? [])
        .filter(
          (message) =>
            message.conversation_id !== null &&
            groupIds.has(message.conversation_id)
        )
        .map(({ id }) => id)
    ),
  ];
  if (groupMessageIds.length === 0) return;

  const readAt = new Date().toISOString();
  const { error: upsertError } = await supabase
    .from(TABLES.CONVERSATION_MESSAGE_READS)
    .upsert(
      groupMessageIds.map((message_id) => ({
        message_id,
        user_id: userId,
        is_read: true,
        read_at: readAt,
      })),
      { onConflict: "message_id,user_id" }
    );

  if (upsertError) {
    console.error("Could not mark group messages as read:", upsertError);
    throw new Error(formatSupabaseError(upsertError));
  }
}

export async function getGroupReadMessageIds(
  messageIds: string[],
  senderId: string
): Promise<Set<string>> {
  const uniqueMessageIds = [
    ...new Set(messageIds.filter((messageId) => messageId.trim())),
  ];
  if (uniqueMessageIds.length === 0) return new Set();

  const { data, error } = await supabase
    .from(TABLES.CONVERSATION_MESSAGE_READS)
    .select("message_id, user_id")
    .in("message_id", uniqueMessageIds)
    .eq("is_read", true)
    .neq("user_id", senderId);

  if (error) {
    console.error("Could not load group message read receipts:", error);
    throw new Error(formatSupabaseError(error));
  }

  return new Set((data ?? []).map(({ message_id }) => message_id));
}

export async function sendConversationMessage(
  conversationId: string,
  senderId: string,
  payload: ChatInputPayload,
  senderName?: string
): Promise<Message> {
  if (!conversationId || !senderId) {
    throw new Error("A conversation and sender are required.");
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) throw new Error(authError.message);
  if (!user || user.id !== senderId) {
    throw new Error("Your session is no longer valid. Please sign in again.");
  }

  const uploadedPaths: string[] = [];
  let messageWasInserted = false;

  try {
    const storedAttachments: Json[] = [];

    for (const file of payload.attachments) {
      const safeName = file.name.replace(/[\\/\u0000-\u001f]/g, "_");
      const path = `${senderId}/${conversationId}/${crypto.randomUUID()}-${safeName}`;
      const { error } = await supabase.storage
        .from(ATTACHMENTS_BUCKET)
        .upload(path, file, {
          cacheControl: "3600",
          contentType: file.type || "application/octet-stream",
          upsert: false,
        });

      if (error) {
        console.error("Attachment upload failed:", error);
        throw new Error(
          `Could not upload "${file.name}": ${formatSupabaseError(error)}`
        );
      }

      uploadedPaths.push(path);
      storedAttachments.push({
        path,
        name: file.name,
        content_type: file.type || "application/octet-stream",
        size: file.size,
      });
    }

    const attachments = await signAttachments(storedAttachments);
    const { data, error } = await supabase
      .from(TABLES.CONVERSATIONS)
      .insert({
        conversation_id: conversationId,
        sender_id: senderId,
        ...(senderName?.trim() ? { name: senderName.trim() } : {}),
        content: encodeMessageContent(
          payload.content || null,
          {
            alignment: payload.text_alignment ?? "left",
            bold: payload.text_bold ?? false,
            italic: payload.text_italic ?? false,
            runs: payload.text_runs,
          }
        ),
        attachments: storedAttachments,
        user_delete: false,
        link_delete: false,
        is_read: false,
      })
      .select()
      .single();

    if (error) {
      console.error("Message insert failed:", error);
      throw new Error(formatSupabaseError(error));
    }

    messageWasInserted = true;
    const message = parseMessage(data);
    return { ...message, attachments };
  } catch (error) {
    if (!messageWasInserted && uploadedPaths.length > 0) {
      const { error: cleanupError } = await supabase.storage
        .from(ATTACHMENTS_BUCKET)
        .remove(uploadedPaths);

      if (cleanupError) {
        console.error("Could not clean up uploaded attachments:", cleanupError);
      }
    }

    throw error;
  }
}

export async function sendGroupMessage(
  params: SendGroupMessageParams,
  files: File[] = []
): Promise<GroupMessage[]> {
  const conversationId = params.conversation_id.trim();
  if (!conversationId) {
    throw new Error("Group conversation ID is required.");
  }

  if (!Array.isArray(params.member_ids) || params.member_ids.length === 0) {
    throw new Error("Group member IDs are required.");
  }

  const memberIds = [
    ...new Set(
      params.member_ids
        .filter((id): id is string => typeof id === "string")
        .map((id) => id.trim())
        .filter(Boolean)
    ),
  ];
  if (memberIds.length === 0) {
    throw new Error("No valid group member IDs were provided.");
  }

  let attachments: Json[];
  if (params.attachments === undefined || params.attachments === null) {
    attachments = [];
  } else if (Array.isArray(params.attachments)) {
    attachments = [...params.attachments];
  } else {
    throw new Error("Group message attachments must be an array.");
  }

  const hasContent =
    typeof params.content === "string" && params.content.trim().length > 0;
  if (!hasContent && attachments.length === 0 && files.length === 0) {
    throw new Error("Message content or attachments are required.");
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) {
    console.error("Could not verify the current user:", authError);
    throw new Error(authError.message);
  }
  if (!user) {
    throw new Error("You must be logged in to send a group message.");
  }
  if (!memberIds.includes(user.id)) {
    throw new Error("The authenticated user must be included in the group members.");
  }

  const uploadedPaths: string[] = [];
  let rpcSucceeded = false;

  try {
    for (const file of files) {
      const safeName = file.name.replace(/[\\/\u0000-\u001f]/g, "_");
      const path = `${user.id}/${conversationId}/${crypto.randomUUID()}-${safeName}`;
      const contentType = file.type || "application/octet-stream";
      const { error: uploadError } = await supabase.storage
        .from(ATTACHMENTS_BUCKET)
        .upload(path, file, {
          cacheControl: "3600",
          contentType,
          upsert: false,
        });

      if (uploadError) {
        console.error("Group message attachment upload failed:", uploadError);
        throw new Error(
          `Could not upload "${file.name}": ${formatSupabaseError(uploadError)}`
        );
      }

      uploadedPaths.push(path);
      attachments.push({
        path,
        name: file.name,
        content_type: contentType,
        size: file.size,
      });
    }

    const { data, error } = await supabase.rpc("send_group_message", {
      p_conversation_id: conversationId,
      p_content: encodeMessageContent(
        params.content,
        {
          alignment: params.text_alignment ?? "left",
          bold: params.text_bold ?? false,
          italic: params.text_italic ?? false,
          runs: params.text_runs,
        }
      ),
      p_member_ids: memberIds,
      p_name: params.name?.trim() || null,
      p_attachments: attachments,
      p_user_delete: params.user_delete ?? false,
      p_link_delete: params.link_delete ?? false,
    });

    if (error) {
      console.error("Send group message error:", error);
      throw new Error(formatSupabaseError(error));
    }

    rpcSucceeded = true;
    if (!Array.isArray(data)) {
      console.error("Invalid group message response:", data);
      throw new Error("The database returned an invalid group message response.");
    }

    return data.map((item: unknown) => parseGroupMessage(item));
  } catch (error) {
    if (!rpcSucceeded && uploadedPaths.length > 0) {
      const { error: cleanupError } = await supabase.storage
        .from(ATTACHMENTS_BUCKET)
        .remove(uploadedPaths);
      if (cleanupError) {
        console.error(
          "Could not clean up uploaded group message attachments:",
          cleanupError
        );
      }
    }

    throw error;
  }
}

export async function hydrateRealtimeMessage(value: unknown): Promise<Message> {
  const message = parseMessage(value);

  return {
    ...message,
    attachments: await signAttachments(message.attachments),
  };
}

export function getMessageAttachments(
  message: Message
): SignedMessageAttachment[] {
  return message.attachments.map(parseAttachment);
}