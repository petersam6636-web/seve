import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { getAdminDestination } from "@/lib/role-routing";

export async function GET(request: Request) {
  const { origin, searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const requestedNext = searchParams.get("next");
  const nextPath =
    requestedNext?.startsWith("/") &&
    !requestedNext.startsWith("//") &&
    !requestedNext.includes("\\")
      ? requestedNext
      : "/home";

  if (code) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) {
        console.error("Could not verify the authenticated user after callback.", {
          code: userError.code,
          message: userError.message,
        });
      }

      return NextResponse.redirect(
        new URL(getAdminDestination(user) ?? nextPath, origin)
      );
    }
  }

  const fallback = new URL("/", origin);
  fallback.searchParams.set("error", "auth_callback");
  return NextResponse.redirect(fallback);
}
