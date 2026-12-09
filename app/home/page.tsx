import { Suspense } from "react";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { getMembers } from "@/lib/getMembers";
import ChatHomePage from "./HomePage";
import Loading from "./Loading";
import type { ChatTheme, ChatUser, ChatView } from "./chat.types";

interface HomeRouteProps {
  searchParams: Promise<{ view?: string | string[] }>;
}

function getErrorMessage(error: unknown): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }

  return String(error);
}

export default function HomePage({ searchParams }: HomeRouteProps) {
  return (
    <Suspense fallback={<HomeLoading />}>
      <AuthenticatedHome searchParams={searchParams} />
    </Suspense>
  );
}

function HomeLoading() {
  return (
    <main
      aria-busy="true"
      className="flex min-h-[100dvh] items-center justify-center bg-[#F8F7FC] text-[#191329] dark:bg-[#090714] dark:text-[#F5F3FF]"
    >
      <Loading label="Loading your conversations..." />
    </main>
  );
}

async function AuthenticatedHome({
  searchParams,
}: {
  searchParams: Promise<{ view?: string | string[] }>;
}) {
  const { view } = await searchParams;
  const initialView: ChatView =
    view === "settings"
      ? "settings"
      : view === "update"
        ? "update"
        : "conversation";

  const cookieStore = await cookies();
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) redirect("/");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("full_name, profile_image")
    .eq("user_id", user.id)
    .maybeSingle();

  if (profileError) {
    console.error("Could not load the current profile:", profileError);
  }

  let avatarUrl = profile?.profile_image ?? null;
  if (avatarUrl && !/^https?:\/\//i.test(avatarUrl)) {
    const { data: signedUrl, error: signedUrlError } = await supabase.storage
      .from("attachments")
      .createSignedUrl(avatarUrl, 60 * 60);
    if (signedUrlError) {
      console.error("Could not create the current profile image URL:", signedUrlError);
      avatarUrl = null;
    } else {
      avatarUrl = signedUrl.signedUrl;
    }
  }

  let members: Awaited<ReturnType<typeof getMembers>>["members"] = [];
  let groups: Awaited<ReturnType<typeof getMembers>>["groups"] = [];
  let membersError: string | null = null;

  try {
    const result = await getMembers(user.id);
    members = result.members;
    groups = result.groups;
  } catch (memberError) {
    console.error("Failed to load members and groups:", memberError);
    membersError = getErrorMessage(memberError);
  }

  const metadataName = user.user_metadata?.full_name;
  const currentUser: ChatUser = {
    id: user.id,
    name:
      profile?.full_name?.trim() ||
      (typeof metadataName === "string" && metadataName.trim()
        ? metadataName.trim()
        : user.email ?? "You"),
    email: user.email ?? null,
    avatarPath: profile?.profile_image ?? null,
    avatarUrl,
  };
  const initialTheme: ChatTheme =
    cookieStore.get("servenext-theme")?.value === "dark"
      ? "dark"
      : "light";

  return (
    <ChatHomePage
      authenticatedUserId={user.id}
      currentUser={currentUser}
      members={members}
      groups={groups}
      membersError={membersError}
      initialTheme={initialTheme}
      initialView={initialView}
    />
  );
}
