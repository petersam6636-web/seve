"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import {
  Search,
  Plus,
  MessageCircle,
  Users,
  Headphones,
  MoreVertical,
  RefreshCw,
  Settings,
  X,
} from "lucide-react";

import type {
  ChatListItem,
  ChatUser,
  ChatTheme,
} from "./chat.types";

interface LeftPanelProps {
  currentUser: ChatUser;

  chats: ChatListItem[];

  selectedChatId: string | null;

  theme: ChatTheme;

  isLoading?: boolean;

  error?: string | null;

  activityError?: string | null;

  onSelectChat: (chatId: string) => void;

  onNewChat?: () => void;

  onNewGroup?: () => void;

  onOpenSettings?: () => void;

  onOpenUpdate?: () => void;

  onOverlayVisibilityChange?: (open: boolean) => void;
}

type ChatFilter = "all" | "members" | "groups" | "unread";

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

function formatChatTime(value?: string | null): string {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  const today = new Date();

  const sameDay =
    date.getDate() === today.getDate() &&
    date.getMonth() === today.getMonth() &&
    date.getFullYear() === today.getFullYear();

  if (sameDay) {
    return date.toLocaleTimeString("en-GH", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  return date.toLocaleDateString("en-GH", {
    day: "numeric",
    month: "short",
  });
}

function Avatar({
  name,
  url,
  online,
  size = "normal",
}: {
  name: string;
  url?: string | null;
  online?: boolean;
  size?: "normal" | "small" | "large";
}) {
  const dimensions =
    size === "large"
      ? "h-20 w-20 text-xl"
      : size === "small"
        ? "h-10 w-10"
        : "h-12 w-12";

  return (
    <div className="relative shrink-0">
      <div
        className={`${dimensions} flex items-center justify-center overflow-hidden rounded-full bg-emerald-100 text-sm font-bold text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200`}
        style={
          url
            ? {
                backgroundImage: `url("${url}")`,
                backgroundSize: "cover",
                backgroundPosition: "center",
              }
            : undefined
        }
      >
        {!url && getInitials(name)}
      </div>

      {online && (
        <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white bg-emerald-500 dark:border-[#151225]" />
      )}
    </div>
  );
}

export default function LeftPanel({
  currentUser,
  chats,
  selectedChatId,
  theme,
  isLoading = false,
  error,
  activityError,
  onSelectChat,
  onNewChat,
  onNewGroup,
  onOpenSettings,
  onOpenUpdate,
  onOverlayVisibilityChange,
}: LeftPanelProps) {
  const [search, setSearch] = useState("");
  const [chatFilter, setChatFilter] = useState<ChatFilter>("all");
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileChat, setProfileChat] = useState<ChatListItem | null>(null);
  const [expandedPhoto, setExpandedPhoto] = useState<{
    url: string;
    name: string;
  } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const isDark = theme === "dark";

  useEffect(() => {
    onOverlayVisibilityChange?.(Boolean(profileChat || expandedPhoto));
  }, [expandedPhoto, onOverlayVisibilityChange, profileChat]);

  useEffect(() => {
    return () => onOverlayVisibilityChange?.(false);
  }, [onOverlayVisibilityChange]);

  useEffect(() => {
    if (!menuOpen) return;

    const closeOnOutsideClick = (event: PointerEvent) => {
      if (
        menuRef.current &&
        !menuRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    };

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };

    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);

    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!profileChat) return;

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (expandedPhoto) {
        setExpandedPhoto(null);
      } else {
        setProfileChat(null);
      }
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [expandedPhoto, profileChat]);

  const filteredChats = useMemo(() => {
    const normalizedSearch = search
      .trim()
      .toLowerCase();

    return chats.filter((chat) => {
      const matchesFilter =
        chatFilter === "all" ||
        (chatFilter === "members" && chat.kind === "member") ||
        (chatFilter === "groups" && chat.kind === "group") ||
        (chatFilter === "unread" && (chat.unreadCount ?? 0) > 0);

      return matchesFilter && (
        chat.title.toLowerCase().includes(normalizedSearch) ||
        (chat.subtitle ?? "").toLowerCase().includes(normalizedSearch)
      );
    });
  }, [chatFilter, chats, search]);
  const totalUnreadCount = chats.reduce(
    (total, chat) => total + (chat.unreadCount ?? 0),
    0
  );
  const profileStatus = profileChat
    ? profileChat.kind === "group"
      ? typeof profileChat.onlineMembersCount === "number"
        ? `${profileChat.onlineMembersCount} online · ${
            profileChat.membersCount ?? 0
          } members`
        : `${profileChat.membersCount ?? 0} members`
      : profileChat.isOnline
        ? "Online now"
        : profileChat.lastSeenAt
          ? `Last seen ${formatChatTime(profileChat.lastSeenAt)}`
          : "Offline"
    : "";
  const profileAvatarUrl = profileChat?.avatarUrl;

  return (
    <aside
      className={`flex h-full w-full flex-col overflow-hidden pb-24 md:pb-0 ${
        isDark
          ? "bg-[#090714] text-white"
          : "bg-white text-slate-900"
      }`}
    >
      {/* HEADER */}

      <div className="px-5 pb-4 pt-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-lg shadow-emerald-600/20">
              <MessageCircle size={21} />
            </div>

            <div>
              <h1 className="text-lg font-bold tracking-tight">
                ServeNext
              </h1>

              <p
                className={`text-xs ${
                  isDark
                    ? "text-emerald-200/60"
                    : "text-slate-500"
                }`}
              >
                Messages
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onNewChat && (
              <button
                type="button"
                onClick={onNewChat}
                aria-label="Start a new conversation"
                title="New conversation"
                className={`flex h-10 w-10 items-center justify-center rounded-xl transition ${
                  isDark
                    ? "text-emerald-200 hover:bg-[#151225]"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <Plus size={21} />
              </button>
            )}

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((open) => !open)}
                aria-label="Open chat menu"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                title="More options"
                className={`flex h-10 w-10 items-center justify-center rounded-xl transition ${
                  isDark
                    ? "text-emerald-200 hover:bg-[#151225]"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <MoreVertical size={20} />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  aria-label="Chat options"
                  className={`absolute right-0 top-[calc(100%+8px)] z-50 w-52 origin-top-right rounded-2xl p-2 shadow-xl ring-1 chat-pop-in ${
                    isDark
                      ? "bg-[#201A35] text-[#F5F3FF] shadow-black/40 ring-[#302844]"
                      : "bg-white text-[#191329] shadow-slate-900/15 ring-[#E8E2F0]"
                  }`}
                >
                  {onOpenUpdate && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenUpdate();
                      }}
                      className={`hidden w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition md:flex ${
                        isDark ? "hover:bg-white/[0.07]" : "hover:bg-[#F1EDFA]"
                      }`}
                    >
                      <RefreshCw size={17} className="text-emerald-600" />
                      Updates
                    </button>
                  )}
                  {onOpenSettings && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenSettings();
                      }}
                      className={`hidden w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition md:flex ${
                        isDark ? "hover:bg-white/[0.07]" : "hover:bg-[#F1EDFA]"
                      }`}
                    >
                      <Settings size={17} className="text-emerald-600" />
                      Settings
                    </button>
                  )}
                  {onNewGroup && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onNewGroup();
                      }}
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition ${
                        isDark ? "hover:bg-white/[0.07]" : "hover:bg-[#F1EDFA]"
                      }`}
                    >
                      <Users size={17} className="text-emerald-600" />
                      Create group
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ACCOUNT */}

      </div>

      {/* SEARCH */}

      <div className="px-5 pb-4">
        <div
          className={`flex h-11 items-center gap-3 rounded-xl px-3 ${
            isDark
              ? "bg-[#151225]"
              : "bg-slate-100"
          }`}
        >
          <Search
            size={18}
            className={
              isDark
                ? "text-emerald-200/60"
                : "text-slate-400"
            }
          />

          <input
            type="search"
            value={search}
            onChange={(event) =>
              setSearch(event.target.value)
            }
            placeholder="Search conversations..."
            aria-label="Search conversations"
            className={`w-full bg-transparent text-sm outline-none placeholder:text-slate-400 ${
              isDark
                ? "text-white"
                : "text-slate-900"
            }`}
          />
        </div>
      </div>

      {/* CHAT FILTERS */}

      <div
        role="group"
        aria-label="Filter conversations"
        className="grid grid-cols-4 gap-2 px-5 pb-4"
      >
        {(
          [
            ["all", "All"],
            ["members", "Members"],
            ["groups", "Groups"],
            ["unread", "Unread"],
          ] as const
        ).map(([filter, label]) => {
          const isActive = chatFilter === filter;

          return (
            <button
              key={filter}
              type="button"
              aria-pressed={isActive}
              onClick={() => setChatFilter(filter)}
              className={`rounded-full px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
                isActive
                  ? "bg-[#7C3AED] text-white shadow-sm"
                  : isDark
                    ? "bg-[#151225] text-[#AAA3BB] hover:bg-[#201A35] hover:text-[#F5F3FF]"
                    : "bg-[#F1EDFA] text-[#706B80] hover:bg-[#E9DDFB] hover:text-[#191329]"
              }`}
            >
              {label}
              {filter === "unread" && totalUnreadCount > 0 && (
                <span
                  className={`ml-1 inline-flex min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-bold ${
                    isActive
                      ? "bg-white/20 text-white"
                      : "bg-[#7C3AED] text-white"
                  }`}
                >
                  {totalUnreadCount > 99 ? "99+" : totalUnreadCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* SECTION TITLE */}

      <div className="flex items-center justify-between px-5 pb-3">
        <h2
          className={`text-xs font-bold uppercase tracking-wider ${
            isDark
              ? "text-emerald-200/60"
              : "text-slate-400"
          }`}
        >
          Conversations
        </h2>

        <span
          className={`text-xs ${
            isDark
              ? "text-emerald-200/50"
              : "text-slate-400"
          }`}
        >
          {filteredChats.length}
        </span>
      </div>

      {/* CHAT LIST */}

      <div className="chat-list-scrollbar min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        {isLoading ? (
          <div className="space-y-3 px-2">
            {Array.from({ length: 6 }).map((_, index) => (
              <div
                key={index}
                className="flex animate-pulse items-center gap-3 p-3"
              >
                <div
                  className={`h-12 w-12 rounded-full ${
                    isDark
                      ? "bg-[#302844]"
                      : "bg-slate-200"
                  }`}
                />

                <div className="flex-1 space-y-2">
                  <div
                    className={`h-3 w-2/3 rounded ${
                      isDark
                        ? "bg-[#302844]"
                        : "bg-slate-200"
                    }`}
                  />

                  <div
                    className={`h-2.5 w-1/2 rounded ${
                      isDark
                        ? "bg-[#302844]"
                        : "bg-slate-200"
                    }`}
                  />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="px-4 py-8 text-center">
            <p className="text-sm font-semibold text-red-500">
              Could not load linked members
            </p>

            <p className="mt-2 break-words text-xs text-slate-500">
              {error}
            </p>
          </div>
        ) : filteredChats.length === 0 ? (
          <div className="flex flex-col items-center px-5 py-12 text-center">
            <div
              className={`mb-4 flex h-14 w-14 items-center justify-center rounded-2xl ${
                isDark
                  ? "bg-[#151225] text-emerald-300"
                  : "bg-emerald-50 text-emerald-600"
              }`}
            >
              <MessageCircle size={25} />
            </div>

            <h3 className="text-sm font-semibold">
              {search
                ? "No results found"
                : chatFilter === "members"
                  ? "No members yet"
                  : chatFilter === "groups"
                    ? "No groups yet"
                    : chatFilter === "unread"
                      ? "No unread conversations"
                    : "No conversations yet"}
            </h3>

            <p
              className={`mt-2 max-w-[220px] text-xs leading-5 ${
                isDark ? "text-emerald-100/50" : "text-slate-500"
              }`}
            >
              {search
                ? "Try searching with another name."
                : chatFilter === "members"
                  ? "Members connected to your account will appear here."
                  : chatFilter === "groups"
                    ? "Groups connected to your account will appear here."
                    : chatFilter === "unread"
                      ? "New messages will appear here."
                    : "Members and groups connected to your account will appear here."}
            </p>
          </div>
        ) : (
          <>
            {activityError && (
              <p
                role="alert"
                className="mx-3 mb-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
              >
                Could not sort recent chats: {activityError}
              </p>
            )}
            <div className="space-y-1">
              {filteredChats.map((chat) => {
                const active =
                  selectedChatId === chat.id;

                const unread = chat.unreadCount ?? 0;
                const isGroup = chat.kind === "group";

                return (
                  <div
                    key={chat.id}
                    className={`flex w-full items-center gap-3 rounded-2xl p-3 text-left transition ${
                      active
                        ? isDark
                          ? "bg-[#452577]"
                          : "bg-emerald-50"
                        : isDark
                          ? "hover:bg-[#151225]"
                          : "hover:bg-slate-50"
                    }`}
                  >
                    <button
                      type="button"
                      aria-label={`View ${chat.title} profile`}
                      aria-haspopup="dialog"
                      onClick={() => setProfileChat(chat)}
                      className="shrink-0 rounded-full outline-none transition hover:scale-[1.03] focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
                    >
                      <Avatar
                        name={chat.title}
                        url={chat.avatarUrl}
                        online={!isGroup && chat.isOnline}
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => onSelectChat(chat.id)}
                      aria-pressed={active}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="truncate text-sm font-semibold">
                            {chat.title}
                          </span>

                          {chat.kind === "group" && (
                            <Users
                              size={13}
                              className="shrink-0 text-emerald-500"
                            />
                          )}

                          {chat.kind === "support" && (
                            <Headphones
                              size={13}
                              className="shrink-0 text-emerald-500"
                            />
                          )}
                        </div>

                        <span
                          className={`shrink-0 text-[10px] ${
                            unread > 0
                              ? isDark
                                ? "font-semibold text-[#A78BFA]"
                                : "font-semibold text-[#7C3AED]"
                              : isDark
                                ? "text-emerald-100/40"
                                : "text-slate-400"
                          }`}
                        >
                          {formatChatTime(chat.lastMessageAt)}
                        </span>
                      </div>

                      <div className="mt-1 flex items-center justify-between gap-2">
                        <p
                          className={`truncate text-xs ${
                            isDark
                              ? "text-emerald-100/50"
                              : "text-slate-500"
                          }`}
                        >
                          {chat.preview ||
                            (chat.kind === "group"
                              ? "Group conversation"
                              : chat.kind === "support"
                                ? "Support conversation"
                                : "Start a conversation")}
                        </p>

                        {unread > 0 && (
                          <span
                            aria-label={`${unread} unread messages`}
                            title={`${unread} unread messages`}
                            className={`flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[10px] font-bold ${
                              isDark
                                ? "bg-[#A78BFA] text-[#090714] shadow-sm shadow-[#A78BFA]/25"
                                : "bg-[#7C3AED] text-white shadow-sm shadow-[#7C3AED]/25"
                            }`}
                          >
                            {unread > 99 ? "99+" : unread}
                          </span>
                        )}
                      </div>

                      {chat.kind === "group" &&
                        typeof chat.membersCount === "number" && (
                          <p
                            className={`mt-1 text-[10px] ${
                              isDark
                                ? "text-emerald-200/40"
                                : "text-slate-400"
                            }`}
                          >
                            {typeof chat.onlineMembersCount === "number"
                              ? `${chat.onlineMembersCount} online · ${chat.membersCount} members`
                              : `${chat.membersCount} members`}
                          </p>
                        )}
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {profileChat && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 p-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) setProfileChat(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="conversation-profile-title"
            className={`chat-pop-in w-full max-w-sm rounded-3xl border p-6 shadow-2xl ${
              isDark
                ? "border-[#302844] bg-[#151225] text-[#F5F3FF]"
                : "border-[#E8E2F0] bg-white text-[#191329]"
            }`}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="conversation-profile-title"
                  className="text-base font-bold"
                >
                  {profileChat.kind === "group"
                    ? "Group details"
                    : "Member profile"}
                </h2>
                <p className={`mt-1 text-xs ${isDark ? "text-[#AAA3BB]" : "text-[#706B80]"}`}>
                  {profileChat.kind === "group"
                    ? "Group conversation"
                    : profileStatus}
                </p>
              </div>
              <button
                type="button"
                autoFocus
                aria-label="Close profile"
                onClick={() => setProfileChat(null)}
                className={`flex size-9 items-center justify-center rounded-full transition ${
                  isDark
                    ? "text-[#AAA3BB] hover:bg-white/[0.07]"
                    : "text-[#706B80] hover:bg-[#F1EDFA]"
                }`}
              >
                <X size={18} />
              </button>
            </div>

            <div className="mt-6 flex flex-col items-center text-center">
              {profileAvatarUrl ? (
                <button
                  type="button"
                  aria-label={`View larger photo of ${profileChat.title}`}
                  onClick={() =>
                    setExpandedPhoto({
                      url: profileAvatarUrl,
                      name: profileChat.title,
                    })
                  }
                  className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
                >
                  <Avatar
                    name={profileChat.title}
                    url={profileAvatarUrl}
                    size="large"
                  />
                </button>
              ) : (
                <Avatar name={profileChat.title} size="large" />
              )}
              <h3 className="mt-3 max-w-full truncate text-lg font-bold">
                {profileChat.title}
              </h3>
            </div>

            <div
              className={`mt-5 space-y-3 rounded-2xl p-4 text-sm ${
                isDark ? "bg-[#090714]" : "bg-[#F8F7FC]"
              }`}
            >
              {profileChat.kind === "group" ? (
                <>
                  <div>
                    <p className={`text-xs ${isDark ? "text-[#AAA3BB]" : "text-[#706B80]"}`}>
                      Description
                    </p>
                    <p className="mt-1 break-words">
                      {profileChat.subtitle || "No group description"}
                    </p>
                  </div>
                  <div>
                    <p className={`text-xs ${isDark ? "text-[#AAA3BB]" : "text-[#706B80]"}`}>
                      Members
                    </p>
                    <p className="mt-1">{profileStatus}</p>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <p className={`text-xs ${isDark ? "text-[#AAA3BB]" : "text-[#706B80]"}`}>
                      Email
                    </p>
                    <p className="mt-1 break-all">
                      {profileChat.subtitle || "No email available"}
                    </p>
                  </div>
                  {profileChat.phoneNumber && (
                    <div>
                      <p className={`text-xs ${isDark ? "text-[#AAA3BB]" : "text-[#706B80]"}`}>
                        Phone
                      </p>
                      <p className="mt-1">{profileChat.phoneNumber}</p>
                    </div>
                  )}
                  <div>
                    <p className={`text-xs ${isDark ? "text-[#AAA3BB]" : "text-[#706B80]"}`}>
                      Status
                    </p>
                    <p className="mt-1">{profileStatus}</p>
                  </div>
                </>
              )}
            </div>
          </section>
        </div>
      )}

      {expandedPhoto && (
        <div
          className="fixed inset-0 z-[140] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) setExpandedPhoto(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label={`${expandedPhoto.name}'s profile photo`}
            className="relative h-[min(80vh,640px)] w-full max-w-[640px] rounded-2xl bg-black/20"
          >
            <button
              type="button"
              autoFocus
              aria-label="Close enlarged photo"
              onClick={() => setExpandedPhoto(null)}
              className="absolute right-3 top-3 z-10 flex size-10 items-center justify-center rounded-full bg-black/55 text-white transition hover:bg-black/75"
            >
              <X size={20} />
            </button>
            <div
              role="img"
              aria-label={expandedPhoto.name}
              className="h-full w-full rounded-2xl"
              style={{
                backgroundImage: `url("${expandedPhoto.url}")`,
                backgroundPosition: "center",
                backgroundRepeat: "no-repeat",
                backgroundSize: "contain",
              }}
            />
          </section>
        </div>
      )}

    </aside>
  );
}