
import { createBrowserClient } from "@supabase/ssr";

/** @type {ReturnType<typeof createBrowserClient> | null} */
let browserClient = null;

function getBrowserClient() {
  if (browserClient) return browserClient;

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !supabaseKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Add both to your deployment environment and redeploy."
    );
  }

  browserClient = createBrowserClient(supabaseUrl, supabaseKey, {
    auth: {
      flowType: "pkce",
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
    },
  });

  return browserClient;
}

const proxyTarget =
  /** @type {ReturnType<typeof createBrowserClient>} */ ({});

export const supabase = new Proxy(proxyTarget, {
  get(_target, property) {
    const client = getBrowserClient();
    const value = Reflect.get(client, property, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});
