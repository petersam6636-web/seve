"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase-client.js";

const TYPING_EXPIRY_MS = 4_500;
const TYPING_PRESENCE_INTERVAL_MS = 1_200;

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
    typeof value.is_typing !== "boolean"
    || !("updated_at" in value)
    || typeof value.updated_at !== "number"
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
  const sendSignalRef = useRef<(isTyping: boolean) => void>(() => undefined);

  const peerUserIdsKey = [...new Set(peerUserIds)]
    .filter((peerId) => peerId && peerId !== userId)
    .sort()
    .join("|");

  useEffect(() => {
    if (!userId || !conversationId || !peerUserIdsKey) return;

    let active = true;
    const peers = new Set(peerUserIdsKey.split("|"));
    const expiryTimers = new Map<string, number>();
    const channel = supabase.channel(`typing:${conversationId}`, {
      config: { presence: { key: userId } },
    });
    channelReadyRef.current = false;

    const sendSignal = (isTyping: boolean) => {
      if (!channelReadyRef.current) return;
      const now = Date.now();
      if (
        isTyping &&
        now - lastBroadcastAtRef.current < TYPING_PRESENCE_INTERVAL_MS
      ) {
        return;
      }
      lastBroadcastAtRef.current = now;
      void channel
        .track({
          user_id: userId,
          is_typing: isTyping,
          updated_at: now,
        })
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

    const stopShowingUser = (typingUserId: string) => {
      const timer = expiryTimers.get(typingUserId);
      if (timer !== undefined) window.clearTimeout(timer);
      expiryTimers.delete(typingUserId);
      setTypingState((current) => ({
        conversationId,
        userIds:
          current.conversationId === conversationId
            ? current.userIds.filter((id) => id !== typingUserId)
            : [],
      }));
    };

    const syncTypingUsers = () => {
      if (!active) return;
      const currentTypingUsers = new Set<string>();
      for (const [presenceKey, sessions] of Object.entries(channel.presenceState())) {
        if (presenceKey === userId || !peers.has(presenceKey) || !Array.isArray(sessions)) {
          continue;
        }
        if (
          sessions.some((session: unknown) => {
            const signal = parseTypingSignal(session);
            return (
              signal?.user_id === presenceKey &&
              signal.is_typing &&
              Date.now() - signal.updated_at <= TYPING_EXPIRY_MS
            );
          })
        ) {
          currentTypingUsers.add(presenceKey);
        }
      }

      for (const [typingUserId, timer] of expiryTimers) {
        if (!currentTypingUsers.has(typingUserId)) {
          window.clearTimeout(timer);
          expiryTimers.delete(typingUserId);
        }
      }
      for (const typingUserId of currentTypingUsers) {
        const oldTimer = expiryTimers.get(typingUserId);
        if (oldTimer !== undefined) window.clearTimeout(oldTimer);
        expiryTimers.set(
          typingUserId,
          window.setTimeout(
            () => stopShowingUser(typingUserId),
            TYPING_EXPIRY_MS
          )
        );
      }

      setTypingState({ conversationId, userIds: [...currentTypingUsers] });
    };

    channel
      .on("presence", { event: "sync" }, syncTypingUsers)
      .on("presence", { event: "join" }, syncTypingUsers)
      .on("presence", { event: "leave" }, syncTypingUsers)
      .subscribe((status) => {
        if (!active) return;
        channelReadyRef.current = status === "SUBSCRIBED";
        if (status === "SUBSCRIBED") {
          sendSignal(isTypingRef.current);
          syncTypingUsers();
        }
      });

    return () => {
      active = false;
      channelReadyRef.current = false;
      isTypingRef.current = false;
      sendSignalRef.current = () => undefined;
      for (const timer of expiryTimers.values()) window.clearTimeout(timer);
      expiryTimers.clear();
      void supabase.removeChannel(channel);
    };
  }, [conversationId, peerUserIdsKey, userId]);

  const setTyping = useCallback((isTyping: boolean) => {
    if (isTypingRef.current === isTyping) {
      if (
        isTyping &&
        Date.now() - lastBroadcastAtRef.current >= TYPING_PRESENCE_INTERVAL_MS
      ) {
        sendSignalRef.current(true);
      }
      return;
    }
    isTypingRef.current = isTyping;
    sendSignalRef.current(isTyping);
  }, []);

  return {
    typingUserIds:
      typingState.conversationId === conversationId ? typingState.userIds : [],
    setTyping,
  };
}