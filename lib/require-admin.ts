import { redirect } from "next/navigation";
import { getRoleDestinationWithUserId } from "@/lib/role-routing";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export async function requireAdminUser(
  requestedId: string | undefined,
  routePath: string
) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    if (authError) {
      console.error("ServeNext admin session verification failed.", {
        code: authError.code,
        message: authError.message,
      });
    }
    redirect("/register");
  }

  const { data: roleRecord, error: roleError } = await supabase
    .from("roles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (roleError) {
    console.error("Unable to verify the ServeNext admin role.", {
      code: roleError.code,
      message: roleError.message,
    });
    redirect("/register?error=role_check");
  }

  const role = roleRecord?.role?.trim().toLowerCase();
  if (role !== "admin") {
    redirect(getRoleDestinationWithUserId(role, user.id) ?? "/");
  }

  if (requestedId !== user.id) {
    redirect(`${routePath}?id=${encodeURIComponent(user.id)}`);
  }

  return user;
}
