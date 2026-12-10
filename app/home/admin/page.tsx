import { Suspense } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getAdminDestination } from "@/lib/role-routing";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import AdminDashboard from "./AdminDashboard";
import Loading from "../Loading";
import type { AdminDashboardSnapshot } from "@/lib/admin-message-service";
import type { ChatTheme } from "../chat.types";

interface AdminHomeProps {
  searchParams: Promise<{
    id?: string | string[];
    created_at?: string | string[];
  }>;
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
      .select("id,content,created_at", { count: "exact" })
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

  return {
    registeredUsers,
    onlineUsers,
    offlineUsers: Math.max(0, registeredUsers - onlineUsers),
    groups: groupsResult.count ?? 0,
    groupMemberships: membershipsResult.count ?? 0,
    announcements: announcementsResult.count ?? 0,
    readReceipts,
    unreadReceipts: (receiptsResult.data ?? []).length - readReceipts,
    recentAnnouncements: announcementsResult.data ?? [],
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
