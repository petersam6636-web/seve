"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase-client.js";

const TYPING_EXPIRY_MS = 4_500;
const TYPING_BROADCAST_INTERVAL_MS = 1_200;

interface TypingSignal {
  user_id: string;
  is_typing: boolean;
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
  ) {
    return null;
  }

  return { user_id: value.user_id, is_typing: value.is_typing };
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
  const channelRef = useRef<RealtimeChannel | null>(null);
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
    let lastBroadcastAt = 0;
    const channel = supabase.channel(`typing:${conversationId}`, {
      config: { broadcast: { self: false } },
    });
    channelRef.current = channel;
    channelReadyRef.current = false;

    const sendSignal = (isTyping: boolean) => {
      if (!channelReadyRef.current) return;
      const now = Date.now();
      if (isTyping && now - lastBroadcastAt < TYPING_BROADCAST_INTERVAL_MS) {
        return;
      }
      lastBroadcastAt = now;
      lastBroadcastAtRef.current = now;
      void channel
        .send({
          type: "broadcast",
          event: "typing",
          payload: { user_id: userId, is_typing: isTyping },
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

    channel
      .on("broadcast", { event: "typing" }, ({ payload }: { payload: unknown }) => {
        if (!active) return;
        const signal = parseTypingSignal(payload);
        if (!signal || signal.user_id === userId || !peers.has(signal.user_id)) {
          return;
        }

        if (!signal.is_typing) {
          stopShowingUser(signal.user_id);
          return;
        }

        const oldTimer = expiryTimers.get(signal.user_id);
        if (oldTimer !== undefined) window.clearTimeout(oldTimer);
        expiryTimers.set(
          signal.user_id,
          window.setTimeout(
            () => stopShowingUser(signal.user_id),
            TYPING_EXPIRY_MS
          )
        );
        setTypingState((current) => ({
          conversationId,
          userIds:
            current.conversationId === conversationId
              ? current.userIds.includes(signal.user_id)
                ? current.userIds
                : [...current.userIds, signal.user_id]
              : [signal.user_id],
        }));
      })
      .subscribe((status) => {
        if (!active) return;
        channelReadyRef.current = status === "SUBSCRIBED";
        if (status === "SUBSCRIBED" && isTypingRef.current) {
          sendSignal(true);
        }
      });

    return () => {
      active = false;
      channelReadyRef.current = false;
      isTypingRef.current = false;
      sendSignalRef.current = () => undefined;
      for (const timer of expiryTimers.values()) window.clearTimeout(timer);
      expiryTimers.clear();
      if (channelRef.current === channel) channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [conversationId, peerUserIdsKey, userId]);

  const setTyping = useCallback((isTyping: boolean) => {
    if (isTypingRef.current === isTyping) {
      if (
        isTyping &&
        Date.now() - lastBroadcastAtRef.current >= TYPING_BROADCAST_INTERVAL_MS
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