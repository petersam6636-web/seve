"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase-client.js";

const TYPING_EXPIRY_MS = 6_000;
const TYPING_PRESENCE_INTERVAL_MS = 1_500;
const TYPING_HEARTBEAT_MS = 2_000;

interface TypingSignal {
  user_id: string;
  is_typing: boolean;
  updated_at: number;
}

interface TypingState {
  conversationId: string | null;
  userIds: string[];
}

function parseTypingSignal(value: unknown): TypingSignal | null {
  if (
    typeof value !== "object" ||
    value === null ||
    !("user_id" in value) ||
    typeof value.user_id !== "string" ||
    !("is_typing" in value) ||
    typeof value.is_typing !== "boolean" ||
    !("updated_at" in value) ||
    typeof value.updated_at !== "number"
  ) {
    return null;
  }

  return {
    user_id: value.user_id,
    is_typing: value.is_typing,
    updated_at: value.updated_at,
  };
}

export function useTyping(
  userId: string,
  conversationId: string | null,
  peerUserIds: string[]
) {
  const [typingState, setTypingState] = useState<TypingState>({
    conversationId: null,
    userIds: [],
  });
  const channelReadyRef = useRef(false);
  const isTypingRef = useRef(false);
  const lastBroadcastAtRef = useRef(0);
  const sendSignalRef = useRef<(isTyping: boolean, force?: boolean) => void>(
    () => undefined
  );

  const peerUserIdsKey = [...new Set(peerUserIds)]
    .filter((peerId) => peerId && peerId !== userId)
    .sort()
    .join("|");

  useEffect(() => {
    if (!userId || !conversationId || !peerUserIdsKey) return;

    let active = true;
    const peers = new Set(peerUserIdsKey.split("|"));
    const expiryTimers = new Map<string, number>();
    const activeTypingUsers = new Set<string>();
    const lastSeenPresenceUpdate = new Map<string, number>();
    const channel = supabase.channel(`typing:${conversationId}`, {
      config: {
        presence: { key: userId },
        broadcast: { self: false },
      },
    });
    channelReadyRef.current = false;
    lastBroadcastAtRef.current = 0;

    const commitTypingUsers = () => {
      if (!active) return;
      setTypingState({ conversationId, userIds: [...activeTypingUsers] });
    };

    const stopShowingUser = (typingUserId: string) => {
      const timer = expiryTimers.get(typingUserId);
      if (timer !== undefined) window.clearTimeout(timer);
      expiryTimers.delete(typingUserId);
      if (activeTypingUsers.delete(typingUserId)) {
        commitTypingUsers();
      }
    };

    const markUserTyping = (typingUserId: string) => {
      if (!active || typingUserId === userId || !peers.has(typingUserId)) {
        return;
      }
      const oldTimer = expiryTimers.get(typingUserId);
      if (oldTimer !== undefined) window.clearTimeout(oldTimer);
      expiryTimers.set(
        typingUserId,
        window.setTimeout(
          () => stopShowingUser(typingUserId),
          TYPING_EXPIRY_MS
        )
      );
      const added = !activeTypingUsers.has(typingUserId);
      activeTypingUsers.add(typingUserId);
      if (added) commitTypingUsers();
    };

    const sendSignal = (isTyping: boolean, force = false) => {
      if (!channelReadyRef.current) return;
      const now = Date.now();
      if (
        isTyping &&
        !force &&
        now - lastBroadcastAtRef.current < TYPING_PRESENCE_INTERVAL_MS
      ) {
        return;
      }
      lastBroadcastAtRef.current = isTyping ? now : 0;

      const payload: TypingSignal = {
        user_id: userId,
        is_typing: isTyping,
        updated_at: now,
      };

      void channel
        .send({
          type: "broadcast",
          event: "typing",
          payload,
        })
        .catch((error: unknown) => {
          console.warn("Could not broadcast typing status:", error);
        });

      void channel
        .track(payload)
        .then((result) => {
          if (result !== "ok") {
            console.warn("Could not share typing status:", result);
          }
        })
        .catch((error: unknown) => {
          console.warn("Could not share typing status:", error);
        });
    };
    sendSignalRef.current = sendSignal;

    const syncTypingUsers = () => {
      if (!active) return;
      const presentKeys = new Set<string>();

      for (const [presenceKey, sessions] of Object.entries(channel.presenceState())) {
        if (presenceKey === userId || !peers.has(presenceKey) || !Array.isArray(sessions)) {
          continue;
        }
        presentKeys.add(presenceKey);

        let latestSignal: TypingSignal | null = null;
        for (const session of sessions) {
          const signal = parseTypingSignal(session);
          if (signal?.user_id !== presenceKey) continue;
          if (!latestSignal || signal.updated_at >= latestSignal.updated_at) {
            latestSignal = signal;
          }
        }

        if (!latestSignal) {
          stopShowingUser(presenceKey);
          continue;
        }

        const prevSeen = lastSeenPresenceUpdate.get(presenceKey);
        const isFreshUpdate =
          prevSeen === undefined || latestSignal.updated_at > prevSeen;

        if (!latestSignal.is_typing) {
          lastSeenPresenceUpdate.set(presenceKey, latestSignal.updated_at);
          stopShowingUser(presenceKey);
        } else if (isFreshUpdate) {
          lastSeenPresenceUpdate.set(presenceKey, latestSignal.updated_at);
          // Avoid reviving stale presence records on initial subscribe if a peer already stopped.
          const age = Math.abs(Date.now() - latestSignal.updated_at);
          if (prevSeen !== undefined || age <= TYPING_EXPIRY_MS * 3) {
            markUserTyping(presenceKey);
          }
        }
      }

      for (const trackedUserId of [...activeTypingUsers]) {
        if (!presentKeys.has(trackedUserId)) {
          stopShowingUser(trackedUserId);
        }
      }
    };

    channel
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        const signal = parseTypingSignal(payload);
        if (!signal || signal.user_id === userId || !peers.has(signal.user_id)) {
          return;
        }
        lastSeenPresenceUpdate.set(signal.user_id, signal.updated_at);
        if (signal.is_typing) {
          markUserTyping(signal.user_id);
        } else {
          stopShowingUser(signal.user_id);
        }
      })
      .on("presence", { event: "sync" }, syncTypingUsers)
      .on("presence", { event: "join" }, syncTypingUsers)
      .on("presence", { event: "leave" }, ({ key }) => {
        if (typeof key === "string") stopShowingUser(key);
      })
      .subscribe((status) => {
        if (!active) return;
        channelReadyRef.current = status === "SUBSCRIBED";
        if (status === "SUBSCRIBED") {
          if (isTypingRef.current) {
            sendSignal(true, true);
          } else {
            void channel.track({
              user_id: userId,
              is_typing: false,
              updated_at: Date.now(),
            });
          }
          syncTypingUsers();
        }
      });

    const heartbeatInterval = window.setInterval(() => {
      if (active && channelReadyRef.current && isTypingRef.current) {
        sendSignal(true, true);
      }
    }, TYPING_HEARTBEAT_MS);

    return () => {
      active = false;
      window.clearInterval(heartbeatInterval);
      if (channelReadyRef.current && isTypingRef.current) {
        void channel
          .send({
            type: "broadcast",
            event: "typing",
            payload: {
              user_id: userId,
              is_typing: false,
              updated_at: Date.now(),
            },
          })
          .catch(() => undefined);
      }
      channelReadyRef.current = false;
      isTypingRef.current = false;
      lastBroadcastAtRef.current = 0;
      sendSignalRef.current = () => undefined;
      for (const timer of expiryTimers.values()) window.clearTimeout(timer);
      expiryTimers.clear();
      activeTypingUsers.clear();
      void supabase.removeChannel(channel);
    };
  }, [conversationId, peerUserIdsKey, userId]);

  const setTyping = useCallback((isTyping: boolean) => {
    if (isTypingRef.current === isTyping) {
      if (
        isTyping &&
        Date.now() - lastBroadcastAtRef.current >= TYPING_PRESENCE_INTERVAL_MS
      ) {
        sendSignalRef.current(true, false);
      }
      return;
    }
    isTypingRef.current = isTyping;
    sendSignalRef.current(isTyping, true);
  }, []);

  return {
    typingUserIds:
      typingState.conversationId === conversationId ? typingState.userIds : [],
    setTyping,
  };
}