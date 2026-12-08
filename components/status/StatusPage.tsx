
"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";

import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock3,
  ImagePlus,
  Loader2,
  Music2,
  Pause,
  Plus,
  Play,
  Send,
  Sparkles,
  Trash2,
  Video,
  X,
} from "lucide-react";

import { supabase } from "@/lib/supabase";
import { parseGetMembersResult } from "@/lib/parseGetMembersResult";

import ExpireSelector from "./ExpireSelector";

import StatusHome, {
  type StatusAttachment,
  type StatusGroup,
  type StatusItem,
  type StatusPerson,
} from "./StatusHome";

const db = supabase as any;

const STORAGE_BUCKET = "attachments";

const MAX_MEDIA_FILES = 10;
const DEFAULT_EXPIRY = 24 * 60;
const SIGNED_URL_SECONDS = 7 * 24 * 60 * 60;

const BACKGROUNDS = [
  {
    name: "Purple",
    value: "linear-gradient(135deg, #312E81 0%, #7C3AED 55%, #C084FC 100%)",
  },
  {
    name: "Pink",
    value: "linear-gradient(135deg, #831843 0%, #BE185D 55%, #9D174D 100%)",
  },
  {
    name: "Lime",
    value: "linear-gradient(135deg, #365314 0%, #4D7C0F 55%, #3F6212 100%)",
  },
  {
    name: "Green",
    value: "linear-gradient(135deg, #064E3B 0%, #047857 55%, #065F46 100%)",
  },
  {
    name: "Yellow",
    value: "linear-gradient(135deg, #713F12 0%, #A16207 55%, #854D0E 100%)",
  },
  {
    name: "Coral",
    value: "linear-gradient(135deg, #7C2D12 0%, #C2410C 55%, #9A3412 100%)",
  },
];

type StatusPageProps = {
  userId: string;
  currentUserName?: string;
  currentUserAvatar?: string | null;
  isDark: boolean;
  onBack?: () => void;
  onOverlayVisibilityChange?: (open: boolean) => void;
};

type RawProfile = {
  user_id: string;
  full_name?: string | null;
  profile_image?: string | null;
  avatar_url?: string | null;
  profile_picture?: string | null;
  name?: string | null;
};

type RawStatus = {
  id: string;
  user_id: string;
  attachments: unknown;
  content: string | null;
  created_at: string;
  expire_at: string;
};

type ViewerSlide = {
  status: StatusItem;
  media: StatusAttachment | null;
  music: StatusAttachment | null;
  style: StatusAttachment | null;
};

type StatusCacheEntry = {
  groups: StatusGroup[];
  updatedAt: number;
  currentUserName: string;
  currentUserAvatar: string | null;
};

const STATUS_CACHE_TTL_MS = 30_000;
const statusCache = new Map<string, StatusCacheEntry>();

function getStatusErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message;
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string" &&
    error.message
  ) {
    return error.message;
  }
  if (typeof error === "string" && error.trim()) return error;
  return fallback;
}

function getProfileAvatar(profile: RawProfile) {
  return (
    profile.profile_image ||
    profile.avatar_url ||
    profile.profile_picture ||
    null
  );
}

function getProfileName(profile: RawProfile) {
  return (
    profile.full_name ||
    profile.name ||
    "Member"
  );
}

function getInitial(name: string) {
  return name.trim().charAt(0).toUpperCase() || "U";
}

function isVideoAttachment(
  attachment: StatusAttachment | null
) {
  if (!attachment) return false;

  return (
    attachment.type?.startsWith("video/") ||
    /\.(mp4|webm|mov|m4v)$/i.test(attachment.name || "")
  );
}

function formatTime(date: string) {
  return new Date(date).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getAttachmentArray(value: unknown): StatusAttachment[] {
  if (!Array.isArray(value)) return [];

  return value.filter(
    (item): item is StatusAttachment =>
      item !== null && typeof item === "object"
  );
}

async function getSignedAttachments(
  rawAttachments: StatusAttachment[]
): Promise<StatusAttachment[]> {
  const results = await Promise.all(
    rawAttachments.map(async (attachment) => {
      // Text presentation metadata does not need a file URL.
      if (attachment.kind === "style") {
        return attachment;
      }

      // Support old records containing a directly stored URL.
      if (!attachment.path) {
        return {
          ...attachment,
          signedUrl:
            attachment.signedUrl ||
            (attachment as StatusAttachment & { url?: string }).url,
        };
      }

      const bucket = attachment.bucket || STORAGE_BUCKET;

      const { data, error } = await db.storage
        .from(bucket)
        .createSignedUrl(
          attachment.path,
          SIGNED_URL_SECONDS
        );

      if (error) {
        console.error(
          "Unable to create status file URL:",
          error.message
        );

        return attachment;
      }

      return {
        ...attachment,
        signedUrl: data?.signedUrl || undefined,
      };
    })
  );

  return results;
}

function Avatar({
  name,
  image,
}: {
  name: string;
  image: string | null;
}) {
  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-[#7C3AED] to-[#201A35] text-sm font-bold text-white">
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

export default function StatusPage({
  userId,
  currentUserName = "You",
  currentUserAvatar = null,
  isDark,
  onBack,
  onOverlayVisibilityChange,
}: StatusPageProps) {
  // -------------------------------------------------------
  // STATUS DATA
  // -------------------------------------------------------

  const [groups, setGroups] = useState<StatusGroup[]>(
    () => statusCache.get(userId)?.groups ?? []
  );
  const [loading, setLoading] = useState(
    () => !statusCache.has(userId)
  );
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const currentUser: StatusPerson = {
    user_id: userId,
    full_name: currentUserName,
    avatar_url: currentUserAvatar,
  };

  // -------------------------------------------------------
  // CREATE STATUS STATE
  // -------------------------------------------------------

  const [composerOpen, setComposerOpen] = useState(false);
  const [composerStep, setComposerStep] = useState<"content" | "expiry">(
    "content"
  );

  const [mediaFiles, setMediaFiles] = useState<File[]>([]);
  const [musicFile, setMusicFile] = useState<File | null>(null);

  const [mediaPreviews, setMediaPreviews] = useState<string[]>([]);

  const [content, setContent] = useState("");

  const [expiryMinutes, setExpiryMinutes] =
    useState(DEFAULT_EXPIRY);

  const [selectedBackground, setSelectedBackground] =
    useState(BACKGROUNDS[0].value);

  const [uploading, setUploading] = useState(false);

  const mediaInputRef = useRef<HTMLInputElement>(null);
  const musicInputRef = useRef<HTMLInputElement>(null);
  const contentTextareaRef = useRef<HTMLTextAreaElement>(null);
  const musicAudioRef = useRef<HTMLAudioElement>(null);
  const [isMusicPlaying, setIsMusicPlaying] = useState(false);

  useEffect(() => {
    const textarea = contentTextareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${textarea.scrollHeight}px`;
  }, [composerStep, content]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // -------------------------------------------------------
  // VIEWER STATE
  // -------------------------------------------------------

  const [viewerUserId, setViewerUserId] =
    useState<string | null>(null);

  const [viewerIndex, setViewerIndex] = useState(0);
  const viewerIndexRef = useRef(0);

  const [viewerProgress, setViewerProgress] = useState(0);

  useEffect(() => {
    onOverlayVisibilityChange?.(composerOpen || Boolean(viewerUserId));
  }, [composerOpen, onOverlayVisibilityChange, viewerUserId]);

  useEffect(
    () => () => onOverlayVisibilityChange?.(false),
    [onOverlayVisibilityChange]
  );

  // -------------------------------------------------------
  // LOAD MEMBERS AND THEIR ACTIVE STATUSES
  // -------------------------------------------------------

  const loadEverything = useCallback(async (
    { force = false }: { force?: boolean } = {}
  ) => {
    if (!userId) return;

    const cached = statusCache.get(userId);
    const matchesCurrentUser =
      cached?.currentUserName === currentUserName &&
      cached.currentUserAvatar === currentUserAvatar;

    if (cached && matchesCurrentUser) {
      setGroups(cached.groups);
      if (!force && Date.now() - cached.updatedAt < STATUS_CACHE_TTL_MS) {
        setLoading(false);
        return;
      }
    }

    try {
      setLoading(true);
      setError(null);

      // Retrieve linked profiles using your existing function.
      const {
        data: membersData,
        error: membersError,
      } = await db.rpc("getMembers", {
        p_user_id: userId,
      });

      if (membersError) {
        throw membersError;
      }

      const parsedMembers =
        membersData === null
          ? { members: [] }
          : parseGetMembersResult(membersData);
      const linkedMembers: RawProfile[] = await Promise.all(
        parsedMembers.members.map(async (member) => {
          const imagePath = member.profile_image;
          if (!imagePath || /^https?:\/\//i.test(imagePath)) {
            return {
              user_id: member.user_id,
              full_name: member.full_name,
              profile_image: imagePath ?? null,
            };
          }

          const { data: signedImage, error: signedImageError } =
            await db.storage
              .from(STORAGE_BUCKET)
              .createSignedUrl(imagePath, 60 * 60);

          if (signedImageError) {
            console.error(
              "Could not create a status profile image URL:",
              signedImageError
            );
            return {
              user_id: member.user_id,
              full_name: member.full_name,
              profile_image: null,
            };
          }

          return {
            user_id: member.user_id,
            full_name: member.full_name,
            profile_image: signedImage.signedUrl,
          };
        })
      );

      // The current user must always be included.
      const allProfiles: RawProfile[] = [
        {
          user_id: userId,
          full_name: currentUserName,
          profile_image: currentUserAvatar,
        },
        ...linkedMembers,
      ];

      const uniqueProfiles = new Map<string, RawProfile>();

      for (const profile of allProfiles) {
        if (profile.user_id) {
          uniqueProfiles.set(profile.user_id, profile);
        }
      }

      const userIds = Array.from(uniqueProfiles.keys());

      if (userIds.length === 0) {
        statusCache.set(userId, {
          groups: [],
          updatedAt: Date.now(),
          currentUserName,
          currentUserAvatar,
        });
        setGroups([]);
        return;
      }

      // Get unexpired statuses belonging to these users.
      const {
        data: statusRows,
        error: statusError,
      } = await db
        .from("status")
        .select(
          "id, user_id, attachments, content, created_at, expire_at"
        )
        .in("user_id", userIds)
        .gt("expire_at", new Date().toISOString())
        .order("created_at", { ascending: true });

      if (statusError) {
        throw statusError;
      }

      const rawRows = (statusRows || []) as RawStatus[];

      // Generate temporary viewing URLs for private Storage files.
      const hydratedRows = await Promise.all(
        rawRows.map(async (row) => {
          const attachments = getAttachmentArray(
            row.attachments
          );

          const signedAttachments =
            await getSignedAttachments(attachments);

          const status: StatusItem = {
            id: row.id,
            user_id: row.user_id,
            attachments: signedAttachments,
            content: row.content,
            created_at: row.created_at,
            expire_at: row.expire_at,
          };

          return status;
        })
      );

      // Group status rows by their owner.
      const grouped = new Map<string, StatusItem[]>();

      for (const status of hydratedRows) {
        const existing = grouped.get(status.user_id) || [];

        existing.push(status);

        grouped.set(status.user_id, existing);
      }

      const nextGroups: StatusGroup[] = [];

      for (const [ownerId, profile] of uniqueProfiles) {
        const statuses = grouped.get(ownerId) || [];

        if (ownerId !== userId && statuses.length === 0) {
          continue;
        }

        const latest =
          statuses.length > 0
            ? statuses[statuses.length - 1].created_at
            : "";

        let hasUnseen = false;

        if (ownerId !== userId && latest) {
          const seenKey =
            `chat-status-seen-${userId}-${ownerId}`;

          const lastSeen =
            typeof window !== "undefined"
              ? localStorage.getItem(seenKey)
              : null;

          hasUnseen =
            !lastSeen ||
            new Date(latest).getTime() >
              new Date(lastSeen).getTime();
        }

        nextGroups.push({
          user_id: ownerId,
          full_name: getProfileName(profile),
          avatar_url: getProfileAvatar(profile),
          statuses,
          hasUnseen,
        });
      }

      // Show the newest person's update first.
      nextGroups.sort((a, b) => {
        const aLatest =
          a.statuses[a.statuses.length - 1]?.created_at || "";

        const bLatest =
          b.statuses[b.statuses.length - 1]?.created_at || "";

        return (
          new Date(bLatest || 0).getTime() -
          new Date(aLatest || 0).getTime()
        );
      });

      statusCache.set(userId, {
        groups: nextGroups,
        updatedAt: Date.now(),
        currentUserName,
        currentUserAvatar,
      });
      setGroups(nextGroups);
    } catch (err) {
      console.error("Status loading error:", err);
      setError(getStatusErrorMessage(err, "Unable to load statuses."));
    } finally {
      setLoading(false);
    }
  }, [userId, currentUserName, currentUserAvatar]);

  // Initial load.
  useEffect(() => {
    void loadEverything();
  }, [loadEverything]);

  // -------------------------------------------------------
  // REALTIME SUBSCRIPTION
  // -------------------------------------------------------

  useEffect(() => {
    if (!userId) return;

    const channel = db
      .channel(`status-feed-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "status",
        },
        () => {
          // Reload members' statuses whenever an accessible
          // status row is inserted, updated or deleted.
          void loadEverything({ force: true });
        }
      )
      .subscribe((status: string) => {
        if (status === "CHANNEL_ERROR") {
          console.error(
            "Status Realtime subscription failed."
          );
        }
      });

    return () => {
      void db.removeChannel(channel);
    };
  }, [userId, loadEverything]);

  // -------------------------------------------------------
  // MEDIA PREVIEWS
  // -------------------------------------------------------

  useEffect(() => {
    const urls = mediaFiles.map((file) =>
      URL.createObjectURL(file)
    );

    setMediaPreviews(urls);

    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [mediaFiles]);

  // -------------------------------------------------------
  // OPEN AND MARK STATUS AS VIEWED
  // -------------------------------------------------------

  const openStatus = (targetUserId: string) => {
    const targetGroup = groups.find(
      (group) => group.user_id === targetUserId
    );

    if (!targetGroup || targetGroup.statuses.length === 0) {
      return;
    }

    const lastStatus =
      targetGroup.statuses[
        targetGroup.statuses.length - 1
      ];

    const seenKey =
      `chat-status-seen-${userId}-${targetUserId}`;

    localStorage.setItem(
      seenKey,
      lastStatus.created_at
    );

    const cached = statusCache.get(userId);
    if (cached) {
      statusCache.set(userId, {
        ...cached,
        groups: cached.groups.map((group) =>
          group.user_id === targetUserId
            ? { ...group, hasUnseen: false }
            : group
        ),
      });
    }

    setGroups((previous) =>
      previous.map((group) =>
        group.user_id === targetUserId
          ? { ...group, hasUnseen: false }
          : group
      )
    );

    const newestOwnStatusIndex =
      targetUserId === userId
        ? targetGroup.statuses.slice(0, -1).reduce(
            (slideCount, status) =>
              slideCount +
              Math.max(
                1,
                status.attachments.filter(
                  (attachment) => attachment.kind === "media"
                ).length
              ),
            0
          )
        : 0;

    viewerIndexRef.current = newestOwnStatusIndex;
    setViewerIndex(newestOwnStatusIndex);
    setViewerProgress(0);
    setViewerUserId(targetUserId);
  };

  // -------------------------------------------------------
  // SELECT FILES
  // -------------------------------------------------------

  const handleMediaSelection = (
    event: ChangeEvent<HTMLInputElement>
  ) => {
    const selected = Array.from(
      event.target.files || []
    );

    const validFiles = selected.filter(
      (file) =>
        file.type.startsWith("image/") ||
        file.type.startsWith("video/")
    );

    if (validFiles.length !== selected.length) {
      setNotice(
        "Only image and video files are supported here."
      );
    }

    const availableSlots = MAX_MEDIA_FILES - mediaFiles.length;
    if (validFiles.length > availableSlots) {
      setNotice(`You can add up to ${MAX_MEDIA_FILES} media files.`);
    }

    setMediaFiles((previous) => [
      ...previous,
      ...validFiles.slice(0, availableSlots),
    ]);

    event.target.value = "";
  };

  const removeMedia = (index: number) => {
    setMediaFiles((previous) =>
      previous.filter((_, i) => i !== index)
    );
  };

  const handleMusicSelection = (
    event: ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0] || null;

    if (file && !file.type.startsWith("audio/")) {
      setNotice("Please select an audio file.");
      event.target.value = "";
      return;
    }

    setMusicFile(file);
    event.target.value = "";
  };

  // -------------------------------------------------------
  // RESET COMPOSER
  // -------------------------------------------------------

  const resetComposer = () => {
    setMediaFiles([]);
    setMusicFile(null);
    setContent("");
    setExpiryMinutes(DEFAULT_EXPIRY);
    setSelectedBackground(BACKGROUNDS[0].value);
    setComposerStep("content");
    setComposerOpen(false);

    if (mediaInputRef.current) {
      mediaInputRef.current.value = "";
    }

    if (musicInputRef.current) {
      musicInputRef.current.value = "";
    }
  };

  // -------------------------------------------------------
  // CREATE STATUS
  // -------------------------------------------------------

  const handleCreateStatus = async (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();

    if (!userId) {
      setError("You must be logged in to post a status.");
      return;
    }

    if (!content.trim() && mediaFiles.length === 0) {
      setError(
        "Add some text, a photo or a video first."
      );
      return;
    }

    if (mediaFiles.length > MAX_MEDIA_FILES) {
      setError(
        `You can upload up to ${MAX_MEDIA_FILES} media files at once.`
      );
      return;
    }

    setUploading(true);
    setError(null);
    setNotice(null);

    const uploadedPaths: string[] = [];

    try {
      const fileAttachments: StatusAttachment[] = [];

      // Upload media one at a time to avoid unnecessary
      // memory and network pressure.
      for (const file of mediaFiles) {
        const safeName = file.name
          .normalize("NFKD")
          .replace(/[^a-zA-Z0-9._-]/g, "_")
          .slice(0, 100);

        const path =
          `${userId}/status/${Date.now()}-` +
          `${crypto.randomUUID()}-${safeName}`;

        const { error: uploadError } = await db.storage
          .from(STORAGE_BUCKET)
          .upload(path, file, {
            cacheControl: "3600",
            upsert: false,
            contentType:
              file.type || "application/octet-stream",
          });

        if (uploadError) {
          throw uploadError;
        }

        uploadedPaths.push(path);

        fileAttachments.push({
          kind: "media",
          bucket: STORAGE_BUCKET,
          path,
          name: file.name,
          type: file.type,
          size: file.size,
        });
      }

      // Upload optional background music.
      if (musicFile) {
        const safeMusicName = musicFile.name
          .normalize("NFKD")
          .replace(/[^a-zA-Z0-9._-]/g, "_")
          .slice(0, 100);

        const musicPath =
          `${userId}/status/${Date.now()}-` +
          `${crypto.randomUUID()}-${safeMusicName}`;

        const { error: musicError } = await db.storage
          .from(STORAGE_BUCKET)
          .upload(musicPath, musicFile, {
            cacheControl: "3600",
            upsert: false,
            contentType:
              musicFile.type || "application/octet-stream",
          });

        if (musicError) {
          throw musicError;
        }

        uploadedPaths.push(musicPath);

        fileAttachments.push({
          kind: "music",
          bucket: STORAGE_BUCKET,
          path: musicPath,
          name: musicFile.name,
          type: musicFile.type,
          size: musicFile.size,
        });
      }

      // Presentation information is kept in the same
      // JSONB attachments array, so we don't have to
      // change your existing createStatus function.
      const attachmentsPayload = [
        ...fileAttachments,
        {
          kind: "style",
          background: selectedBackground,
        },
      ];

      // Calculate this post's expiration independently.
      const expireAt = new Date(
        Date.now() + expiryMinutes * 60_000
      ).toISOString();

      // Call your existing Supabase function.
      const { error: rpcError } = await db.rpc(
        "createStatus",
        {
          p_user_id: userId,
          p_attachments: attachmentsPayload,
          p_content: content.trim() || null,
          p_expire_at: expireAt,
        }
      );

      if (rpcError) {
        throw rpcError;
      }

      resetComposer();

      setNotice("Your status has been posted successfully.");

      // Immediately reload this user's status collection.
      await loadEverything({ force: true });
    } catch (err) {
      console.error("Status creation error:", err);

      // Clean up files uploaded before a failed RPC call.
      if (uploadedPaths.length > 0) {
        const { error: cleanupError } = await db.storage
          .from(STORAGE_BUCKET)
          .remove(uploadedPaths);

        if (cleanupError) {
          console.error(
            "Status upload cleanup failed:",
            cleanupError.message
          );
        }
      }

      setError(
        getStatusErrorMessage(err, "Unable to create your status.")
      );
    } finally {
      setUploading(false);
    }
  };

  // -------------------------------------------------------
  // PREPARE THE STATUS VIEWER
  // -------------------------------------------------------

  const viewerGroup = useMemo(
    () =>
      groups.find(
        (group) => group.user_id === viewerUserId
      ) || null,
    [groups, viewerUserId]
  );

  const viewerSlides = useMemo<ViewerSlide[]>(() => {
    if (!viewerGroup) return [];

    return viewerGroup.statuses.flatMap((status) => {
      const media = status.attachments.filter(
        (attachment) => attachment.kind === "media"
      );

      const music =
        status.attachments.find(
          (attachment) => attachment.kind === "music"
        ) || null;

      const style =
        status.attachments.find(
          (attachment) => attachment.kind === "style"
        ) || null;

      // Text-only status.
      if (media.length === 0) {
        return [
          {
            status,
            media: null,
            music,
            style,
          },
        ];
      }

      // Every attachment becomes a separate slide.
      return media.map((attachment) => ({
        status,
        media: attachment,
        music,
        style,
      }));
    });
  }, [viewerGroup]);

  const currentSlide = viewerSlides[viewerIndex] || null;

  useEffect(() => {
    setIsMusicPlaying(
      Boolean(musicAudioRef.current && !musicAudioRef.current.paused)
    );
  }, [currentSlide?.status.id]);

  const goNext = useCallback(() => {
    const nextIndex = viewerIndexRef.current + 1;
    if (nextIndex >= viewerSlides.length) {
      viewerIndexRef.current = 0;
      setViewerIndex(0);
      setViewerUserId(null);
      return;
    }

    viewerIndexRef.current = nextIndex;
    setViewerIndex(nextIndex);
    setViewerProgress(0);
  }, [viewerSlides.length]);

  const goPrevious = () => {
    const previousIndex = Math.max(0, viewerIndexRef.current - 1);
    if (previousIndex !== viewerIndexRef.current) {
      viewerIndexRef.current = previousIndex;
      setViewerIndex(previousIndex);
      setViewerProgress(0);
    }
  };

  // Images and text advance after five seconds.
  // Videos do not use this timer: their onEnded event
  // is responsible for advancing to the next slide.
  useEffect(() => {
    if (!viewerUserId || !currentSlide) return;

    setViewerProgress(0);

    if (isVideoAttachment(currentSlide.media)) {
      return;
    }

    const frame = requestAnimationFrame(() => {
      setViewerProgress(100);
    });

    const slideIndex = viewerIndex;
    const timer = window.setTimeout(() => {
      if (viewerIndexRef.current === slideIndex) {
        goNext();
      }
    }, 5000);

    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [
    viewerUserId,
    viewerIndex,
    currentSlide?.status.id,
    currentSlide?.media?.path,
    viewerSlides.length,
    goNext,
  ]);

  // If all statuses expire while a viewer is open,
  // close the viewer safely.
  useEffect(() => {
    if (viewerUserId && viewerSlides.length === 0) {
      viewerIndexRef.current = 0;
      setViewerUserId(null);
      setViewerIndex(0);
    }
  }, [viewerUserId, viewerSlides.length]);

  // -------------------------------------------------------
  // RENDER
  // -------------------------------------------------------

  return (
    <div
      className={`mobile-hide-scrollbars relative min-h-full w-full pb-28 md:pb-8 ${
        isDark
          ? "bg-[#090714] text-[#F5F3FF]"
          : "bg-[#F8F7FC] text-[#191329]"
      }`}
    >
      {/* Main status landing page */}
      <StatusHome
        currentUser={currentUser}
        groups={groups}
        loading={loading}
        isDark={isDark}
        onBack={onBack}
        onAddStatus={() => {
          setError(null);
          setNotice(null);
          setComposerStep("content");
          setComposerOpen(true);
        }}
        onOpenStatus={openStatus}
        onRefresh={() => void loadEverything({ force: true })}
      />

      {/* Error notification */}
      {error && (
        <div className="fixed bottom-5 left-4 right-4 z-[120] mx-auto flex max-w-xl items-center justify-between gap-3 rounded-2xl border border-red-400/20 bg-[#17131A] p-4 shadow-2xl">
          <p className="text-sm text-red-300">
            {error}
          </p>

          <button
            type="button"
            onClick={() => setError(null)}
            className="text-slate-400 hover:text-white"
          >
            <X size={17} />
          </button>
        </div>
      )}

      {/* Success notification */}
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed left-4 right-4 top-5 z-[130] mx-auto flex max-w-xl items-center justify-between gap-3 rounded-2xl border p-4 shadow-2xl ${
            isDark
              ? "border-[#A78BFA]/20 bg-[#201A35]"
              : "border-[#E8E2F0] bg-white"
          }`}
        >
          <div className="flex items-center gap-2">
            <Check size={17} className="text-[#7C3AED] dark:text-[#A78BFA]" />

            <p className={`text-sm ${
              isDark ? "text-[#F5F3FF]" : "text-[#191329]"
            }`}>
              {notice}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setNotice(null)}
            className={`${
              isDark
                ? "text-[#AAA3BB] hover:text-white"
                : "text-[#706B80] hover:text-[#191329]"
            }`}
          >
            <X size={17} />
          </button>
        </div>
      )}

      {/* ===================================================
          STATUS CREATOR
      =================================================== */}

      {composerOpen && (
        <div
          className={`fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto p-3 backdrop-blur-md sm:p-6 ${
            isDark ? "bg-[#090714]/75" : "bg-[#191329]/35"
          }`}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-status-title"
            className={`my-auto flex max-h-[calc(100dvh-1.5rem)] w-full max-w-2xl flex-col overflow-hidden rounded-[28px] border shadow-2xl sm:max-h-[calc(100dvh-3rem)] ${
              isDark
                ? "border-[#302844] bg-[#151225]"
                : "border-[#E8E2F0] bg-white"
            }`}
          >
            {/* Composer header */}
            <div className={`flex shrink-0 items-center justify-between border-b px-5 py-4 sm:px-7 ${
              isDark ? "border-[#302844]" : "border-[#E8E2F0]"
            }`}>
              <div className="flex items-center gap-3">
                <div className="flex size-11 items-center justify-center rounded-2xl bg-[#F1EDFA] text-[#7C3AED] dark:bg-[#201A35] dark:text-[#C4B5FD]">
                  <Sparkles size={20} />
                </div>

                <div>
                  <h2 id="create-status-title" className={`text-lg font-bold ${
                    isDark ? "text-[#F5F3FF]" : "text-[#191329]"
                  }`}>
                    Create a status
                  </h2>

                  <p className={`mt-0.5 text-xs ${
                    isDark ? "text-[#AAA3BB]" : "text-[#706B80]"
                  }`}>
                    {composerStep === "content"
                      ? "Step 1 of 2 · Add your moment"
                      : "Step 2 of 2 · Choose when it expires"}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={resetComposer}
                disabled={uploading}
                aria-label="Close status creator"
                className={`flex size-10 items-center justify-center rounded-xl transition disabled:opacity-40 ${
                  isDark
                    ? "text-[#AAA3BB] hover:bg-white/[0.07] hover:text-white"
                    : "text-[#706B80] hover:bg-[#F1EDFA] hover:text-[#191329]"
                }`}
              >
                <X size={20} />
              </button>
            </div>

            <form
              onSubmit={handleCreateStatus}
              className="min-h-0 overflow-y-auto p-5 sm:p-7"
            >
              {composerStep === "content" ? (
                <div className="space-y-5">
              {/* Profile */}
              <div className="flex items-center gap-3">
                <Avatar
                  name={currentUserName}
                  image={currentUserAvatar}
                />

                <div>
                  <p className={`text-sm font-bold ${
                    isDark ? "text-[#F5F3FF]" : "text-[#191329]"
                  }`}>
                    {currentUserName}
                  </p>

                  <p className={`text-xs ${
                    isDark ? "text-[#AAA3BB]" : "text-[#706B80]"
                  }`}>
                    Sharing a new status
                  </p>
                </div>
              </div>

              {/* Text content */}
              <div>
                <label className={`mb-2 block text-xs font-bold uppercase tracking-[0.15em] ${
                  isDark ? "text-[#AAA3BB]" : "text-[#706B80]"
                }`}>
                  Write something
                </label>

                <textarea
                  ref={contentTextareaRef}
                  value={content}
                  onChange={(event) =>
                    setContent(event.target.value)
                  }
                  maxLength={3000}
                  rows={3}
                  placeholder="What's happening?"
                  className={`max-h-56 min-h-14 w-full resize-none overflow-y-auto rounded-2xl border p-4 text-sm leading-7 outline-none transition focus:border-[#7C3AED] focus:ring-2 focus:ring-[#7C3AED]/15 ${
                    isDark
                      ? "border-[#302844] bg-[#090714] text-[#F5F3FF] placeholder:text-[#706B80]"
                      : "border-[#E8E2F0] bg-[#F8F7FC] text-[#191329] placeholder:text-[#AAA3BB]"
                  }`}
                />

                <p className={`mt-2 text-right text-[10px] ${
                  isDark ? "text-[#706B80]" : "text-[#AAA3BB]"
                }`}>
                  {content.length}/3000
                </p>
              </div>

              {/* Text backgrounds */}
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <label className={`text-xs font-bold uppercase tracking-[0.15em] ${
                    isDark ? "text-[#AAA3BB]" : "text-[#706B80]"
                  }`}>
                    Background style
                  </label>

                  <span className={`text-[10px] ${
                    isDark ? "text-[#706B80]" : "text-[#AAA3BB]"
                  }`}>
                    For text-only updates
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                  {BACKGROUNDS.map((background) => {
                    const selected =
                      selectedBackground === background.value;

                    return (
                      <button
                        key={background.name}
                        type="button"
                        title={background.name}
                        onClick={() =>
                          setSelectedBackground(background.value)
                        }
                        className={`relative h-14 overflow-hidden rounded-xl border-2 transition hover:scale-[1.03] ${
                          selected
                            ? "border-[#A78BFA] shadow-lg shadow-purple-500/20"
                            : isDark
                              ? "border-white/10"
                              : "border-[#E8E2F0]"
                        }`}
                        style={{
                          background: background.value,
                        }}
                      >
                        {selected && (
                          <span className="absolute inset-0 flex items-center justify-center">
                            <Check
                              size={19}
                              className="text-white drop-shadow-lg"
                            />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Media upload */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className={`text-xs font-bold uppercase tracking-[0.15em] ${
                    isDark ? "text-[#AAA3BB]" : "text-[#706B80]"
                  }`}>
                    Photos and videos
                  </label>

                  <span className={`text-[10px] ${
                    isDark ? "text-[#AAA3BB]" : "text-[#706B80]"
                  }`}>
                    {mediaFiles.length}/{MAX_MEDIA_FILES} selected
                  </span>
                </div>

                <input
                  ref={mediaInputRef}
                  type="file"
                  accept="image/*,video/*"
                  multiple
                  className="hidden"
                  onChange={handleMediaSelection}
                />

                <button
                  type="button"
                  disabled={
                    uploading ||
                    mediaFiles.length >= MAX_MEDIA_FILES
                  }
                  onClick={() =>
                    mediaInputRef.current?.click()
                  }
                  className="flex min-h-[96px] w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#A78BFA]/50 bg-[#F1EDFA]/60 text-[#6D28D9] transition hover:border-[#7C3AED] hover:bg-[#F1EDFA] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#201A35]/70 dark:text-[#C4B5FD]"
                >
                  <div className="flex size-10 items-center justify-center rounded-2xl bg-[#7C3AED]/10">
                    <ImagePlus size={20} />
                  </div>

                  <div className="text-center">
                    <p className="text-sm font-bold">
                      Add photos or videos
                    </p>

                    <p className={`mt-1 text-[10px] ${
                      isDark ? "text-[#AAA3BB]" : "text-[#706B80]"
                    }`}>
                      Select up to {MAX_MEDIA_FILES} files
                    </p>
                  </div>
                </button>

                {/* Selected file previews */}
                {mediaFiles.length > 0 && (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {mediaFiles.map((file, index) => (
                      <div
                        key={`${file.name}-${index}`}
                        className={`group relative overflow-hidden rounded-2xl border ${
                          isDark
                            ? "border-[#302844] bg-[#090714]"
                            : "border-[#E8E2F0] bg-[#F8F7FC]"
                        }`}
                      >
                        <div className="aspect-square">
                          {file.type.startsWith("video/") ? (
                            <video
                              src={mediaPreviews[index]}
                              muted
                              loop
                              autoPlay
                              playsInline
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <img
                              src={mediaPreviews[index]}
                              alt={file.name}
                              className="h-full w-full object-cover"
                            />
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 p-2">
                          {file.type.startsWith("video/") ? (
                            <Video size={12} className="text-[#7C3AED]" />
                          ) : (
                            <ImagePlus size={12} className="text-[#7C3AED]" />
                          )}

                          <span className={`min-w-0 flex-1 truncate text-[10px] ${
                            isDark ? "text-[#AAA3BB]" : "text-[#706B80]"
                          }`}>
                            {file.name}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => removeMedia(index)}
                          aria-label={`Remove ${file.name}`}
                          className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-xl bg-black/70 text-white transition hover:bg-red-500"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <details className={`rounded-2xl border ${
                isDark ? "border-[#302844]" : "border-[#E8E2F0]"
              }`}>
                <summary className={`cursor-pointer px-4 py-3 text-sm font-semibold ${
                  isDark ? "text-[#F5F3FF]" : "text-[#191329]"
                }`}>
                  Background music <span className="ml-1 text-xs font-normal text-[#706B80]">Optional</span>
                </summary>
                <div className="space-y-3 px-4 pb-4">
                <input
                  ref={musicInputRef}
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  onChange={handleMusicSelection}
                />

                <div className={`flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
                  isDark
                    ? "border-[#302844] bg-[#090714]"
                    : "border-[#E8E2F0] bg-[#F8F7FC]"
                }`}>
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#F1EDFA] text-[#7C3AED] dark:bg-[#201A35] dark:text-[#C4B5FD]">
                      <Music2 size={19} />
                    </div>

                    <div className="min-w-0">
                      <p className={`truncate text-sm font-semibold ${
                        isDark ? "text-[#F5F3FF]" : "text-[#191329]"
                      }`}>
                        {musicFile
                          ? musicFile.name
                          : "Add background music"}
                      </p>

                      <p className={`mt-1 text-[10px] ${
                        isDark ? "text-[#AAA3BB]" : "text-[#706B80]"
                      }`}>
                        Upload an audio file from your device
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {musicFile && (
                      <button
                        type="button"
                        onClick={() => setMusicFile(null)}
                        className="rounded-xl p-2 text-red-400 hover:bg-red-500/10"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        musicInputRef.current?.click()
                      }
                      disabled={uploading}
                      className="rounded-xl border border-[#A78BFA]/40 bg-[#F1EDFA] px-4 py-2.5 text-xs font-bold text-[#6D28D9] transition hover:bg-[#E9DDFB] disabled:opacity-40 dark:bg-[#201A35] dark:text-[#C4B5FD] dark:hover:bg-[#302844]"
                    >
                      {musicFile ? "Change" : "Choose music"}
                    </button>
                  </div>
                </div>
                </div>
              </details>

                  <button
                    type="button"
                    onClick={() => {
                      if (!content.trim() && mediaFiles.length === 0) {
                        setError("Add text or at least one photo or video first.");
                        return;
                      }
                      setError(null);
                      setComposerStep("expiry");
                    }}
                    className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#7C3AED] px-5 text-sm font-semibold text-white transition hover:bg-[#6D28D9]"
                  >
                    Continue to expiry
                    <ArrowRight size={17} />
                  </button>
                </div>
              ) : (
                <div className="space-y-5">
                  <ExpireSelector
                    valueMinutes={expiryMinutes}
                    onChange={setExpiryMinutes}
                    disabled={uploading}
                    isDark={isDark}
                  />

                  <div className={`rounded-2xl border p-4 ${
                    isDark
                      ? "border-[#302844] bg-[#090714]"
                      : "border-[#E8E2F0] bg-[#F8F7FC]"
                  }`}>
                    <p className={`text-xs font-semibold ${
                      isDark ? "text-[#F5F3FF]" : "text-[#191329]"
                    }`}>
                      Your status
                    </p>
                    <p className={`mt-1 line-clamp-2 text-sm ${
                      isDark ? "text-[#AAA3BB]" : "text-[#706B80]"
                    }`}>
                      {content.trim() || `${mediaFiles.length} photo${mediaFiles.length === 1 ? "" : "s"} or video${mediaFiles.length === 1 ? "" : "s"}`}
                    </p>
                  </div>

                  <div className="flex gap-3">
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => setComposerStep("content")}
                      className={`min-h-12 flex-1 rounded-xl border px-4 text-sm font-semibold transition disabled:opacity-50 ${
                        isDark
                          ? "border-[#302844] text-[#AAA3BB] hover:bg-white/[0.05]"
                          : "border-[#E8E2F0] text-[#706B80] hover:bg-[#F1EDFA]"
                      }`}
                    >
                      Back
                    </button>
                    <button
                      type="submit"
                      disabled={uploading}
                      className="flex min-h-12 flex-[2] items-center justify-center gap-2 rounded-xl bg-[#7C3AED] px-5 text-sm font-semibold text-white transition hover:bg-[#6D28D9] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {uploading ? (
                        <>
                          <Loader2 size={18} className="animate-spin" />
                          Sharing...
                        </>
                      ) : (
                        <>
                          <Send size={17} />
                          Share status
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </form>
          </div>
        </div>
      )}

      {/* ===================================================
          FULL-SCREEN STATUS VIEWER
      =================================================== */}

      {viewerUserId && viewerGroup && currentSlide && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black">
          {/* Main viewer background */}
          <div className="relative flex h-full w-full max-w-2xl flex-col overflow-hidden bg-[#05070D] sm:h-[min(94vh,900px)] sm:rounded-[30px] sm:border sm:border-white/10">
            {/* Image or text background */}
            {currentSlide.media &&
            isVideoAttachment(currentSlide.media) ? (
              currentSlide.media.signedUrl ? (
                <video
                  key={`${currentSlide.status.id}-${currentSlide.media.path}`}
                  src={currentSlide.media.signedUrl}
                  autoPlay
                  controls
                  playsInline
                  preload="auto"
                  onError={() => setError("This video could not be played. Try refreshing the status or checking your connection.")}
                  onEnded={goNext}
                  onTimeUpdate={(event) => {
                    const video = event.currentTarget;

                    if (
                      video.duration &&
                      Number.isFinite(video.duration)
                    ) {
                      setViewerProgress(
                        (video.currentTime / video.duration) * 100
                      );
                    }
                  }}
                  className="absolute inset-0 h-full w-full bg-black object-contain"
                />
              ) : (
                <div className="absolute inset-0 flex items-center justify-center bg-[#0B1220] text-sm text-slate-400">
                  Unable to load this video.
                </div>
              )
            ) : currentSlide.media ? (
              currentSlide.media.signedUrl ? (
                <img
                  src={currentSlide.media.signedUrl}
                  alt="Status update"
                  className="absolute inset-0 h-full w-full object-contain"
                />
              ) : (
                <div className="absolute inset-0 flex items-center justify-center bg-[#0B1220] text-sm text-slate-400">
                  Unable to load this image.
                </div>
              )
            ) : (
              <div
                className="absolute inset-0 flex items-center justify-center p-10"
                style={{
                  background:
                    currentSlide.style?.background ||
                    "linear-gradient(135deg, #020617, #1E3A8A)",
                }}
              >
                <p className="max-w-lg whitespace-pre-wrap break-words text-center text-2xl font-bold leading-relaxed text-white sm:text-4xl">
                  {currentSlide.status.content}
                </p>
              </div>
            )}

            {/* Dark overlays for legibility */}
            <div className="pointer-events-none absolute inset-x-0 top-0 z-20 h-40 bg-gradient-to-b from-black/75 to-transparent" />

            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-48 bg-gradient-to-t from-black/85 to-transparent" />

            {/* Segmented progress */}
            <div className="absolute left-4 right-4 top-4 z-40 flex gap-1.5">
              {viewerSlides.map((slide, index) => {
                const fill =
                  index < viewerIndex
                    ? 100
                    : index > viewerIndex
                      ? 0
                      : viewerProgress;

                return (
                  <div
                    key={`${slide.status.id}-${index}`}
                    className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/25"
                  >
                    <div
                      className="h-full rounded-full bg-white"
                      style={{
                        width: `${fill}%`,
                        transition:
                          index === viewerIndex &&
                          !isVideoAttachment(currentSlide.media)
                            ? "width 5s linear"
                            : "width 150ms linear",
                      }}
                    />
                  </div>
                );
              })}
            </div>

            {/* User details and close button */}
            <div className="absolute left-4 right-4 top-8 z-40 flex items-center justify-between gap-3 pt-3">
              <div className="flex min-w-0 items-center gap-3">
                <Avatar
                  name={viewerGroup.full_name}
                  image={viewerGroup.avatar_url}
                />

                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-white">
                    {viewerGroup.full_name}
                  </p>

                  <p className="mt-0.5 text-[10px] text-white/60">
                    {formatTime(currentSlide.status.created_at)}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setViewerUserId(null)}
                aria-label="Close status viewer"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-black/40 text-white transition hover:bg-white/20"
              >
                <X size={20} />
              </button>
            </div>

            {/* Navigation zones */}
            <button
              type="button"
              onClick={goPrevious}
              aria-label="Previous status"
              disabled={viewerIndex === 0}
              className="absolute bottom-32 left-0 top-28 z-30 w-1/4 cursor-pointer disabled:cursor-default"
            />

            <button
              type="button"
              onClick={goNext}
              aria-label="Next status"
              className="absolute bottom-32 right-0 top-28 z-30 w-1/4 cursor-pointer"
            />

            {/* Music controls */}
            {currentSlide.music?.signedUrl && (
              <div className="absolute bottom-24 right-4 z-40 flex max-w-[220px] items-center gap-2 rounded-2xl border border-white/10 bg-black/50 p-2 text-white backdrop-blur-md">
                <Music2 size={14} className="shrink-0 text-[#C4B5FD]" />
                <span className="min-w-0 flex-1 truncate text-[10px]">
                  {currentSlide.music.name || "Background music"}
                </span>
                <button
                  type="button"
                  aria-label={
                    isMusicPlaying
                      ? "Pause background music"
                      : "Play background music"
                  }
                  onClick={() => {
                    const audio = musicAudioRef.current;
                    if (!audio) return;
                    if (audio.paused) {
                      void audio.play().catch((playError: unknown) => {
                        setError(
                          getStatusErrorMessage(
                            playError,
                            "Could not play background music. Tap play to try again."
                          )
                        );
                      });
                    } else {
                      audio.pause();
                    }
                  }}
                  className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/10 transition hover:bg-white/20"
                >
                  {isMusicPlaying ? <Pause size={15} /> : <Play size={15} />}
                </button>
                <audio
                  ref={musicAudioRef}
                  key={currentSlide.status.id}
                  src={currentSlide.music.signedUrl}
                  autoPlay
                  loop
                  preload="auto"
                  onPlay={() => setIsMusicPlaying(true)}
                  onPause={() => setIsMusicPlaying(false)}
                  onError={() =>
                    setError("Background music could not be played.")
                  }
                  className="hidden"
                />
              </div>
            )}

            {/* Caption for media statuses */}
            {currentSlide.media &&
              currentSlide.status.content && (
                <div className="absolute bottom-8 left-5 right-5 z-40 rounded-2xl bg-black/45 p-4 text-center backdrop-blur-md">
                  <p className="whitespace-pre-wrap text-sm leading-6 text-white">
                    {currentSlide.status.content}
                  </p>
                </div>
              )}

            {/* Media indicator */}
            {currentSlide.media && (
              <div className="absolute bottom-7 left-5 z-30 flex items-center gap-2 text-[10px] font-medium text-white/60">
                {isVideoAttachment(currentSlide.media) ? (
                  <Video size={13} />
                ) : (
                  <ImagePlus size={13} />
                )}

                <span>
                  {viewerIndex + 1} / {viewerSlides.length}
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}