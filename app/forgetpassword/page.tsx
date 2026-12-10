"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { ArrowRight, LockKeyhole } from "lucide-react";
import { supabase } from "@/lib/supabase-client.js";

export default function ForgetPasswordPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [canReset, setCanReset] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);

  useEffect(() => {
    let active = true;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (active && event === "PASSWORD_RECOVERY" && session) setCanReset(true);
    });

    void supabase.auth.getSession().then(({ data: sessionData }) => {
      if (active && sessionData.session) setCanReset(true);
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  async function handleRequestReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setMessage("");
    setIsError(false);

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/forgetpassword`,
      });
      if (error) throw error;
      setMessage("If an account exists for that email, a password reset link is on its way.");
    } catch (error) {
      setIsError(true);
      setMessage(
        error instanceof Error
          ? error.message
          : "We couldn’t send the reset link. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleUpdatePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setIsError(false);
    if (password !== confirmPassword) {
      setIsError(true);
      setMessage("Those passwords don’t match.");
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setMessage("Your password has been updated. Taking you to sign in...");
      window.setTimeout(() => router.replace("/"), 900);
    } catch (error) {
      setIsError(true);
      setMessage(
        error instanceof Error
          ? error.message
          : "We couldn’t update your password. Please try again."
      );
    } finally {
      setLoading(false);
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
          <Image
            src="/servenext-logo.png"
            alt=""
            width={40}
            height={40}
            className="size-10 rounded-xl object-cover"
          />
          <span>ServeNext</span>
        </Link>
        <div className="mb-6 mt-[34px]">
          <span className="text-[10px] font-bold tracking-[0.13em] text-[#7C3AED] dark:text-[#A78BFA]">
            ACCOUNT RECOVERY
          </span>
          <h1 className="mb-[7px] mt-[9px] text-[clamp(26px,6vw,32px)] font-bold leading-[1.15] tracking-[-0.045em]" id="auth-title">
            {canReset ? "Choose a new password" : "Forgot your password?"}
          </h1>
          <p className="text-sm leading-[1.6] text-[#706B80] dark:text-[#AAA3BB]">
            {canReset
              ? "Create a new password to secure your account."
              : "Enter your email and we’ll send you a secure reset link."}
          </p>
        </div>

        <form
          className="mt-[23px] grid gap-[17px]"
          onSubmit={canReset ? handleUpdatePassword : handleRequestReset}
        >
          {!canReset ? (
            <label className="grid gap-2 text-xs font-semibold text-[#191329] dark:text-[#F5F3FF]">
              <span>Email address</span>
              <input
                autoComplete="email"
                className="min-h-12 w-full rounded-xl border border-[#E8E2F0] bg-white px-[14px] text-sm font-normal text-[#191329] outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-[#706B80]/75 focus:border-[#7C3AED] focus:ring-4 focus:ring-[#7C3AED]/15 dark:border-[#302844] dark:bg-[#151225] dark:text-[#F5F3FF] dark:placeholder:text-[#AAA3BB] dark:focus:border-[#A78BFA] dark:focus:ring-[#A78BFA]/15"
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                required
                type="email"
                value={email}
              />
            </label>
          ) : (
            <>
              <label className="grid gap-2 text-xs font-semibold text-[#191329] dark:text-[#F5F3FF]">
                <span>New password</span>
                <input
                  autoComplete="new-password"
                  className="min-h-12 w-full rounded-xl border border-[#E8E2F0] bg-white px-[14px] text-sm font-normal text-[#191329] outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-[#706B80]/75 focus:border-[#7C3AED] focus:ring-4 focus:ring-[#7C3AED]/15 dark:border-[#302844] dark:bg-[#151225] dark:text-[#F5F3FF] dark:placeholder:text-[#AAA3BB] dark:focus:border-[#A78BFA] dark:focus:ring-[#A78BFA]/15"
                  minLength={8}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="At least 8 characters"
                  required
                  type="password"
                  value={password}
                />
              </label>
              <label className="grid gap-2 text-xs font-semibold text-[#191329] dark:text-[#F5F3FF]">
                <span>Confirm new password</span>
                <input
                  autoComplete="new-password"
                  className="min-h-12 w-full rounded-xl border border-[#E8E2F0] bg-white px-[14px] text-sm font-normal text-[#191329] outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-[#706B80]/75 focus:border-[#7C3AED] focus:ring-4 focus:ring-[#7C3AED]/15 dark:border-[#302844] dark:bg-[#151225] dark:text-[#F5F3FF] dark:placeholder:text-[#AAA3BB] dark:focus:border-[#A78BFA] dark:focus:ring-[#A78BFA]/15"
                  minLength={8}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="Enter your new password again"
                  required
                  type="password"
                  value={confirmPassword}
                />
              </label>
            </>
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
                {canReset ? "Updating password..." : "Sending link..."}
              </>
            ) : (
              <>
                {canReset ? "Update password" : "Send reset link"}
                <ArrowRight aria-hidden="true" size={18} />
              </>
            )}
          </button>
        </form>

        <Link className="mt-[18px] inline-block text-xs font-semibold text-[#7C3AED] hover:underline dark:text-[#A78BFA]" href="/">
          Back to sign in
        </Link>
        <p className="mt-[23px] flex items-center justify-center gap-[7px] text-center text-[11px] text-[#706B80] dark:text-[#AAA3BB]">
          <LockKeyhole aria-hidden="true" size={15} />
          Password reset links are sent securely by Supabase.
        </p>
      </section>
      <p className="m-0 text-xs text-[#706B80] dark:text-[#AAA3BB]">
        A little more connected, every day.
      </p>
    </main>
  );
}
