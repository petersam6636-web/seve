"use client";

import {
  startTransition,
  useCallback,
  useEffect,
  useOptimistic,
  useRef,
  useState,
} from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArcElement,
  Chart as ChartJS,
  Tooltip,
} from "chart.js";
import { Doughnut } from "react-chartjs-2";
import {
  ArrowLeft,
  Activity,
  BellRing,
  CheckCheck,
  LogOut,
  Megaphone,
  Moon,
  Settings,
  Sun,
  Trash2,
  UsersRound,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import ChatInput, { type ChatInputPayload } from "@/components/ChatInput";
import { playSentSound } from "@/components/PlaySound";
import BottomNavigation, {
  type BottomNavigationTab,
} from "@/components/BottomNavigation";
import { supabase } from "@/lib/supabase";
import {
  deleteAdminAnnouncements,
  getAdminDashboardSnapshot,
  publishAdminAnnouncement,
  type AdminAnnouncement,
  type AdminDashboardSnapshot,
} from "@/lib/admin-message-service";
import {
  getThemeSnapshot,
  setAppTheme,
  subscribeToTheme,
} from "@/lib/theme";
import type { ChatTheme } from "../chat.types";

ChartJS.register(ArcElement, Tooltip);

type OptimisticAnnouncement = AdminAnnouncement;

function MetricRing({
  percentage,
  isDark,
}: {
  percentage: number;
  isDark: boolean;
}) {
  return (
    <div className="relative size-[76px] shrink-0" aria-label={`${percentage}%`}>
      <Doughnut
        data={{
          datasets: [
            {
              data: [percentage, 100 - percentage],
              backgroundColor: ["#10B981", isDark ? "#302844" : "#E8E2F0"],
              borderWidth: 0,
              hoverOffset: 0,
            },
          ],
        }}
        options={{
          cutout: "78%",
          events: [],
          maintainAspectRatio: true,
          plugins: { legend: { display: false }, tooltip: { enabled: false } },
        }}
      />
      <span className="absolute inset-0 grid place-items-center text-xs font-bold">
        {percentage}%
      </span>
    </div>
  );
}

interface AdminDashboardProps {
  authenticatedUserId: string;
  adminName: string;
  adminEmail: string | null;
  initialSnapshot: AdminDashboardSnapshot;
  initialTheme: ChatTheme;
}

function formatAnnouncementDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default function AdminDashboard({
  authenticatedUserId,
  adminName,
  adminEmail,
  initialSnapshot,
  initialTheme,
}: AdminDashboardProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<BottomNavigationTab>("home");
  const [returnTab, setReturnTab] = useState<"home" | "settings">("home");
  const [theme, setTheme] = useState<ChatTheme>(initialTheme);
  const [snapshot, setSnapshot] = useState<AdminDashboardSnapshot>(initialSnapshot);
  const [optimisticRecentAnnouncements, removeOptimisticAnnouncements] =
    useOptimistic(
      snapshot.recentAnnouncements,
      (announcements, deletedIds: string[]) =>
        announcements.filter(({ id }) => !deletedIds.includes(id))
    );
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [announcementError, setAnnouncementError] = useState<string | null>(null);
  const [optimisticAnnouncements, setOptimisticAnnouncements] = useState<
    OptimisticAnnouncement[]
  >([]);
  const [isPublishing, setIsPublishing] = useState(false);
  const [isSelectingAnnouncements, setIsSelectingAnnouncements] = useState(false);
  const [selectedAnnouncementIds, setSelectedAnnouncementIds] = useState<string[]>([]);
  const [isDeletingAnnouncements, setIsDeletingAnnouncements] = useState(false);
  const [isDeleteConfirmationOpen, setIsDeleteConfirmationOpen] =
    useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const announcementLongPressTimer = useRef<number | null>(null);
  const [announcementActionId, setAnnouncementActionId] = useState<string | null>(
    null
  );

  const refreshDashboard = useCallback(async () => {
    try {
      const nextSnapshot = await getAdminDashboardSnapshot(authenticatedUserId);
      setSnapshot(nextSnapshot);
      setDashboardError(null);
    } catch (error) {
      console.error("Could not load the admin dashboard:", error);
      setDashboardError(errorText(error));
    }
  }, [authenticatedUserId]);

  useEffect(() => {
    const syncTheme = () => setTheme(getThemeSnapshot());
    syncTheme();
    return subscribeToTheme(syncTheme);
  }, []);

  useEffect(() => {
    let refreshTimer: number | null = null;
    const scheduleRefresh = () => {
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => {
        refreshTimer = null;
        void refreshDashboard();
      }, 180);
    };

    const channel = supabase
      .channel(`admin-dashboard:${authenticatedUserId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "user_presence" }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "conversation_groups" }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "user_groups" }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "admin_message" }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "admin_message_users" }, scheduleRefresh)
      .subscribe();

    return () => {
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      void supabase.removeChannel(channel);
    };
  }, [authenticatedUserId, refreshDashboard]);

  const handlePublish = async (payload: ChatInputPayload) => {
    setAnnouncementError(null);
    setIsPublishing(true);
    const previewUrls: string[] = [];
    const optimisticAnnouncement: OptimisticAnnouncement = {
      id: `pending-${Date.now()}`,
      content: payload.content.trim() ? payload.content : null,
      attachments: payload.attachments.map((file, index) => {
        const url = URL.createObjectURL(file);
        previewUrls.push(url);
        return {
          path: `pending/${index}/${file.name}`,
          name: file.name,
          content_type: file.type || "application/octet-stream",
          size: file.size,
          url,
        };
      }),
      alignment: payload.text_alignment ?? "left",
      bold: payload.text_bold ?? false,
      italic: payload.text_italic ?? false,
      text_runs: payload.text_runs,
      created_at: new Date().toISOString(),
    };
    setOptimisticAnnouncements((current) => [...current, optimisticAnnouncement]);
    try {
      const publishedAnnouncement = await publishAdminAnnouncement(
        authenticatedUserId,
        payload
      );
      void playSentSound().catch((error: unknown) => {
        console.error("Could not play the sent-message sound:", error);
      });
      setSnapshot((current) => ({
        ...current,
        announcements: current.announcements + 1,
        unreadReceipts: current.unreadReceipts + current.registeredUsers,
        recentAnnouncements: [
          publishedAnnouncement,
          ...current.recentAnnouncements.filter(
            ({ id }) => id !== publishedAnnouncement.id
          ),
        ].slice(0, 5),
      }));
      setOptimisticAnnouncements((current) =>
        current.filter(({ id }) => id !== optimisticAnnouncement.id)
      );
    } catch (error) {
      setOptimisticAnnouncements((current) =>
        current.filter(({ id }) => id !== optimisticAnnouncement.id)
      );
      console.error("Could not publish the announcement:", error);
      setAnnouncementError(errorText(error));
      throw error;
    } finally {
      previewUrls.forEach((url) => URL.revokeObjectURL(url));
      setIsPublishing(false);
    }
  };

  const handleDeleteSelectedAnnouncements = () => {
    if (selectedAnnouncementIds.length === 0 || isDeletingAnnouncements) return;

    const ids = [...selectedAnnouncementIds];
    setAnnouncementError(null);
    setIsDeletingAnnouncements(true);
    setIsDeleteConfirmationOpen(false);
    startTransition(async () => {
      removeOptimisticAnnouncements(ids);
      try {
        const result = await deleteAdminAnnouncements(authenticatedUserId, ids);
        setSnapshot((current) => ({
          ...current,
          announcements: Math.max(
            0,
            current.announcements - result.deletedIds.length
          ),
          recentAnnouncements: current.recentAnnouncements.filter(
            ({ id }) => !result.deletedIds.includes(id)
          ),
        }));
        setSelectedAnnouncementIds([]);
        setIsSelectingAnnouncements(false);
        if (result.attachmentCleanupError) {
          setAnnouncementError(
            `Announcements were deleted, but some attachments could not be removed: ${result.attachmentCleanupError}`
          );
        }
      } catch (error) {
        console.error("Could not delete selected announcements:", error);
        setAnnouncementError(errorText(error));
      } finally {
        setIsDeletingAnnouncements(false);
      }
    });
  };

  const toggleAnnouncementSelection = (announcementId: string) => {
    setSelectedAnnouncementIds((current) =>
      current.includes(announcementId)
        ? current.filter((id) => id !== announcementId)
        : [...current, announcementId]
    );
  };

  const clearAnnouncementLongPress = () => {
    if (announcementLongPressTimer.current !== null) {
      window.clearTimeout(announcementLongPressTimer.current);
      announcementLongPressTimer.current = null;
    }
  };

  const beginAnnouncementLongPress = (announcementId: string) => {
    if (isSelectingAnnouncements || isDeletingAnnouncements) return;
    clearAnnouncementLongPress();
    announcementLongPressTimer.current = window.setTimeout(() => {
      announcementLongPressTimer.current = null;
      setAnnouncementActionId(announcementId);
    }, 700);
  };

  const startAnnouncementSelection = (announcementId: string) => {
    setAnnouncementActionId(null);
    setSelectedAnnouncementIds([announcementId]);
    setIsSelectingAnnouncements(true);
  };

  useEffect(
    () => () => {
      if (announcementLongPressTimer.current !== null) {
        window.clearTimeout(announcementLongPressTimer.current);
      }
    },
    []
  );

  const handleSignOut = async () => {
    setIsSigningOut(true);
    setSignOutError(null);
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      router.replace("/register");
    } catch (error) {
      console.error("Could not sign out from the admin dashboard:", error);
      setSignOutError(errorText(error));
      setIsSigningOut(false);
    }
  };

  const handleOpenUpdate = () => {
    if (activeTab !== "update") {
      setReturnTab(activeTab === "settings" ? "settings" : "home");
    }
    setActiveTab("update");
  };

  const handleBackFromUpdate = () => {
    setActiveTab(returnTab);
  };

  const isDark = theme === "dark";
  const panelClass = isDark
    ? "border-[#302844] bg-[#151225] text-[#F5F3FF]"
    : "border-[#E8E2F0] bg-white text-[#191329]";
  const mutedText = isDark ? "text-[#AAA3BB]" : "text-[#706B80]";
  const stats = snapshot
    ? [
        {
          label: "Registered users",
          value: snapshot.registeredUsers,
          percentage: snapshot.registeredUsers > 0 ? 100 : 0,
          detail: "Profiles on the platform",
          Icon: UsersRound,
          color: "text-violet-600 dark:text-violet-300",
        },
        {
          label: "Online now",
          value: snapshot.onlineUsers,
          percentage: snapshot.registeredUsers
            ? Math.round((snapshot.onlineUsers / snapshot.registeredUsers) * 100)
            : 0,
          detail: "Seen in the last 90 seconds",
          Icon: Wifi,
          color: "text-emerald-600 dark:text-emerald-300",
        },
        {
          label: "Offline",
          value: snapshot.offlineUsers,
          percentage: snapshot.registeredUsers
            ? Math.round((snapshot.offlineUsers / snapshot.registeredUsers) * 100)
            : 0,
          detail: "Registered users not recently active",
          Icon: WifiOff,
          color: "text-slate-500 dark:text-slate-300",
        },
        {
          label: "Conversation groups",
          value: snapshot.groups,
          percentage: snapshot.registeredUsers
            ? Math.min(100, Math.round((snapshot.groups / snapshot.registeredUsers) * 100))
            : 0,
          detail: `${snapshot.groupMemberships} group memberships`,
          Icon: Activity,
          color: "text-fuchsia-600 dark:text-fuchsia-300",
        },
        {
          label: "Announcements",
          value: snapshot.announcements,
          percentage: snapshot.registeredUsers
            ? Math.min(100, Math.round((snapshot.announcements / snapshot.registeredUsers) * 100))
            : 0,
          detail: "Broadcast messages sent",
          Icon: Megaphone,
          color: "text-purple-600 dark:text-purple-300",
        },
        {
          label: "Read receipts",
          value: snapshot.readReceipts,
          percentage:
            snapshot.readReceipts + snapshot.unreadReceipts > 0
              ? Math.round(
                  (snapshot.readReceipts /
                    (snapshot.readReceipts + snapshot.unreadReceipts)) *
                    100
                )
              : 0,
          detail: `${snapshot.unreadReceipts} still unread`,
          Icon: CheckCheck,
          color: "text-blue-600 dark:text-blue-300",
        },
      ]
    : [];

  return (
    <main
      data-theme={theme}
      className={`min-h-[100dvh] transition-colors ${
        isDark ? "bg-[#090714]" : "bg-[#F8F7FC]"
      }`}
    >
      {activeTab !== "update" && (
        <header
          className={`sticky top-0 z-30 border-b backdrop-blur-xl ${
            isDark
              ? "border-[#302844] bg-[#090714]/90"
              : "border-[#E8E2F0] bg-white/90"
          }`}
        >
          <div className="mx-auto flex min-h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <Link
              href="/home/admin"
              className="flex items-center gap-3 text-inherit no-underline"
            >
              <Image
                src="/servenext-logo.png"
                alt=""
                width={40}
                height={40}
                className="size-10 rounded-xl object-cover"
              />
              <span>
                <span className="block text-sm font-bold tracking-tight">
                  ServeNext Admin
                </span>
                <span className={`block text-xs ${mutedText}`}>
                  Platform overview
                </span>
              </span>
            </Link>
            <nav aria-label="Admin dashboard sections" className="hidden items-center gap-1 md:flex">
              {([
                ["home", "Overview"],
                ["update", "Announcements"],
                ["settings", "Settings"],
              ] as const).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() =>
                    tab === "update" ? handleOpenUpdate() : setActiveTab(tab)
                  }
                  aria-current={activeTab === tab ? "page" : undefined}
                  className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
                    activeTab === tab
                      ? "bg-[#F1EDFA] text-[#6D28D9] dark:bg-[#201A35] dark:text-[#C4B5FD]"
                      : `${mutedText} hover:bg-black/5 dark:hover:bg-white/5`
                  }`}
                >
                  {label}
                </button>
              ))}
            </nav>
            <div className="hidden items-center gap-3 sm:flex">
              <span className={`max-w-44 truncate text-right text-xs ${mutedText}`}>
                {adminEmail}
              </span>
              <span className="grid size-9 place-items-center rounded-full bg-[#F1EDFA] text-sm font-bold text-[#6D28D9] dark:bg-[#201A35] dark:text-[#C4B5FD]">
                {adminName.slice(0, 1).toUpperCase()}
              </span>
            </div>
          </div>
        </header>
      )}

      <div
        className={
          activeTab === "update"
            ? "w-full"
            : "mx-auto w-full max-w-6xl space-y-8 px-4 py-6 pb-24 sm:px-6 sm:py-9 lg:px-8"
        }
      >
        {dashboardError && activeTab !== "home" && (
          <div
            role="alert"
            className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/70 dark:bg-red-950/30 dark:text-red-200"
          >
            Could not load dashboard data: {dashboardError}
          </div>
        )}
        {activeTab === "home" && (
          <>
            <section className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#6D28D9] via-[#7C3AED] to-[#9333EA] px-6 py-8 text-white shadow-xl shadow-violet-900/10 sm:px-9 sm:py-10">
              <div className="pointer-events-none absolute -right-10 -top-20 size-64 rounded-full border-[36px] border-white/10" />
              <div className="pointer-events-none absolute -bottom-24 right-36 size-48 rounded-full bg-white/10 blur-2xl" />
              <div className="relative max-w-2xl">
                <span className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold">
                  <Activity size={14} />
                  ADMIN CONTROL CENTER
                </span>
                <h1 className="mt-5 text-3xl font-bold tracking-tight sm:text-4xl">
                  Welcome back, Solomon Arthur
                </h1>
                <p className="mt-3 max-w-xl text-sm leading-6 text-white/80 sm:text-base">
                  A clear view of your community, conversations, and announcements.
                  Keep everyone informed from one place.
                </p>
                <button
                  type="button"
                  onClick={handleOpenUpdate}
                  className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-[#6D28D9] shadow-sm transition hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#7C3AED]"
                >
                  <Megaphone size={17} />
                  Create announcement
                </button>
              </div>
            </section>

            {dashboardError && (
              <div
                role="alert"
                className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/70 dark:bg-red-950/30 dark:text-red-200"
              >
                Could not load dashboard data: {dashboardError}
              </div>
            )}

            <section aria-labelledby="admin-stats-title">
              <div className="mb-4 flex items-end justify-between gap-4">
                <div>
                  <p className={`text-xs font-bold uppercase tracking-[0.14em] text-[#7C3AED] dark:text-[#A78BFA]`}>
                    Community insights
                  </p>
                  <h2
                    id="admin-stats-title"
                    className={`mt-1 text-xl font-bold tracking-tight ${
                      isDark ? "text-[#F5F3FF]" : "text-[#191329]"
                    }`}
                  >
                    At a glance
                  </h2>
                </div>
              </div>

              <div className="grid auto-rows-fr gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {stats.map(({ label, value, percentage, detail, Icon, color }) => (
                      <article
                        key={label}
                      className={`min-h-44 rounded-2xl border p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${panelClass}`}
                      >
                      <div className="flex h-full items-start justify-between gap-4">
                          <div>
                            <p className={`text-sm font-medium ${mutedText}`}>
                              {label}
                            </p>
                            <p className="mt-3 text-3xl font-bold tracking-tight">
                              {value.toLocaleString()}
                            </p>
                            <p className={`mt-2 text-xs font-semibold ${mutedText}`}>
                              {percentage}% of 100%
                            </p>
                            <p className={`mt-3 text-xs ${mutedText}`}>{detail}</p>
                          </div>
                          <div className="flex flex-col items-center gap-2">
                            <span className={`grid size-10 place-items-center rounded-xl bg-[#F1EDFA] dark:bg-[#201A35] ${color}`}>
                              <Icon size={18} />
                            </span>
                            <MetricRing percentage={percentage} isDark={isDark} />
                          </div>
                        </div>
                      </article>
                    ))}
              </div>
            </section>

            <section className={`rounded-2xl border p-5 sm:p-6 ${panelClass}`}>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[#F1EDFA] text-[#7C3AED] dark:bg-[#201A35] dark:text-[#C4B5FD]">
                    <Megaphone size={20} />
                  </span>
                  <div>
                    <h2 className="font-bold">Keep your community in the loop</h2>
                    <p className={`mt-1 text-sm ${mutedText}`}>
                      Publish a message that appears in each member&apos;s Announcements chat.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleOpenUpdate}
                  className="rounded-xl bg-[#7C3AED] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#6D28D9]"
                >
                  Open announcement studio
                </button>
              </div>
            </section>
          </>
        )}

        {activeTab === "update" && (
          <section className={`flex h-[100dvh] min-h-[420px] w-full flex-col overflow-hidden ${isDark ? "bg-[#090714]" : "bg-[#F8F7FC]"}`}>
            <header className={`h-[76px] shrink-0 border-b ${isDark ? "border-[#302844]" : "border-[#E8E2F0]"}`}>
              <div className="mx-auto flex h-full w-full max-w-6xl items-center gap-3 px-5 md:px-8">
                {isSelectingAnnouncements ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setIsSelectingAnnouncements(false);
                        setSelectedAnnouncementIds([]);
                      }}
                      disabled={isDeletingAnnouncements}
                      aria-label="Cancel announcement selection"
                      className={`flex size-10 shrink-0 items-center justify-center rounded-full transition disabled:opacity-50 ${
                        isDark
                          ? "text-[#F5F3FF] hover:bg-white/[0.07]"
                          : "text-[#191329] hover:bg-[#F1EDFA]"
                      }`}
                    >
                      <X size={21} />
                    </button>
                    <h2
                      aria-live="polite"
                      className="min-w-0 flex-1 truncate text-base font-bold"
                    >
                      {selectedAnnouncementIds.length} selected
                    </h2>
                    <button
                      type="button"
                      onClick={() => setIsDeleteConfirmationOpen(true)}
                      disabled={
                        selectedAnnouncementIds.length === 0 ||
                        isDeletingAnnouncements
                      }
                      className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-red-600 px-3 py-2.5 text-sm font-bold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Trash2
                        size={18}
                        className={isDeletingAnnouncements ? "animate-pulse" : ""}
                      />
                      <span>
                        {isDeletingAnnouncements
                          ? "Deleting..."
                          : `Delete (${selectedAnnouncementIds.length})`}
                      </span>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleBackFromUpdate}
                      aria-label="Back to previous admin page"
                      className={`grid size-10 shrink-0 place-items-center rounded-full transition ${isDark ? "text-[#F5F3FF] hover:bg-white/[0.07]" : "text-[#191329] hover:bg-[#F1EDFA]"}`}
                    >
                      <ArrowLeft size={21} />
                    </button>
                    <span className="grid size-11 shrink-0 place-items-center rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200">
                      <UsersRound size={20} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold">All members</p>
                      <p className={`mt-0.5 text-xs ${mutedText}`}>Community announcement chat</p>
                    </div>
                    <span className="ml-auto hidden shrink-0 items-center gap-2 text-xs font-medium text-emerald-600 dark:text-emerald-300 sm:flex">
                      <span className="size-2 rounded-full bg-emerald-500" />
                      {snapshot?.registeredUsers ?? 0} recipients
                    </span>
                  </>
                )}
              </div>
            </header>

            <div className={`chat-messages-scrollbar min-h-0 flex-1 overflow-y-auto px-4 py-6 md:px-8 ${isDark ? "bg-[#090714]" : "bg-[#F8F7FC]"}`}>
              <div className="mx-auto flex max-w-4xl flex-col gap-4">
              <div className="mb-3 self-center">
                <span className={`rounded-full px-4 py-2 text-[11px] ${isDark ? "bg-[#151225] text-emerald-100/50" : "bg-white text-slate-400 shadow-sm"}`}>
                  Community announcements
                </span>
              </div>
              {announcementError && (
                <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/70 dark:bg-red-950/30 dark:text-red-200">
                  {announcementError}
                </p>
              )}
              {[
                ...optimisticRecentAnnouncements,
                ...optimisticAnnouncements,
              ]
                .sort((left, right) =>
                  left.created_at.localeCompare(right.created_at)
                )
                .map((announcement) => {
                  const pending = optimisticAnnouncements.some(
                    ({ id }) => id === announcement.id
                  );
                  return (
                    <article
                      key={announcement.id}
                      className={`flex items-center justify-end gap-3 ${
                        isSelectingAnnouncements &&
                        !pending &&
                        selectedAnnouncementIds.includes(announcement.id)
                          ? "rounded-2xl bg-[#F1EDFA] p-2 dark:bg-[#201A35]"
                          : ""
                      }`}
                      onClick={(event) => {
                        if (
                          !isSelectingAnnouncements ||
                          pending ||
                          (event.target instanceof Element &&
                            event.target.closest("a, button, input"))
                        ) {
                          return;
                        }
                        toggleAnnouncementSelection(announcement.id);
                      }}
                    >
                      {isSelectingAnnouncements && !pending && (
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={selectedAnnouncementIds.includes(
                            announcement.id
                          )}
                          aria-label={`Select announcement from ${formatAnnouncementDate(announcement.created_at)}`}
                          disabled={isDeletingAnnouncements}
                          onClick={(event) => {
                            event.stopPropagation();
                            toggleAnnouncementSelection(announcement.id);
                          }}
                          className="grid size-8 shrink-0 place-items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
                        >
                          <span
                            className={`grid size-5 place-items-center rounded-full border-2 transition ${
                              selectedAnnouncementIds.includes(announcement.id)
                                ? "border-[#7C3AED] bg-[#7C3AED]"
                                : isDark
                                  ? "border-[#8B7AA7] bg-[#151225]"
                                  : "border-[#B8ACC9] bg-white"
                            }`}
                          >
                            {selectedAnnouncementIds.includes(announcement.id) && (
                              <span className="size-2 rounded-full bg-white" />
                            )}
                          </span>
                        </button>
                      )}
                      <div
                        className="relative max-w-[85%] touch-manipulation select-none rounded-2xl rounded-br-md bg-emerald-600 px-4 py-3 text-white shadow-sm [-webkit-user-select:none] sm:max-w-[75%]"
                        onPointerDown={() => {
                          if (!pending) {
                            beginAnnouncementLongPress(announcement.id);
                          }
                        }}
                        onPointerUp={clearAnnouncementLongPress}
                        onPointerLeave={clearAnnouncementLongPress}
                        onPointerCancel={clearAnnouncementLongPress}
                        onContextMenu={(event) => event.preventDefault()}
                      >
                        {announcementActionId === announcement.id && (
                          <div
                            role="menu"
                            aria-label="Announcement actions"
                            className={`absolute bottom-[calc(100%+8px)] right-0 z-30 w-40 rounded-xl p-1.5 shadow-xl ring-1 chat-pop-in ${
                              isDark
                                ? "bg-[#201A35] text-[#F5F3FF] ring-[#302844]"
                                : "bg-white text-[#191329] ring-[#E8E2F0]"
                            }`}
                          >
                            <button
                              type="button"
                              role="menuitem"
                              onPointerDown={(event) => {
                                event.preventDefault();
                                event.stopPropagation();
                              }}
                              onClick={() =>
                                startAnnouncementSelection(announcement.id)
                              }
                              className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-red-600 transition dark:text-red-300 ${
                                isDark
                                  ? "hover:bg-red-950/40"
                                  : "hover:bg-red-50"
                              }`}
                            >
                              <Trash2 size={15} />
                              Delete
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onPointerDown={(event) => {
                                event.preventDefault();
                                event.stopPropagation();
                              }}
                              onClick={() => setAnnouncementActionId(null)}
                              className={`flex w-full items-center rounded-lg px-3 py-2 text-left text-sm transition ${
                                isDark
                                  ? "text-[#AAA3BB] hover:bg-white/[0.07]"
                                  : "text-[#706B80] hover:bg-[#F1EDFA]"
                              }`}
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                        {announcement.content && (
                          <p
                            className="whitespace-pre-wrap break-words text-sm leading-6"
                            style={{
                              textAlign: announcement.alignment,
                              fontWeight: announcement.bold ? 700 : 400,
                              fontStyle: announcement.italic ? "italic" : "normal",
                            }}
                          >
                            {announcement.text_runs?.length
                              ? announcement.text_runs.map((run, index) => (
                                  <span
                                    key={`${announcement.id}-run-${index}`}
                                    className={`${
                                      run.bold ? "font-bold" : ""
                                    } ${run.italic ? "italic" : ""}`}
                                  >
                                    {run.text}
                                  </span>
                                ))
                              : announcement.content}
                          </p>
                        )}
                        {announcement.attachments.map((attachment) => (
                          <a
                            key={attachment.path}
                            href={attachment.url}
                            target="_blank"
                            rel="noreferrer"
                            download={attachment.name}
                            className="mt-2 block max-w-full overflow-hidden rounded-xl"
                          >
                            {attachment.content_type.startsWith("image/") &&
                            attachment.url ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={attachment.url}
                                alt={attachment.name}
                                className="max-h-72 max-w-full rounded-xl object-contain"
                              />
                            ) : (
                              <span className="block max-w-[260px] truncate rounded-lg bg-white/15 px-3 py-2 text-xs text-white">
                                {attachment.name}
                              </span>
                            )}
                          </a>
                        ))}
                        <div className="mt-2 flex items-center justify-end gap-1.5 text-emerald-100/80">
                          <span className="text-[10px]">
                            <time dateTime={announcement.created_at}>
                              {pending
                                ? "Sending…"
                                : formatAnnouncementDate(announcement.created_at)}
                            </time>
                          </span>
                          {!pending && <CheckCheck size={14} />}
                        </div>
                      </div>
                    </article>
                  );
                })}
              {!snapshot?.recentAnnouncements.length && !optimisticAnnouncements.length && (
                <div className={`flex flex-col items-center py-16 text-center ${mutedText}`}>
                  <div>
                    <span className={`mx-auto mb-3 flex size-14 items-center justify-center rounded-2xl ${isDark ? "bg-[#151225] text-emerald-300" : "bg-emerald-50 text-emerald-600"}`}>
                      <BellRing size={24} />
                    </span>
                    <p className="text-sm font-medium">No announcements yet</p>
                    <p className="mt-1 text-xs">Messages will appear here after you send one.</p>
                  </div>
                </div>
              )}
              </div>
            </div>

            <div className="w-full shrink-0">
              <ChatInput
                theme={theme}
                placeholder="Write a message"
                contentMaxWidthClassName="max-w-6xl"
                isSending={isPublishing}
                onSend={handlePublish}
                onSendError={(error) => setAnnouncementError(errorText(error))}
              />
            </div>
          </section>
        )}

        {activeTab === "settings" && (
          <section className={`mx-auto max-w-2xl rounded-3xl border p-6 shadow-sm sm:p-8 ${panelClass}`}>
            <div className="mb-6 flex items-center gap-3">
              <span className="grid size-12 place-items-center rounded-2xl bg-[#F1EDFA] text-[#7C3AED] dark:bg-[#201A35] dark:text-[#C4B5FD]">
                <Settings size={22} />
              </span>
              <div>
                <h1 className="text-2xl font-bold">Admin settings</h1>
                <p className={`mt-1 text-sm ${mutedText}`}>
                  Manage this dashboard&apos;s appearance and session.
                </p>
              </div>
            </div>
            <div className={`flex items-center justify-between gap-4 border-t py-5 ${isDark ? "border-[#302844]" : "border-[#E8E2F0]"}`}>
              <div className="flex items-center gap-3">
                {isDark ? <Moon size={19} /> : <Sun size={19} />}
                <div>
                  <p className="text-sm font-semibold">Appearance</p>
                  <p className={`mt-1 text-xs ${mutedText}`}>
                    {isDark ? "Dark theme" : "Light theme"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAppTheme(isDark ? "light" : "dark")}
                className="rounded-xl border border-[#7C3AED]/30 px-4 py-2 text-sm font-semibold text-[#6D28D9] hover:bg-[#F1EDFA] dark:text-[#C4B5FD] dark:hover:bg-[#201A35]"
              >
                Switch to {isDark ? "light" : "dark"}
              </button>
            </div>
            <div className={`flex flex-wrap items-center justify-between gap-4 border-t pt-5 ${isDark ? "border-[#302844]" : "border-[#E8E2F0]"}`}>
              <div>
                <p className="text-sm font-semibold">{adminName}</p>
                <p className={`mt-1 text-xs ${mutedText}`}>{adminEmail}</p>
              </div>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                disabled={isSigningOut}
                className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                <LogOut size={16} />
                {isSigningOut ? "Signing out…" : "Sign out"}
              </button>
            </div>
            {signOutError && (
              <p role="alert" className="mt-4 text-sm text-red-600 dark:text-red-300">
                {signOutError}
              </p>
            )}
          </section>
        )}
      </div>

      {isDeleteConfirmationOpen && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
          role="presentation"
        >
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-announcements-title"
            aria-describedby="delete-announcements-description"
            className={`w-full max-w-md rounded-2xl border p-5 shadow-2xl sm:p-6 ${panelClass}`}
          >
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-300">
                <Trash2 size={19} />
              </span>
              <div>
                <h2
                  id="delete-announcements-title"
                  className="text-base font-bold"
                >
                  Delete selected announcements?
                </h2>
                <p
                  id="delete-announcements-description"
                  className={`mt-2 text-sm leading-6 ${mutedText}`}
                >
                  This removes {selectedAnnouncementIds.length} announcement
                  {selectedAnnouncementIds.length === 1 ? "" : "s"} from every
                  member&apos;s announcement chat. This cannot be undone.
                </p>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                disabled={isDeletingAnnouncements}
                onClick={() => setIsDeleteConfirmationOpen(false)}
                className={`rounded-xl border px-4 py-2.5 text-sm font-semibold transition disabled:opacity-50 ${
                  isDark
                    ? "border-[#493b68] hover:bg-white/[0.06]"
                    : "border-[#E8E2F0] hover:bg-[#F1EDFA]"
                }`}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingAnnouncements}
                onClick={() => void handleDeleteSelectedAnnouncements()}
                className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700 disabled:cursor-wait disabled:opacity-60"
              >
                <Trash2 size={16} />
                {isDeletingAnnouncements ? "Deleting..." : "Delete"}
              </button>
            </div>
          </section>
        </div>
      )}

      {activeTab !== "update" && (
        <BottomNavigation
          activeTab={activeTab}
          onHomeClick={() => setActiveTab("home")}
          onUpdateClick={handleOpenUpdate}
          onSettingsClick={() => setActiveTab("settings")}
        />
      )}
    </main>
  );
}
