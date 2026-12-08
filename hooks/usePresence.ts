"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase-client.js";
import { TABLES } from "@/tableNames";

const PRESENCE_HEARTBEAT_MS = 60_000;
const LAST_SEEN_REFRESH_MS = 60_000;
const STATUS_REFRESH_MS = 30_000;

interface PresenceRow {
  user_id: string;
  last_seen: string;
}

interface PresenceSnapshot {
  key: string;
  rows: Record<string, string>;
}

interface PresenceError {
  key: string;
  message: string;
}

function isPresenceRow(value: unknown): value is PresenceRow {
  return (
    typeof value === "object" &&
    value !== null &&
    "user_id" in value &&
    typeof value.user_id === "string" &&
    "last_seen" in value &&
    typeof value.last_seen === "string"
  );
}

function createPresenceMap(value: unknown): Record<string, string> {
  if (!Array.isArray(value)) return {};

  return value.reduce<Record<string, string>>((rows, row: unknown) => {
    if (isPresenceRow(row)) rows[row.user_id] = row.last_seen;
    return rows;
  }, {});
}

export function usePresence(
  userId: string,
  peerUserIds: string[],
  showOnlineStatus: boolean
) {
  const peerUserIdsKey = [...new Set(peerUserIds)]
    .filter((peerId) => peerId !== userId)
    .sort()
    .join("|");
  const peerIds = useMemo(
    () => (peerUserIdsKey ? peerUserIdsKey.split("|") : []),
    [peerUserIdsKey]
  );

  const [onlineIds, setOnlineIds] = useState<ReadonlySet<string>>(
    () => new Set()
  );
  const [presenceSnapshot, setPresenceSnapshot] =
    useState<PresenceSnapshot | null>(null);
  const [onlineError, setOnlineError] =
    useState<PresenceError | null>(null);
  const [lastSeenError, setLastSeenError] =
    useState<PresenceError | null>(null);
  const [ownStatusError, setOwnStatusError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), STATUS_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    const channels = peerIds.map((peerId) => {
      const channel = supabase.channel(`user-presence:${peerId}`, {
        config: { presence: { key: userId } },
      });

      const setPeerOnline = (isOnline: boolean) => {
        setOnlineIds((current) => {
          const next = new Set(current);
          if (isOnline) next.add(peerId);
          else next.delete(peerId);
          return next;
        });
      };

      const updateOnlineState = () => {
        if (!active) return;
        const isOnline = Object.values(channel.presenceState()).some(
          (sessions) => Array.isArray(sessions) && sessions.length > 0
        );
        setPeerOnline(isOnline);
      };

      channel
        .on("presence", { event: "sync" }, updateOnlineState)
        .on("presence", { event: "join" }, updateOnlineState)
        .on("presence", { event: "leave" }, updateOnlineState)
        .subscribe((status) => {
          if (!active) return;
          if (status === "SUBSCRIBED") {
            updateOnlineState();
            setOnlineError((current) =>
              current?.key === peerUserIdsKey ? null : current
            );
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            setPeerOnline(false);
            console.error(
              `Could not connect to presence for member ${peerId}:`,
              status
            );
            setOnlineError({
              key: peerUserIdsKey,
              message: "Online status is temporarily unavailable.",
            });
          }
        });

      return { peerId, channel };
    });

    const loadLastSeen = async () => {
      if (peerIds.length === 0) {
        return;
      }

      const { data, error } = await supabase
        .from(TABLES.USER_PRESENCE)
        .select("user_id,last_seen")
        .in("user_id", peerIds);

      if (!active) return;
      if (error) {
        console.error("Could not load member last-seen times:", error);
        setLastSeenError({
          key: peerUserIdsKey,
          message: "Last-seen information is temporarily unavailable.",
        });
        return;
      }

      setPresenceSnapshot({
        key: peerUserIdsKey,
        rows: createPresenceMap(data),
      });
      setLastSeenError((current) =>
        current?.key === peerUserIdsKey ? null : current
      );
    };

    void loadLastSeen().catch((error: unknown) => {
      if (!active) return;
      console.error("Could not load member last-seen times:", error);
      setLastSeenError({
        key: peerUserIdsKey,
        message: "Last-seen information is temporarily unavailable.",
      });
    });

    const refreshTimer = window.setInterval(() => {
      void loadLastSeen().catch((error: unknown) => {
        if (!active) return;
        console.error("Could not refresh member last-seen times:", error);
        setLastSeenError({
          key: peerUserIdsKey,
          message: "Last-seen information is temporarily unavailable.",
        });
      });
    }, LAST_SEEN_REFRESH_MS);

    return () => {
      active = false;
      window.clearInterval(refreshTimer);
      for (const { channel } of channels) {
        void supabase.removeChannel(channel);
      }
    };
  }, [peerIds, peerUserIdsKey, userId]);

  useEffect(() => {
    if (!userId || !showOnlineStatus) return;

    let active = true;
    const updateLastSeen = async () => {
      try {
        const { error } = await supabase
          .from(TABLES.USER_PRESENCE)
          .upsert(
            { user_id: userId, last_seen: new Date().toISOString() },
            { onConflict: "user_id" }
          );
        if (error) throw error;
        if (active) {
          setOwnStatusError((current) =>
            current === "Your last-seen time could not be updated."
              ? null
              : current
          );
        }
      } catch (error) {
        if (!active) return;
        console.error("Could not update your last-seen time:", error);
        setOwnStatusError("Your last-seen time could not be updated.");
      }
    };

    const channel = supabase.channel(`user-presence:${userId}`, {
      config: { presence: { key: userId } },
    });
    channel.subscribe((status) => {
      if (!active) return;
      if (status === "SUBSCRIBED") {
        void channel
          .track({ user_id: userId })
          .then((result) => {
            if (!active) return;
            if (result === "ok") {
              setOwnStatusError((current) =>
                current === "Your online status could not be shared."
                  ? null
                  : current
              );
              return;
            }
            console.error("Could not publish your online status:", result);
            setOwnStatusError("Your online status could not be shared.");
          })
          .catch((error: unknown) => {
            if (!active) return;
            console.error("Could not publish your online status:", error);
            setOwnStatusError("Your online status could not be shared.");
          });
        void updateLastSeen();
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        console.error("Could not connect to your online presence:", status);
        setOwnStatusError("Your online status could not be shared.");
      }
    });

    const heartbeat = window.setInterval(
      () => void updateLastSeen(),
      PRESENCE_HEARTBEAT_MS
    );
    const updateWhenVisible = () => {
      if (document.visibilityState === "visible") void updateLastSeen();
    };
    document.addEventListener("visibilitychange", updateWhenVisible);

    return () => {
      active = false;
      window.clearInterval(heartbeat);
      document.removeEventListener("visibilitychange", updateWhenVisible);
      void supabase.removeChannel(channel);
    };
  }, [peerUserIdsKey, showOnlineStatus, userId]);

  const onlineUserIds = useMemo(() => {
    const knownPeers = new Set(peerIds);
    return new Set([...onlineIds].filter((peerId) => knownPeers.has(peerId)));
  }, [onlineIds, peerIds]);
  const lastSeenByUserId =
    presenceSnapshot?.key === peerUserIdsKey ? presenceSnapshot.rows : {};
  const error =
    (onlineError?.key === peerUserIdsKey ? onlineError.message : null) ??
    (lastSeenError?.key === peerUserIdsKey ? lastSeenError.message : null);
  const isLoading =
    peerIds.length > 0 &&
    presenceSnapshot?.key !== peerUserIdsKey &&
    error === null;

  return {
    onlineUserIds,
    lastSeenByUserId,
    isLoading,
    error,
    ownStatusError,
    now,
  };
}
