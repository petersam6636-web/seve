"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, LoaderCircle, RotateCw, Users } from "lucide-react";

const userIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type LinkStatus =
  | "loading"
  | "linked"
  | "already-linked"
  | "self"
  | "invalid"
  | "error";

type AcceptLinkStatus = Exclude<LinkStatus, "loading"> | "unauthorized";

type AcceptLinkError = {
  operation: string;
  code: string | null;
  message: string;
  hint?: string | null;
};

type AcceptLinkResponse = {
  status: AcceptLinkStatus;
  errors?: AcceptLinkError[];
  ids?: {
    user_id: string;
    link_user_id: string;
  };
};

function isAcceptLinkError(value: unknown): value is AcceptLinkError {
  return (
    typeof value === "object" &&
    value !== null &&
    "operation" in value &&
    typeof value.operation === "string" &&
    "code" in value &&
    (typeof value.code === "string" || value.code === null) &&
    "message" in value &&
    typeof value.message === "string" &&
    (!("hint" in value) ||
      typeof value.hint === "string" ||
      value.hint === null)
  );
}

function isAcceptLinkResponse(value: unknown): value is AcceptLinkResponse {
  if (typeof value !== "object" || value === null || !("status" in value)) {
    return false;
  }

  const validStatus =
    value.status === "linked" ||
    value.status === "already-linked" ||
    value.status === "self" ||
    value.status === "invalid" ||
    value.status === "error" ||
    value.status === "unauthorized";
  const validIds =
    !("ids" in value) ||
    (typeof value.ids === "object" &&
      value.ids !== null &&
      "user_id" in value.ids &&
      typeof value.ids.user_id === "string" &&
      "link_user_id" in value.ids &&
      typeof value.ids.link_user_id === "string");

  return (
    validStatus &&
    validIds &&
    (!("errors" in value) ||
      (Array.isArray(value.errors) && value.errors.every(isAcceptLinkError)))
  );
}

export default function LinkFlow({ ownerId }: { ownerId: string | null }) {
  const router = useRouter();
  const requestKeyRef = useRef<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [errorDetails, setErrorDetails] = useState<string | null>(null);
  const [status, setStatus] = useState<LinkStatus>(
    ownerId && userIdPattern.test(ownerId) ? "loading" : "invalid"
  );

  useEffect(() => {
    if (!ownerId || !userIdPattern.test(ownerId)) {
      setStatus("invalid");
      return;
    }

    const requestKey = `${ownerId}:${attempt}`;
    if (requestKeyRef.current === requestKey) return;
    requestKeyRef.current = requestKey;

    const acceptLink = async () => {
      try {
        const response = await fetch("/api/links/accept", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ownerId }),
        });
        const result: unknown = await response.json();

        if (response.status === 401) {
          const nextPath = `/link?id=${encodeURIComponent(ownerId)}`;
          router.replace(`/?next=${encodeURIComponent(nextPath)}`);
          return;
        }

        if (!isAcceptLinkResponse(result)) {
          setStatus("error");
          return;
        }

        if (result.status === "unauthorized") {
          const nextPath = `/link?id=${encodeURIComponent(ownerId)}`;
          router.replace(`/?next=${encodeURIComponent(nextPath)}`);
          return;
        }

        if (result.status === "invalid") {
          setStatus("invalid");
          return;
        }

        if (!response.ok || result.status === "error") {
          const issues = result.errors ?? [];
          const issueDetails = issues.map(
            (issue) =>
              `${issue.operation} (${issue.code ?? "unknown"}): ${issue.message}${
                issue.hint ? ` Hint: ${issue.hint}` : ""
              }`
          );
          const idDetails = result.ids
            ? [
                `user_id (QR owner): ${result.ids.user_id}`,
                `link_user_id (signed-in user): ${result.ids.link_user_id}`,
              ]
            : [];
          setErrorDetails(
            [...idDetails, ...issueDetails].join("\n") || null
          );
          setStatus("error");
          return;
        }

        setErrorDetails(null);
        setStatus(result.status);
      } catch (error) {
        console.error("Failed to complete the member link:", error);
        setErrorDetails(
          error instanceof Error ? error.message : "Unexpected network error."
        );
        setStatus("error");
      }
    };

    void acceptLink();
  }, [attempt, ownerId, router]);

  useEffect(() => {
    if (status !== "linked" && status !== "already-linked") return;

    const timeout = window.setTimeout(() => {
      router.replace("/home");
    }, 3000);

    return () => window.clearTimeout(timeout);
  }, [router, status]);

  const isComplete = status === "linked" || status === "already-linked";
  const title =
    status === "linked"
      ? "Account linked"
      : status === "already-linked"
        ? "Already linked"
        : status === "self"
          ? "This is your own link"
          : status === "invalid"
            ? "Invalid member link"
            : status === "error"
              ? "Could not link this account"
              : "Linking your account";
  const message =
    status === "linked"
      ? "You’re connected. You’ll be taken to your members in a few seconds."
      : status === "already-linked"
        ? "You’re already connected. Returning to your members in a few seconds."
        : status === "self"
          ? "Share your QR code with another person to add them to your members."
          : status === "invalid"
            ? "This link is invalid. Ask the account owner to share a new QR code."
            : status === "error"
              ? errorDetails ?? "We couldn’t create this member link. Please try again."
              : "Please wait while we connect you with this account.";

  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-[#F8F7FC] px-5 text-[#191329] dark:bg-[#090714] dark:text-[#F5F3FF]">
      <section
        aria-live="polite"
        className="w-full max-w-md rounded-3xl border border-[#E8E2F0] bg-white p-8 text-center shadow-xl dark:border-[#302844] dark:bg-[#151225]"
      >
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-100 text-violet-700 dark:bg-[#201A35] dark:text-violet-300">
          {isComplete ? (
            <CheckCircle2 size={28} />
          ) : status === "loading" ? (
            <LoaderCircle className="animate-spin" size={28} />
          ) : (
            <Users size={28} />
          )}
        </div>

        <h1 className="text-xl font-bold">{title}</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600 dark:text-[#AAA3BB]">
          {message}
        </p>
        {status === "error" && errorDetails && (
          <pre
            className="mt-4 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-red-50 p-3 text-left text-xs text-red-800 dark:bg-red-950/40 dark:text-red-200"
            role="alert"
          >
            {errorDetails}
          </pre>
        )}

        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          {status === "error" && (
            <button
              type="button"
              onClick={() => {
                requestKeyRef.current = null;
                setErrorDetails(null);
                setStatus("loading");
                setAttempt((currentAttempt) => currentAttempt + 1);
              }}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-[#302844] dark:text-[#F5F3FF] dark:hover:bg-[#201A35]"
            >
              <RotateCw size={17} />
              Try again
            </button>
          )}

          <a
            href="/home"
            className="inline-flex items-center justify-center rounded-xl bg-violet-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-violet-700"
          >
            Go to chat
          </a>
        </div>
      </section>
    </main>
  );
}
