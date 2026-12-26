import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !supabaseKey) {
    console.warn(
      "[AI Studio] Supabase is not configured — server client returning unauthenticated stub. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY to enable auth."
    );
    const missingConfigError = {
      name: "AuthError",
      message:
        "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Add both to your environment to connect Supabase.",
      code: "CONFIG_MISSING",
      details: "",
      hint: "Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.",
    };
    return /** @type {ReturnType<typeof createServerClient>} */ ({
      auth: {
        getUser: async () => ({ data: { user: null }, error: null }),
        getSession: async () => ({ data: { session: null }, error: null }),
        exchangeCodeForSession: async () => ({
          data: { user: null, session: null },
          error: missingConfigError,
        }),
      },
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: missingConfigError }),
            eq: () => ({
              limit: async () => ({ data: [], error: missingConfigError }),
            }),
          }),
          order: () => ({
            limit: async () => ({ data: [], error: missingConfigError }),
          }),
        }),
        insert: async () => ({ data: null, error: missingConfigError }),
      }),
      rpc: async () => ({ data: null, error: missingConfigError }),
      storage: {
        from: () => ({
          createSignedUrl: async () => ({ data: null, error: missingConfigError }),
          createSignedUrls: async () => ({ data: null, error: missingConfigError }),
        }),
      },
    });
  }

  return createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },

      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Cookie updates may be unavailable in a Server Component.
          // Middleware can handle session refresh.
        }
      },
    },
  });
}
