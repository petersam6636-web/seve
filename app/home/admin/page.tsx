import { Suspense } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getAdminDestination } from "@/lib/role-routing";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { decodeMessageContent } from "@/lib/message-format";
import AdminDashboard from "./AdminDashboard";
import Loading from "../Loading";
import type { AdminDashboardSnapshot } from "@/lib/admin-message-service";
import type { ChatTheme } from "../chat.types";
import type { Json, MessageAttachment } from "@/types";

interface AdminHomeProps {
  searchParams: Promise<{
    id?: string | string[];
    created_at?: string | string[];
  }>;
}

function isRecord(value: Json): value is { [key: string]: Json | undefined } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseAnnouncementAttachments(value: Json): MessageAttachment[] {
  if (value === null) return [];
  if (!Array.isArray(value)) {
    throw new Error("An announcement contains invalid attachment data.");
  }

  return value.map((attachment) => {
    if (
      !isRecord(attachment) ||
      typeof attachment.path !== "string" ||
      typeof attachment.name !== "string" ||
      typeof attachment.content_type !== "string" ||
      typeof attachment.size !== "number"
    ) {
      throw new Error("An announcement contains invalid attachment data.");
    }

    return {
      path: attachment.path,
      name: attachment.name,
      content_type: attachment.content_type,
      size: attachment.size,
    };
  });
}

async function loadAdminSnapshot(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>
): Promise<AdminDashboardSnapshot> {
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
    supabase.from("conversation_groups").select("id", { count: "exact", head: true }),
    supabase.from("user_groups").select("group_id", { count: "exact", head: true }),
    supabase
      .from("admin_message")
      .select("id,content,attachments,created_at", { count: "exact" })
      .order("created_at", { ascending: false })
      .limit(5),
    supabase.from("admin_message_users").select("id,is_read"),
  ]);

  const failedResult = [
    profilesResult,
    presenceResult,
    groupsResult,
    membershipsResult,
    announcementsResult,
    receiptsResult,
  ].find((result) => result.error);
  if (failedResult?.error) {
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
  const readReceipts = (receiptsResult.data ?? []).filter(({ is_read }) => is_read).length;
  const parsedAnnouncements = (announcementsResult.data ?? []).map(
    (announcement) => {
      const decoded =
        typeof announcement.content === "string"
          ? decodeMessageContent(announcement.content)
          : {
              content: null,
              alignment: "left" as const,
              bold: false,
              italic: false,
            };
      return {
        id: announcement.id,
        content: decoded.content,
        alignment: decoded.alignment,
        bold: decoded.bold,
        italic: decoded.italic,
        text_runs: decoded.runs,
        attachments: parseAnnouncementAttachments(announcement.attachments),
        created_at: announcement.created_at,
      };
    }
  );
  const attachmentPaths = [
    ...new Set(
      parsedAnnouncements.flatMap(({ attachments }) =>
        attachments.map(({ path }) => path)
      )
    ),
  ];
  const signedUrls = new Map<string, string>();
  for (let start = 0; start < attachmentPaths.length; start += 100) {
    const paths = attachmentPaths.slice(start, start + 100);
    const { data, error } = await supabase.storage
      .from("attachments")
      .createSignedUrls(paths, 60 * 60);
    if (error) {
      console.error("Could not sign admin announcement attachments:", error);
      throw new Error("Could not load announcement attachments.");
    }
    for (const result of data ?? []) {
      if (typeof result.path === "string" && result.signedUrl) {
        signedUrls.set(result.path, result.signedUrl);
      }
    }
  }
  const recentAnnouncements = parsedAnnouncements.map((announcement) => ({
    ...announcement,
    attachments: announcement.attachments.map((attachment) => {
      const url = signedUrls.get(attachment.path);
      if (!url) {
        throw new Error(`Could not load attachment "${attachment.name}".`);
      }
      return { ...attachment, url };
    }),
  }));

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

export default function AdminHome({ searchParams }: AdminHomeProps) {
  return (
    <Suspense fallback={<AdminHomeLoading />}>
      <AuthenticatedAdminHome searchParams={searchParams} />
    </Suspense>
  );
}

function AdminHomeLoading() {
  return (
    <main
      aria-busy="true"
      className="flex min-h-[100dvh] items-center justify-center bg-[#F8F7FC] text-[#191329] dark:bg-[#090714] dark:text-[#F5F3FF]"
    >
      <Loading label="Loading the admin dashboard..." />
    </main>
  );
}

async function AuthenticatedAdminHome({
  searchParams,
}: AdminHomeProps) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    if (error) {
      console.error("Could not verify the admin page session.", {
        code: error.code,
        message: error.message,
      });
    }
    redirect("/register");
  }

  const adminDestination = getAdminDestination(user);
  if (!adminDestination) redirect("/home");

  const query = await searchParams;
  if (query.id !== user.id || query.created_at !== user.created_at) {
    redirect(adminDestination);
  }

  const initialSnapshot = await loadAdminSnapshot(supabase);
  const cookieStore = await cookies();
  const initialTheme: ChatTheme =
    cookieStore.get("servenext-theme")?.value === "dark" ? "dark" : "light";

  const metadataName = user.user_metadata?.full_name;
  return (
    <AdminDashboard
      authenticatedUserId={user.id}
      adminName={
        typeof metadataName === "string" && metadataName.trim()
          ? metadataName.trim()
          : user.email ?? "Admin"
      }
      adminEmail={user.email ?? null}
      initialSnapshot={initialSnapshot}
      initialTheme={initialTheme}
    />
  );
}
