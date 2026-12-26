
import { createBrowserClient } from "@supabase/ssr";

/** @type {ReturnType<typeof createBrowserClient> | null} */
let browserClient = null;
let warnedMissingConfig = false;

function getMissingConfigError() {
  return new Error(
    "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Add both to your environment to connect Supabase."
  );
}

function createUnconfiguredBrowserClient() {
  if (!warnedMissingConfig) {
    warnedMissingConfig = true;
    console.warn(
      "[AI Studio] Supabase is not configured — running with an unconfigured client stub. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY to enable auth and realtime messaging."
    );
  }

  const noopSubscription = { unsubscribe: () => {} };
  const noopChannel = {
    on: () => noopChannel,
    subscribe: () => noopChannel,
    unsubscribe: async () => "ok",
    track: async () => "ok",
    untrack: async () => "ok",
    send: async () => "ok",
    presenceState: () => ({}),
  };

  return /** @type {ReturnType<typeof createBrowserClient>} */ ({
    auth: {
      onAuthStateChange: () => ({ data: { subscription: noopSubscription } }),
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => ({ data: { user: null }, error: null }),
      signInWithPassword: async () => ({
        data: { user: null, session: null },
        error: getMissingConfigError(),
      }),
      signUp: async () => ({
        data: { user: null, session: null },
        error: getMissingConfigError(),
      }),
      signInWithOAuth: async () => ({
        data: { provider: "google", url: null },
        error: getMissingConfigError(),
      }),
      signOut: async () => ({ error: null }),
      resetPasswordForEmail: async () => ({
        data: {},
        error: getMissingConfigError(),
      }),
      updateUser: async () => ({
        data: { user: null },
        error: getMissingConfigError(),
      }),
      exchangeCodeForSession: async () => ({
        data: { user: null, session: null },
        error: getMissingConfigError(),
      }),
    },
    channel: () => noopChannel,
    removeChannel: async () => "ok",
    rpc: async () => ({ data: null, error: getMissingConfigError() }),
    from: () => ({
      select: async () => ({ data: [], error: getMissingConfigError() }),
      insert: async () => ({ data: null, error: getMissingConfigError() }),
      update: async () => ({ data: null, error: getMissingConfigError() }),
      delete: async () => ({ data: null, error: getMissingConfigError() }),
    }),
    storage: {
      from: () => ({
        upload: async () => ({ data: null, error: getMissingConfigError() }),
        remove: async () => ({ data: null, error: getMissingConfigError() }),
        createSignedUrl: async () => ({ data: null, error: getMissingConfigError() }),
        createSignedUrls: async () => ({ data: null, error: getMissingConfigError() }),
      }),
    },
  });
}

function getBrowserClient() {
  if (browserClient) return browserClient;

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !supabaseKey) {
    browserClient = createUnconfiguredBrowserClient();
    return browserClient;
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
