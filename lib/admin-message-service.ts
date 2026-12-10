import { getAdminDestination } from "@/lib/role-routing";
import { supabase } from "@/lib/supabase";
import type { ChatInputPayload } from "@/components/ChatInput";
import type {
  AdminMessageRead,
  Json,
  MessageAttachment,
} from "@/types";
import {
  decodeMessageContent,
  encodeMessageContent,
  type MessageTextFormatting,
  type MessageTextRun,
} from "@/lib/message-format";

const ATTACHMENTS_BUCKET = "attachments";
const SIGNED_URL_TTL_SECONDS = 60 * 60;

export interface AdminDashboardSnapshot {
  registeredUsers: number;
  onlineUsers: number;
  offlineUsers: number;
  groups: number;
  groupMemberships: number;
  announcements: number;
  readReceipts: number;
  unreadReceipts: number;
  recentAnnouncements: AdminAnnouncement[];
}

export interface AdminAnnouncement extends MessageTextFormatting {
  id: string;
  content: string | null;
  text_runs?: MessageTextRun[];
  attachments: MessageAttachment[];
  created_at: string;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function requireAdmin(userId: string): Promise<void> {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error) throw new Error(`Could not verify your session: ${error.message}`);
  if (!user || user.id !== userId) {
    throw new Error("Your session is no longer valid. Please sign in again.");
  }
  if (!getAdminDestination(user)) {
    throw new Error("You do not have permission to manage announcements.");
  }
}

function parseAttachment(value: unknown): MessageAttachment {
  if (
    !isRecord(value) ||
    typeof value.path !== "string" ||
    typeof value.name !== "string" ||
    typeof value.content_type !== "string" ||
    typeof value.size !== "number"
  ) {
    throw new Error("An announcement contains invalid attachment data.");
  }

  return {
    path: value.path,
    name: value.name,
    content_type: value.content_type,
    size: value.size,
    ...(typeof value.url === "string" ? { url: value.url } : {}),
  };
}

function parseAttachments(value: unknown): MessageAttachment[] {
  if (value === null) return [];
  if (!Array.isArray(value)) {
    throw new Error("An announcement contains invalid attachment data.");
  }
  return value.map(parseAttachment);
}

function parseAdminAnnouncement(value: unknown): AdminAnnouncement {
  if (!isRecord(value)) {
    throw new Error("The database returned invalid announcement data.");
  }
  const { id, content, attachments, created_at: createdAt } = value;
  if (typeof id !== "string" || typeof createdAt !== "string") {
    throw new Error("The database returned invalid announcement data.");
  }
  if (content !== null && typeof content !== "string") {
    throw new Error("The database returned invalid announcement data.");
  }

  const decoded =
    typeof content === "string"
      ? decodeMessageContent(content)
      : {
          content: null,
          alignment: "left" as const,
          bold: false,
          italic: false,
        };
  return {
    id,
    content: decoded.content,
    attachments: parseAttachments(attachments),
    created_at: createdAt,
    alignment: decoded.alignment,
    bold: decoded.bold,
    italic: decoded.italic,
    text_runs: decoded.runs,
  };
}

async function signAdminAttachments(
  attachments: MessageAttachment[]
): Promise<MessageAttachment[]> {
  if (attachments.length === 0) return [];

  const paths = [...new Set(attachments.map(({ path }) => path))];
  const signedUrls = new Map<string, string>();

  for (let start = 0; start < paths.length; start += 100) {
    const batch = paths.slice(start, start + 100);
    const { data, error } = await supabase.storage
      .from(ATTACHMENTS_BUCKET)
      .createSignedUrls(batch, SIGNED_URL_TTL_SECONDS);

    if (error) {
      console.error("Could not sign announcement attachments:", error);
      throw new Error("Could not load announcement attachments.");
    }

    for (const result of data ?? []) {
      if (typeof result.path === "string" && result.signedUrl) {
        signedUrls.set(result.path, result.signedUrl);
      }
    }
  }

  return attachments.map((attachment) => {
    const url = signedUrls.get(attachment.path);
    if (!url) {
      throw new Error(`Could not load attachment "${attachment.name}".`);
    }
    return { ...attachment, url };
  });
}

function parseAdminMessageRead(value: unknown): AdminMessageRead {
  if (!isRecord(value)) {
    throw new Error("The database returned invalid announcement data.");
  }

  const {
    id,
    admin_message_id: adminMessageId,
    content,
    attachments: rawAttachments,
    user_id: userId,
    is_read: isRead,
    created_at: createdAt,
  } = value;
  if (
    typeof id !== "string" ||
    typeof adminMessageId !== "string" ||
    typeof userId !== "string" ||
    typeof isRead !== "boolean" ||
    typeof createdAt !== "string"
  ) {
    throw new Error("The database returned invalid announcement data.");
  }
  let parsedContent: string | null;
  if (typeof content === "string") {
    parsedContent = content;
  } else if (content === null) {
    parsedContent = null;
  } else {
    throw new Error("The database returned invalid announcement data.");
  }

  const parsedAttachments = parseAttachments(rawAttachments);
  const decoded =
    typeof parsedContent === "string"
      ? decodeMessageContent(parsedContent)
      : {
          content: null,
          alignment: "left" as const,
          bold: false,
          italic: false,
        };

  return {
    id,
    admin_message_id: adminMessageId,
    content: decoded.content,
    text_alignment: decoded.alignment,
    text_bold: decoded.bold,
    text_italic: decoded.italic,
    text_runs: decoded.runs,
    attachments: parsedAttachments,
    user_id: userId,
    is_read: isRead,
    created_at: createdAt,
  };
}

export async function getAdminMessages(
  userId: string
): Promise<AdminMessageRead[]> {
  if (!userId.trim()) throw new Error("User ID is required.");

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError) throw new Error(`Could not verify your session: ${authError.message}`);
  if (!user || user.id !== userId) {
    throw new Error("Your session is no longer valid. Please sign in again.");
  }

  const { data, error } = await supabase
    .from("admin_message_users")
    .select("id,admin_message_id,content,attachments,user_id,is_read,created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: true });

  if (error) {
    console.error("Failed to load announcements:", error);
    throw new Error(`Could not load announcements: ${error.message}`);
  }

  const rows = (data ?? []).map(parseAdminMessageRead);
  const attachments = await signAdminAttachments(
    rows.flatMap(({ attachments: rowAttachments }) => rowAttachments)
  );
  let attachmentIndex = 0;

  return rows.map((row) => {
    const nextIndex = attachmentIndex + row.attachments.length;
    const signedAttachments = attachments.slice(attachmentIndex, nextIndex);
    attachmentIndex = nextIndex;
    return { ...row, attachments: signedAttachments };
  });
}

export async function markAdminMessagesRead(
  userId: string,
  messageIds: string[]
): Promise<void> {
  if (!userId.trim()) throw new Error("User ID is required.");

  const uniqueIds = [...new Set(messageIds.filter((id) => id.trim()))];
  if (uniqueIds.length === 0) return;

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError) throw new Error(`Could not verify your session: ${authError.message}`);
  if (!user || user.id !== userId) {
    throw new Error("Your session is no longer valid. Please sign in again.");
  }

  const { error } = await supabase
    .from("admin_message_users")
    .update({ is_read: true })
    .eq("user_id", userId)
    .in("id", uniqueIds)
    .eq("is_read", false);

  if (error) {
    console.error("Could not mark announcements as read:", error);
    throw new Error(`Could not mark announcements as read: ${error.message}`);
  }
}

export async function getAdminDashboardSnapshot(
  userId: string
): Promise<AdminDashboardSnapshot> {
  await requireAdmin(userId);

  const [
    profilesResult,
    presenceResult,
    groupsResult,
    membershipsResult,
    announcementsResult,
    receiptsResult,
  ] = await Promise.all([
    supabase.from("profiles").select("user_id", { count: "exact", head: true }),
    supabase.from("user_presence").select("user_id,last_seen"),
    supabase
      .from("conversation_groups")
      .select("id", { count: "exact", head: true }),
    supabase.from("user_groups").select("group_id", { count: "exact", head: true }),
    supabase
      .from("admin_message")
      .select("id,content,attachments,created_at", { count: "exact" })
      .order("created_at", { ascending: false })
      .limit(5),
    supabase.from("admin_message_users").select("id,is_read"),
  ]);

  const results = [
    profilesResult,
    presenceResult,
    groupsResult,
    membershipsResult,
    announcementsResult,
    receiptsResult,
  ];
  const failedResult = results.find((result) => result.error);
  if (failedResult?.error) {
    console.error("Could not load admin dashboard data:", failedResult.error);
    throw new Error(`Could not load dashboard data: ${failedResult.error.message}`);
  }

  const registeredUsers = profilesResult.count ?? 0;
  const now = Date.now();
  const onlineUserIds = new Set(
    (presenceResult.data ?? [])
      .filter(({ last_seen }) => {
        const lastSeenTime = Date.parse(last_seen);
        const age = now - lastSeenTime;
        return Number.isFinite(lastSeenTime) && age >= 0 && age <= 90_000;
      })
      .map(({ user_id }) => user_id)
  );
  const onlineUsers = Math.min(registeredUsers, onlineUserIds.size);
  const readReceipts = (receiptsResult.data ?? []).filter(
    ({ is_read }) => is_read
  ).length;
  const announcementRows = (announcementsResult.data ?? []).map(
    parseAdminAnnouncement
  );
  const signedAttachments = await signAdminAttachments(
    announcementRows.flatMap(({ attachments }) => attachments)
  );
  let attachmentIndex = 0;
  const recentAnnouncements = announcementRows.map((announcement) => {
    const nextIndex = attachmentIndex + announcement.attachments.length;
    const attachments = signedAttachments.slice(attachmentIndex, nextIndex);
    attachmentIndex = nextIndex;
    return { ...announcement, attachments };
  });

  return {
    registeredUsers,
    onlineUsers,
    offlineUsers: Math.max(0, registeredUsers - onlineUsers),
    groups: groupsResult.count ?? 0,
    groupMemberships: membershipsResult.count ?? 0,
    announcements: announcementsResult.count ?? 0,
    readReceipts,
    unreadReceipts: (receiptsResult.data ?? []).length - readReceipts,
    recentAnnouncements,
  };
}

export async function publishAdminAnnouncement(
  userId: string,
  payload: ChatInputPayload
): Promise<AdminAnnouncement> {
  await requireAdmin(userId);

  const content = payload.content.trim() ? payload.content : null;
  if (content === null && payload.attachments.length === 0) {
    throw new Error("Add a message or attachment before publishing.");
  }
  const encodedContent = encodeMessageContent(content, {
    alignment: payload.text_alignment ?? "left",
    bold: payload.text_bold ?? false,
    italic: payload.text_italic ?? false,
    runs: payload.text_runs,
  });

  const { data: profiles, error: profilesError } = await supabase
    .from("profiles")
    .select("user_id");

  if (profilesError) {
    console.error("Could not load announcement recipients:", profilesError);
    throw new Error(`Could not load announcement recipients: ${profilesError.message}`);
  }

  const recipientIds = [
    ...new Set((profiles ?? []).map(({ user_id }) => user_id)),
  ];
  if (recipientIds.length === 0) {
    throw new Error("There are no registered users to receive this announcement.");
  }

  const uploadedPaths: string[] = [];
  let adminMessageId: string | null = null;
  try {
    const storedAttachments: Json[] = [];
    for (const file of payload.attachments) {
      const safeName = file.name.replace(/[\\/\u0000-\u001f]/g, "_");
      const path = `${userId}/announcements/${crypto.randomUUID()}-${safeName}`;
      const contentType = file.type || "application/octet-stream";
      const { error } = await supabase.storage
        .from(ATTACHMENTS_BUCKET)
        .upload(path, file, {
          cacheControl: "3600",
          contentType,
          upsert: false,
        });

      if (error) {
        console.error("Could not upload an announcement attachment:", error);
        throw new Error(`Could not upload "${file.name}": ${error.message}`);
      }

      uploadedPaths.push(path);
      storedAttachments.push({
        path,
        name: file.name,
        content_type: contentType,
        size: file.size,
      });
    }

    const signedAttachments = await signAdminAttachments(
      storedAttachments.map(parseAttachment)
    );
    const { data: message, error: messageError } = await supabase
      .from("admin_message")
      .insert({
        content: encodedContent,
        attachments: storedAttachments,
      })
      .select("id,created_at")
      .single();

    if (messageError) {
      console.error("Could not publish the admin announcement:", messageError);
      throw new Error(`Could not publish announcement: ${messageError.message}`);
    }
    adminMessageId = message.id;

    const { error: recipientsError } = await supabase
      .from("admin_message_users")
      .upsert(
        recipientIds.map((recipientId) => ({
          admin_message_id: adminMessageId,
          content: encodedContent,
          attachments: storedAttachments,
          user_id: recipientId,
          is_read: false,
        })),
        {
          onConflict: "admin_message_id,user_id",
          ignoreDuplicates: true,
        }
      );

    if (recipientsError) {
      console.error("Could not distribute the admin announcement:", recipientsError);
      throw new Error(`Could not distribute announcement: ${recipientsError.message}`);
    }
    return {
      id: message.id,
      content,
      attachments: signedAttachments,
      created_at: message.created_at,
      alignment: payload.text_alignment ?? "left",
      bold: payload.text_bold ?? false,
      italic: payload.text_italic ?? false,
      text_runs: payload.text_runs,
    };
  } catch (error) {
    if (adminMessageId) {
      const { error: deleteError } = await supabase
        .from("admin_message")
        .delete()
        .eq("id", adminMessageId);
      if (deleteError) {
        console.error("Could not remove the incomplete admin announcement:", deleteError);
      }
    }

    if (uploadedPaths.length > 0) {
      const { error: cleanupError } = await supabase.storage
        .from(ATTACHMENTS_BUCKET)
        .remove(uploadedPaths);
      if (cleanupError) {
        console.error("Could not clean up announcement attachments:", cleanupError);
      }
    }

    throw new Error(getErrorMessage(error));
  }
}

async function restoreAnnouncementRecipients(
  recipients: Array<{
    id: string;
    admin_message_id: string;
    content: string | null;
    attachments: Json;
    user_id: string;
    is_read: boolean;
    created_at: string;
  }>,
  announcementIds: string[]
): Promise<string | null> {
  if (recipients.length === 0) return null;

  const { data: existingAnnouncements, error: lookupError } = await supabase
    .from("admin_message")
    .select("id")
    .in("id", announcementIds);
  if (lookupError) return lookupError.message;

  const existingIds = new Set(
    (existingAnnouncements ?? []).map(({ id }) => id)
  );
  const rowsToRestore = recipients.filter((recipient) =>
    existingIds.has(recipient.admin_message_id)
  );
  if (rowsToRestore.length === 0) return null;

  const { error } = await supabase
    .from("admin_message_users")
    .upsert(rowsToRestore, { onConflict: "id" });
  return error?.message ?? null;
}

export async function deleteAdminAnnouncements(
  userId: string,
  announcementIds: string[]
): Promise<{ deletedIds: string[]; attachmentCleanupError?: string }> {
  await requireAdmin(userId);

  const uniqueIds = [
    ...new Set(
      announcementIds
        .filter((id) => typeof id === "string")
        .map((id) => id.trim())
        .filter(Boolean)
    ),
  ];
  if (uniqueIds.length === 0) {
    throw new Error("Select one or more announcements to delete.");
  }

  const { data: announcements, error: lookupError } = await supabase
    .from("admin_message")
    .select("id,attachments")
    .in("id", uniqueIds);
  if (lookupError) {
    console.error("Could not load announcements to delete:", lookupError);
    throw new Error(`Could not load selected announcements: ${lookupError.message}`);
  }

  if (!announcements || announcements.length !== uniqueIds.length) {
    throw new Error(
      "One or more selected announcements are no longer available. Refresh and try again."
    );
  }

  const { data: recipients, error: recipientsLookupError } = await supabase
    .from("admin_message_users")
    .select("id,admin_message_id,content,attachments,user_id,is_read,created_at")
    .in("admin_message_id", uniqueIds);
  if (recipientsLookupError) {
    console.error("Could not load announcement recipients:", recipientsLookupError);
    throw new Error(
      `Could not load announcement recipients: ${recipientsLookupError.message}`
    );
  }
  const recipientRows = recipients ?? [];

  const { data: deletedRecipientRows, error: recipientsDeleteError } =
    await supabase
      .from("admin_message_users")
      .delete()
      .in("admin_message_id", uniqueIds)
      .select("id");
  if (recipientsDeleteError) {
    console.error("Could not delete announcement recipients:", recipientsDeleteError);
    throw new Error(
      `Could not delete announcement recipients: ${recipientsDeleteError.message}`
    );
  }

  if ((deletedRecipientRows ?? []).length !== recipientRows.length) {
    const rollbackError = await restoreAnnouncementRecipients(
      recipientRows,
      uniqueIds
    );
    throw new Error(
      rollbackError
        ? `Could not delete all announcement recipients, and restoring them failed: ${rollbackError}`
        : "Could not delete all announcement recipients. No announcements were removed."
    );
  }

  const { data: deletedAnnouncements, error: deleteError } = await supabase
    .from("admin_message")
    .delete()
    .in("id", uniqueIds)
    .select("id");

  if (deleteError || (deletedAnnouncements ?? []).length !== uniqueIds.length) {
    const rollbackError = await restoreAnnouncementRecipients(
      recipientRows,
      uniqueIds
    );
    console.error("Could not delete admin announcements:", deleteError);
    throw new Error(
      rollbackError
        ? `Could not delete announcements, and restoring their recipient copies failed: ${rollbackError}`
        : `Could not delete all selected announcements${deleteError ? `: ${deleteError.message}` : "."}`
    );
  }

  const paths = [
    ...new Set(
      announcements.flatMap((announcement) =>
        parseAttachments(announcement.attachments).map(({ path }) => path)
      )
    ),
  ];
  if (paths.length === 0) return { deletedIds: uniqueIds };

  const { error: cleanupError } = await supabase.storage
    .from(ATTACHMENTS_BUCKET)
    .remove(paths);
  if (cleanupError) {
    console.error("Could not clean up deleted announcement attachments:", cleanupError);
    return {
      deletedIds: uniqueIds,
      attachmentCleanupError: cleanupError.message,
    };
  }

  return { deletedIds: uniqueIds };
}
