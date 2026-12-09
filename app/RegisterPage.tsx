"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Eye, EyeOff, LockKeyhole, MessageCircle } from "lucide-react";
import { supabase } from "@/lib/supabase-client.js";
import { getAdminDestination } from "@/lib/role-routing";

type AuthMode = "sign-in" | "sign-up";

function getSafeReturnPath(search: string): string {
  const requestedPath = new URLSearchParams(search).get("next");

  if (
    !requestedPath ||
    !requestedPath.startsWith("/") ||
    requestedPath.startsWith("//") ||
    requestedPath.includes("\\")
  ) {
    return "/home";
  }

  const destination = new URL(requestedPath, window.location.origin);
  if (destination.origin !== window.location.origin) return "/home";

  return `${destination.pathname}${destination.search}${destination.hash}`;
}

export default function RegisterPage() {
  const router = useRouter();
  const redirectStartedRef = useRef(false);
  const [mode, setMode] = useState<AuthMode>("sign-in");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);
  const [returnTo, setReturnTo] = useState("/home");

  const redirectTo = useCallback(
    (destination: string) => {
      if (redirectStartedRef.current) return;
      redirectStartedRef.current = true;
      router.replace(destination);
    },
    [router]
  );

  useEffect(() => {
    const destination = getSafeReturnPath(window.location.search);
    setReturnTo(destination);

    let active = true;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN") {
        redirectTo(getAdminDestination(session?.user) ?? destination);
      }
    });

    void supabase.auth.getSession().then(({ data: sessionData, error }) => {
      if (!active) return;
      if (error) {
        setIsError(true);
        setMessage("We couldn’t verify your session. Please try again.");
      } else if (sessionData.session) {
        redirectTo(
          getAdminDestination(sessionData.session.user) ?? destination
        );
      }
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [redirectTo]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setMessage("");
    setIsError(false);

    try {
      if (mode === "sign-in") {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        redirectTo(getAdminDestination(data.user) ?? returnTo);
        return;
      }

      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: { full_name: fullName.trim() },
          emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(returnTo)}`,
        },
      });
      if (error) throw error;

      if (data.session) {
        redirectTo(getAdminDestination(data.session.user) ?? returnTo);
        return;
      }

      setMessage("Check your email for a link to finish creating your account.");
    } catch (error) {
      setIsError(true);
      setMessage(
        error instanceof Error
          ? error.message
          : "We couldn’t complete that request. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleSignIn() {
    setLoading(true);
    setGoogleLoading(true);
    setMessage("");
    setIsError(false);

    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(returnTo)}`,
        },
      });
      if (error) throw error;
    } catch (error) {
      setIsError(true);
      setMessage(
        error instanceof Error
          ? error.message
          : "We couldn’t sign in with Google. Please try again."
      );
    } finally {
      setLoading(false);
      setGoogleLoading(false);
    }
  }

  return (
    <main className="flex min-h-[100svh] flex-col items-center justify-center gap-[22px] bg-[#F8F7FC] px-5 pb-5 pt-9 text-[#191329] dark:bg-[#090714] dark:text-[#F5F3FF] max-[480px]:justify-start max-[480px]:px-[14px] max-[480px]:pb-[18px] max-[480px]:pt-7">
      <section
        aria-labelledby="auth-title"
        className="w-full max-w-[440px] rounded-3xl border border-[#E8E2F0] bg-white p-[38px] shadow-[0_24px_70px_rgba(34,20,66,0.08)] dark:border-[#302844] dark:bg-[#151225] dark:shadow-black/20 max-[480px]:mt-[6vh] max-[480px]:rounded-[20px] max-[480px]:px-[22px] max-[480px]:py-7"
      >
        <Link
          aria-label="ServeNext home"
          className="inline-flex items-center gap-2.5 text-[17px] font-bold tracking-[-0.035em] text-[#191329] no-underline dark:text-[#F5F3FF]"
          href="/"
        >
          <span className="grid size-9 place-items-center rounded-xl bg-[#F1EDFA] text-[#7C3AED] dark:bg-[#201A35] dark:text-[#A78BFA]">
            <MessageCircle size={21} />
          </span>
          <span>ServeNext</span>
        </Link>

        <div className="mb-6 mt-[34px]">
          <span className="text-[10px] font-bold tracking-[0.13em] text-[#7C3AED] dark:text-[#A78BFA]">
            YOUR SPACE, YOUR PEOPLE
          </span>
          <h1 className="mb-[7px] mt-[9px] text-[clamp(26px,6vw,32px)] font-bold leading-[1.15] tracking-[-0.045em]" id="auth-title">
            {mode === "sign-in" ? "Welcome back" : "Create your account"}
          </h1>
          <p className="text-sm leading-[1.6] text-[#706B80] dark:text-[#AAA3BB]">
            {mode === "sign-in"
              ? "Sign in to pick up where you left off."
              : "A few details and you’re ready to get started."}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-[13px] bg-[#F1EDFA] p-1 dark:bg-[#201A35]">
          <button
            className={`min-h-10 rounded-[10px] text-[13px] font-semibold transition-colors duration-150 ${
              mode === "sign-in"
                ? "bg-white text-[#191329] shadow-[0_1px_5px_rgba(28,17,51,0.1)] dark:bg-[#151225] dark:text-[#F5F3FF]"
                : "bg-transparent text-[#706B80] hover:text-[#191329] dark:text-[#AAA3BB] dark:hover:text-[#F5F3FF]"
            }`}
            onClick={() => {
              setMode("sign-in");
              setMessage("");
            }}
            type="button"
          >
            Sign in
          </button>
          <button
            className={`min-h-10 rounded-[10px] text-[13px] font-semibold transition-colors duration-150 ${
              mode === "sign-up"
                ? "bg-white text-[#191329] shadow-[0_1px_5px_rgba(28,17,51,0.1)] dark:bg-[#151225] dark:text-[#F5F3FF]"
                : "bg-transparent text-[#706B80] hover:text-[#191329] dark:text-[#AAA3BB] dark:hover:text-[#F5F3FF]"
            }`}
            onClick={() => {
              setMode("sign-up");
              setMessage("");
            }}
            type="button"
          >
            Create account
          </button>
        </div>

        <div className="mt-5 grid gap-[17px]">
          <button
            className="flex min-h-12 w-full items-center justify-center gap-2.5 rounded-xl border border-[#E8E2F0] bg-white text-[13px] font-semibold text-[#191329] transition-colors duration-150 hover:border-[#7C3AED] hover:bg-[#F1EDFA] disabled:cursor-wait disabled:opacity-70 dark:border-[#302844] dark:bg-[#151225] dark:text-[#F5F3FF] dark:hover:border-[#A78BFA] dark:hover:bg-[#201A35]"
            disabled={loading}
            onClick={handleGoogleSignIn}
            type="button"
          >
            {googleLoading ? (
              <span aria-hidden="true" className="size-[15px] animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-[spin_1.5s_linear_infinite]" />
            ) : (
              <svg aria-hidden="true" height="18" viewBox="0 0 48 48" width="18">
                <path
                  d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11c-.5 2.5-2 4.6-4.2 6v5h6.8c4-3.7 6-9.1 6-14.7z"
                  fill="#4285F4"
                />
                <path
                  d="M24 44c5.4 0 10-1.8 13.3-4.8l-6.8-5.3c-1.8 1.2-4 1.9-6.5 1.9-5 0-9.2-3.4-10.7-8H6.3v5.5C9.6 39.6 16.3 44 24 44z"
                  fill="#34A853"
                />
                <path
                  d="M13.3 27.8c-.4-1.2-.7-2.5-.7-3.8s.3-2.6.7-3.8v-5.5H6.3C4.8 17.6 4 20.7 4 24s.8 6.4 2.3 9.3l7-5.5z"
                  fill="#FBBC05"
                />
                <path
                  d="M24 12.4c2.9 0 5.4 1 7.4 2.9l5.8-5.8C33.9 6.3 29.4 4 24 4 16.3 4 9.6 8.4 6.3 14.7l7 5.5c1.5-4.5 5.7-7.8 10.7-7.8z"
                  fill="#EA4335"
                />
              </svg>
            )}
            {googleLoading ? "Connecting to Google..." : "Continue with Google"}
          </button>
          <div className="flex items-center gap-3 text-[11px] text-[#706B80] dark:text-[#AAA3BB] before:h-px before:flex-1 before:bg-[#E8E2F0] before:content-[''] after:h-px after:flex-1 after:bg-[#E8E2F0] after:content-[''] dark:before:bg-[#302844] dark:after:bg-[#302844]">
            <span>or continue with email</span>
          </div>
        </div>

        <form className="grid gap-[17px]" onSubmit={handleSubmit}>
          <label className="grid gap-2 text-xs font-semibold text-[#191329] dark:text-[#F5F3FF]">
            <span>Email address</span>
            <input
              autoComplete="email"
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              required
              className="min-h-12 w-full rounded-xl border border-[#E8E2F0] bg-white px-[14px] text-sm font-normal text-[#191329] outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-[#706B80]/75 focus:border-[#7C3AED] focus:ring-4 focus:ring-[#7C3AED]/15 dark:border-[#302844] dark:bg-[#151225] dark:text-[#F5F3FF] dark:placeholder:text-[#AAA3BB] dark:focus:border-[#A78BFA] dark:focus:ring-[#A78BFA]/15"
              type="email"
              value={email}
            />
          </label>

          <label className="grid gap-2 text-xs font-semibold text-[#191329] dark:text-[#F5F3FF]">
            <span>Password</span>
            <span className="relative block">
              <input
                autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
                className="min-h-12 w-full rounded-xl border border-[#E8E2F0] bg-white py-0 pl-[14px] pr-12 text-sm font-normal text-[#191329] outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-[#706B80]/75 focus:border-[#7C3AED] focus:ring-4 focus:ring-[#7C3AED]/15 dark:border-[#302844] dark:bg-[#151225] dark:text-[#F5F3FF] dark:placeholder:text-[#AAA3BB] dark:focus:border-[#A78BFA] dark:focus:ring-[#A78BFA]/15"
                minLength={8}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="At least 8 characters"
                required
                type={showPassword ? "text" : "password"}
                value={password}
              />
              <button
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-[9px] top-1/2 grid size-[34px] -translate-y-1/2 place-items-center rounded-lg bg-transparent text-[#706B80] transition-colors hover:bg-[#F1EDFA] hover:text-[#191329] dark:text-[#AAA3BB] dark:hover:bg-[#201A35] dark:hover:text-[#F5F3FF]"
                onClick={() => setShowPassword((visible) => !visible)}
                type="button"
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </span>
          </label>

          {mode === "sign-in" && (
            <div className="-mt-1.5 flex justify-end">
              <Link className="text-xs font-semibold text-[#7C3AED] hover:underline dark:text-[#A78BFA]" href="/forgetpassword">
                Forgot password?
              </Link>
            </div>
          )}

          {message && (
            <p
              aria-live="polite"
              className={`m-0 rounded-[10px] border px-3 py-[11px] text-xs leading-5 ${
                isError
                  ? "border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-[#321A29] dark:text-red-300"
                  : "border-[#E8E2F0] bg-[#F1EDFA] text-[#191329] dark:border-[#302844] dark:bg-[#201A35] dark:text-[#F5F3FF]"
              }`}
              role={isError ? "alert" : "status"}
            >
              {message}
            </p>
          )}

          <button
            className="flex min-h-[50px] items-center justify-center gap-2 rounded-xl bg-[#7C3AED] text-sm font-bold text-white transition-[background-color,transform,opacity] duration-150 hover:-translate-y-px hover:bg-[#6D28D9] disabled:cursor-wait disabled:opacity-75 dark:bg-[#A78BFA] dark:text-[#1B1530] dark:hover:bg-[#8B5CF6]"
            disabled={loading}
            type="submit"
          >
            {loading ? (
              <>
                <span aria-hidden="true" className="size-[15px] animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-[spin_1.5s_linear_infinite]" />
                {mode === "sign-in" ? "Signing in..." : "Creating account..."}
              </>
            ) : (
              <>
                {mode === "sign-in" ? "Sign in" : "Create account"}
                <ArrowRight aria-hidden="true" size={18} />
              </>
            )}
          </button>
        </form>

        <p className="mt-[23px] flex items-center justify-center gap-[7px] text-center text-[11px] text-[#706B80] dark:text-[#AAA3BB]">
          <LockKeyhole aria-hidden="true" size={15} />
          Your account is protected with secure authentication.
        </p>
      </section>

      <p className="m-0 text-xs text-[#706B80] dark:text-[#AAA3BB]">
        A little more connected, every day.
      </p>
    </main>
  );
}
