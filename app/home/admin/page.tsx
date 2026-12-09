import { redirect } from "next/navigation";
import { getAdminDestination } from "@/lib/role-routing";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import AdminDashboard from "./AdminDashboard";

interface AdminHomeProps {
  searchParams: Promise<{
    id?: string | string[];
    created_at?: string | string[];
  }>;
}

export default async function AdminHome({ searchParams }: AdminHomeProps) {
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
    />
  );
}
