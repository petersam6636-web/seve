
"use client";

import {
  ArrowLeft,
  ArrowUpRight,
  Plus,
  RefreshCw,
  Sparkles,
  Video,
} from "lucide-react";

export type StatusAttachment = {
  kind: "media" | "music" | "style";
  bucket?: string;
  path?: string;
  name?: string;
  type?: string;
  size?: number;
  background?: string;
  signedUrl?: string;
};

export type StatusItem = {
  id: string;
  user_id: string;
  attachments: StatusAttachment[];
  content: string | null;
  created_at: string;
  expire_at: string;
};

export type StatusGroup = {
  user_id: string;
  full_name: string;
  avatar_url: string | null;
  statuses: StatusItem[];
  hasUnseen: boolean;
};

export type StatusPerson = {
  user_id: string;
  full_name: string;
  avatar_url: string | null;
};

type StatusHomeProps = {
  currentUser: StatusPerson;
  groups: StatusGroup[];
  loading: boolean;
  isDark: boolean;
  onBack?: () => void;
  onAddStatus: () => void;
  onOpenStatus: (userId: string) => void;
  onRefresh: () => void;
};

function getInitial(name: string) {
  return name.trim().charAt(0).toUpperCase() || "U";
}

function relativeTime(dateString: string) {
  const difference = Math.max(
    0,
    Date.now() - new Date(dateString).getTime()
  );

  const minutes = Math.floor(difference / 60_000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days === 1) return "Yesterday";

  return `${days}d ago`;
}

function Avatar({
  name,
  image,
  isDark,
  size = "normal",
}: {
  name: string;
  image: string | null;
  isDark: boolean;
  size?: "normal" | "large";
}) {
  const dimension =
    size === "large"
      ? "h-[76px] w-[76px]"
      : "h-[58px] w-[58px]";

  return (
    <div
      className={`relative ${dimension} flex shrink-0 items-center justify-center overflow-hidden rounded-full text-lg font-bold ${
        isDark
          ? "bg-gradient-to-br from-[#7C3AED]/40 to-[#201A35] text-white"
          : "bg-gradient-to-br from-[#DDD6FE] to-[#C4B5FD] text-[#4C1D95]"
      }`}
    >
      {image ? (
        <img
          src={image}
          alt={name}
          className="h-full w-full object-cover"
        />
      ) : (
        getInitial(name)
      )}
    </div>
  );
}

function getLatestStatus(group: StatusGroup) {
  return group.statuses[group.statuses.length - 1];
}

export default function StatusHome({
  currentUser,
  groups,
  loading,
  isDark,
  onBack,
  onAddStatus,
  onOpenStatus,
  onRefresh,
}: StatusHomeProps) {
  const ownGroup = groups.find(
    (group) => group.user_id === currentUser.user_id
  );
  const ownHasStatus = Boolean(ownGroup?.statuses.length);
  const latestOwnStatus =
    ownHasStatus && ownGroup ? getLatestStatus(ownGroup) : null;
  const latestOwnMedia = latestOwnStatus?.attachments.find(
    (attachment) => attachment.kind === "media"
  );
  const members = groups
    .filter(
      (group) =>
        group.user_id !== currentUser.user_id &&
        group.statuses.length > 0
    )
    .sort((a, b) => {
      const first = getLatestStatus(a);
      const second = getLatestStatus(b);

      return (
        new Date(second.created_at).getTime() -
        new Date(first.created_at).getTime()
      );
    });

  return (
    <section
      className={`min-h-full w-full ${
        isDark
          ? "bg-[#090714] text-[#F5F3FF]"
          : "bg-[#F8F7FC] text-[#191329]"
      }`}
    >
      <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        {/* Page heading */}
        <div className="mb-7 flex items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Back to conversations"
                className={`flex size-10 shrink-0 items-center justify-center rounded-xl border transition ${
                  isDark
                    ? "border-white/[0.08] text-slate-300 hover:bg-white/[0.06]"
                    : "border-[#E8E2F0] text-[#7C3AED] hover:bg-[#F1EDFA]"
                }`}
              >
                <ArrowLeft size={19} />
              </button>
            )}
            <div className="min-w-0">
            <div className="mb-2 flex items-center gap-2">
              <Sparkles
                size={15}
                className="text-[#A78BFA]"
              />

              <span className={`text-[10px] font-bold uppercase tracking-[0.24em] ${isDark ? "text-[#C4B5FD]" : "text-[#6D28D9]"}`}>
                Your moments
              </span>
            </div>

            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
              Status
            </h1>

            <p className={`mt-1 text-sm ${isDark ? "text-slate-500" : "text-[#706B80]"}`}>
              Share moments. Stay connected.
            </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            aria-label="Refresh statuses"
            className={`flex h-11 w-11 items-center justify-center rounded-2xl border transition hover:border-[#A78BFA]/30 hover:bg-[#7C3AED]/10 hover:text-[#7C3AED] disabled:opacity-40 ${
              isDark
                ? "border-white/[0.08] bg-white/[0.035] text-slate-400"
                : "border-[#E8E2F0] bg-white text-[#706B80]"
            }`}
          >
            <RefreshCw
              size={17}
              className={loading ? "animate-spin" : ""}
            />
          </button>
        </div>

        {/* Your own status */}
        <div className={`mb-8 overflow-hidden rounded-[28px] border p-5 sm:p-6 ${
          isDark
            ? "border-[#302844] bg-gradient-to-br from-[#201A35] via-[#151225] to-[#090714]"
            : "border-[#E8E2F0] bg-white shadow-sm"
        }`}>
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-4">
              <button
                type="button"
                onClick={() =>
                  ownHasStatus
                    ? onOpenStatus(currentUser.user_id)
                    : onAddStatus()
                }
                aria-label={ownHasStatus ? "Open your status" : "Add your first status"}
                className="relative shrink-0 rounded-full p-[3px] transition hover:scale-105"
                style={{
                  background: ownHasStatus
                    ? "conic-gradient(from 180deg, #7C3AED, #C084FC, #A78BFA, #7C3AED)"
                    : isDark
                      ? "linear-gradient(135deg, #7C3AED, #201A35)"
                      : "linear-gradient(135deg, #E9DDFB, #C4B5FD)",
                }}
              >
                <div className={`rounded-full p-[3px] ${
                  isDark ? "bg-[#151225]" : "bg-white"
                }`}>
                  <Avatar
                    name={currentUser.full_name}
                    image={currentUser.avatar_url}
                    isDark={isDark}
                    size="large"
                  />
                </div>

                {!ownHasStatus && (
                  <span className={`absolute bottom-0 right-0 flex h-7 w-7 items-center justify-center rounded-full border-[3px] bg-[#7C3AED] text-white ${
                    isDark ? "border-[#151225]" : "border-white"
                  }`}>
                    <Plus size={16} strokeWidth={3} />
                  </span>
                )}
              </button>

              <div className="min-w-0">
                <span className={`text-[10px] font-bold uppercase tracking-[0.18em] ${
                  isDark ? "text-[#C4B5FD]" : "text-[#6D28D9]"
                }`}>
                  Your status
                </span>

                <h2 className={`mt-1 truncate text-lg font-bold ${
                  isDark ? "text-white" : "text-[#191329]"
                }`}>
                  {currentUser.full_name}
                </h2>

                <p className={`mt-1 text-xs ${
                  isDark ? "text-[#AAA3BB]" : "text-[#706B80]"
                }`}>
                  {ownHasStatus
                    ? `${ownGroup?.statuses.length ?? 0} active updates`
                    : "Share your first moment"}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onAddStatus}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#7C3AED] px-5 text-sm font-bold text-white shadow-lg shadow-purple-500/15 transition hover:bg-[#6D28D9] sm:w-auto"
            >
              <Plus size={18} />
              Add status
            </button>
          </div>

          {ownHasStatus && ownGroup && latestOwnStatus && (
            <button
              type="button"
              onClick={() => onOpenStatus(currentUser.user_id)}
              className={`mt-5 flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition ${
                isDark
                  ? "border-[#302844] bg-[#090714]/70 hover:bg-[#201A35]"
                  : "border-[#E8E2F0] bg-[#F8F7FC] hover:bg-[#F1EDFA]"
              }`}
            >
              <div className="min-w-0 flex-1">
                <p className={`text-[10px] font-bold uppercase tracking-wide ${
                  isDark ? "text-[#C4B5FD]" : "text-[#6D28D9]"
                }`}>
                  Latest status · {relativeTime(latestOwnStatus.created_at)}
                </p>
                <p className={`mt-1 line-clamp-2 text-sm ${
                  isDark ? "text-[#F5F3FF]" : "text-[#191329]"
                }`}>
                  {latestOwnStatus.content?.trim() ||
                    (latestOwnMedia?.type?.startsWith("video/")
                      ? "Video status"
                      : latestOwnMedia
                        ? "Photo status"
                        : "Status update")}
                </p>
              </div>
              {latestOwnMedia?.signedUrl &&
                (latestOwnMedia.type?.startsWith("video/") ? (
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-[#7C3AED]/10 text-[#7C3AED] dark:text-[#C4B5FD]">
                    <Video size={20} />
                  </span>
                ) : (
                  <img
                    src={latestOwnMedia.signedUrl}
                    alt=""
                    className="size-12 shrink-0 rounded-xl object-cover"
                  />
                ))}
            </button>
          )}

          <div className={`mt-5 border-t pt-4 ${
            isDark ? "border-[#302844]" : "border-[#E8E2F0]"
          }`}>
            <p className={`text-xs leading-5 ${
              isDark ? "text-[#AAA3BB]" : "text-[#706B80]"
            }`}>
              Add photos, videos or a text update. Choose how
              long your moment stays available.
            </p>
          </div>
        </div>

        {/* Members heading */}
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className={`text-lg font-bold ${
              isDark ? "text-white" : "text-[#191329]"
            }`}>
              Recent updates
            </h2>

            <p className={`mt-1 text-xs ${
              isDark ? "text-[#AAA3BB]" : "text-[#706B80]"
            }`}>
              Status updates from your linked members
            </p>
          </div>

          <span className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold ${
            isDark
              ? "border-[#302844] bg-white/[0.03] text-[#AAA3BB]"
              : "border-[#E8E2F0] bg-white text-[#706B80]"
          }`}>
            {members.length} {members.length === 1 ? "person" : "people"}
          </span>
        </div>

        {/* Members grid */}
        {loading && groups.length === 0 ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                key={index}
                className={`h-32 animate-pulse rounded-3xl border ${
                  isDark
                    ? "border-white/[0.05] bg-white/[0.025]"
                    : "border-[#E8E2F0] bg-white"
                }`}
              />
            ))}
          </div>
        ) : members.length === 0 ? (
          <div className={`rounded-[28px] border border-dashed px-5 py-12 text-center ${
            isDark
              ? "border-[#302844] bg-white/[0.015]"
              : "border-[#D8CDEA] bg-white"
          }`}>
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#7C3AED]/10 text-[#7C3AED] dark:text-[#A78BFA]">
              <Sparkles size={25} />
            </div>

            <h3 className={`mt-4 text-base font-bold ${
              isDark ? "text-white" : "text-[#191329]"
            }`}>
              No updates yet
            </h3>

            <p className={`mx-auto mt-2 max-w-xs text-sm leading-6 ${
              isDark ? "text-[#AAA3BB]" : "text-[#706B80]"
            }`}>
              When your linked members share new moments,
              their updates will appear here.
            </p>

            <button
              type="button"
              onClick={onRefresh}
              className={`mt-5 inline-flex items-center gap-2 text-sm font-semibold transition ${
                isDark
                  ? "text-[#A78BFA] hover:text-[#C4B5FD]"
                  : "text-[#7C3AED] hover:text-[#6D28D9]"
              }`}
            >
              Check again
              <ArrowUpRight size={15} />
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {members.map((group) => {
              const latest = getLatestStatus(group);
              const latestMedia = latest.attachments.find(
                (attachment) => attachment.kind === "media"
              );

              return (
                <button
                  key={group.user_id}
                  type="button"
                  onClick={() => onOpenStatus(group.user_id)}
                  aria-label={`View ${group.full_name}'s status`}
                  className={`group flex min-h-[190px] flex-col items-start justify-between overflow-hidden rounded-[26px] border p-4 text-left transition duration-300 hover:-translate-y-1 hover:border-[#A78BFA]/30 hover:shadow-xl sm:p-5 ${
                    isDark
                      ? "border-[#302844] bg-[#151225] hover:bg-[#201A35] hover:shadow-purple-950/20"
                      : "border-[#E8E2F0] bg-white shadow-sm hover:bg-[#FCFAFF] hover:shadow-purple-950/10"
                  }`}
                >
                  <div className="flex w-full items-start justify-between">
                    <div
                      className="rounded-full p-[3px]"
                      style={{
                        background: group.hasUnseen
                          ? "conic-gradient(from 180deg, #7C3AED, #C084FC, #A78BFA, #7C3AED)"
                          : "conic-gradient(#302844, #55466F, #302844)",
                      }}
                    >
                      <div className={`rounded-full p-[3px] ${
                        isDark ? "bg-[#151225]" : "bg-white"
                      }`}>
                        <Avatar
                          name={group.full_name}
                          image={group.avatar_url}
                          isDark={isDark}
                        />
                      </div>
                    </div>

                    <span className={`mt-1 h-2 w-2 rounded-full ${
                      group.hasUnseen
                        ? "bg-[#A78BFA] shadow-[0_0_10px_rgba(167,139,250,0.8)]"
                        : isDark
                          ? "bg-slate-700"
                          : "bg-[#D8CDEA]"
                    }`} />
                  </div>

                  <div className="w-full">
                    <h3 className={`truncate text-sm font-bold ${
                      isDark ? "text-white" : "text-[#191329]"
                    }`}>
                      {group.full_name}
                    </h3>

                    <div className="mt-1 flex items-center justify-between gap-2">
                      <span className={`text-[11px] ${
                        isDark ? "text-slate-500" : "text-[#706B80]"
                      }`}>
                        {relativeTime(latest.created_at)}
                      </span>

                      <span className={`text-[10px] ${
                        isDark ? "text-slate-500" : "text-[#706B80]"
                      }`}>
                        {group.statuses.length} updates
                      </span>
                    </div>

                    <div className="mt-2 flex min-h-10 items-center gap-2">
                      <p className={`line-clamp-2 min-w-0 flex-1 text-[11px] leading-4 ${
                        isDark ? "text-[#AAA3BB]" : "text-[#706B80]"
                      }`}>
                        {latest.content?.trim() ||
                          (latestMedia?.type?.startsWith("video/")
                            ? "Video status"
                            : latestMedia
                              ? "Photo status"
                              : "Status update")}
                      </p>
                      {latestMedia?.signedUrl &&
                        (latestMedia.type?.startsWith("video/") ? (
                          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#7C3AED]/10 text-[#7C3AED] dark:text-[#C4B5FD]">
                            <Video size={18} />
                          </span>
                        ) : (
                          <img
                            src={latestMedia.signedUrl}
                            alt=""
                            className="size-10 shrink-0 rounded-xl object-cover"
                          />
                        ))}
                    </div>

                    <div className={`mt-3 h-1 overflow-hidden rounded-full ${
                      isDark ? "bg-white/[0.06]" : "bg-[#F1EDFA]"
                    }`}>
                      <div className={`h-full rounded-full transition-all ${
                        group.hasUnseen
                          ? "w-full bg-[#7C3AED]"
                          : isDark
                            ? "w-1/3 bg-slate-600"
                            : "w-1/3 bg-[#C4B5FD]"
                      }`} />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        <div className={`mt-8 flex items-center gap-3 rounded-2xl border p-4 ${
          isDark
            ? "border-white/[0.05] bg-white/[0.02]"
            : "border-[#E8E2F0] bg-white"
        }`}>
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#7C3AED]/10 text-[#7C3AED] dark:text-[#A78BFA]">
            <Sparkles size={16} />
          </div>

          <p className={`text-xs leading-5 ${isDark ? "text-slate-500" : "text-[#706B80]"}`}>
            Your active status updates are grouped together.
            Each update keeps its own expiration time.
          </p>
        </div>
      </div>
    </section>
  );
}
