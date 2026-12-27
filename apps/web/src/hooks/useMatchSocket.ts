"use client";

import { useEffect, useRef, useState } from "react";
import { getToken } from "@/lib/api";
import type { BallEvent, ChatMessage, CommentaryEvent, LeaderboardEntry, WsStatus } from "@/lib/types";

const WS_BASE = process.env.NEXT_PUBLIC_WS_URL || "ws://localhost:4000/ws";

interface Options {
  matchId: string;
  initialSeq?: number;
  onBall: (ball: BallEvent) => void;
  onCommentary: (event: CommentaryEvent) => void;
  onLeaderboard: (rows: LeaderboardEntry[]) => void;
  onChatMessage: (msg: ChatMessage) => void;
}

export function useMatchSocket({ matchId, initialSeq = 0, onBall, onCommentary, onLeaderboard, onChatMessage }: Options) {
  const [status, setStatus] = useState<WsStatus>("connecting");
  const lastSeqRef = useRef<number>(initialSeq);
  const seenSeqsRef = useRef<Set<number>>(new Set());
  const seenChatIdsRef = useRef<Set<string>>(new Set());
  const cbsRef = useRef({ onBall, onCommentary, onLeaderboard, onChatMessage });
  cbsRef.current = { onBall, onCommentary, onLeaderboard, onChatMessage };

  useEffect(() => {
    if (initialSeq > lastSeqRef.current) lastSeqRef.current = initialSeq;
  }, [initialSeq]);

  useEffect(() => {
    let closed = false;
    let ws: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    function connect() {
      if (closed) return;
      setStatus(attempt === 0 ? "connecting" : "reconnecting");

      const url = new URL(WS_BASE);
      url.searchParams.set("matchId", matchId);
      url.searchParams.set("since", String(lastSeqRef.current));
      const token = getToken();
      if (token) url.searchParams.set("token", token);

      ws = new WebSocket(url.toString());

      ws.onopen = () => {
        attempt = 0;
        setStatus("live");
      };

      ws.onmessage = (raw) => {
        try {
          const data = JSON.parse(String(raw.data));
          if (data?.type === "ball" && data.ball) {
            const b = data.ball as BallEvent;
            if (seenSeqsRef.current.has(b.seq)) return;
            seenSeqsRef.current.add(b.seq);
            if (b.seq > lastSeqRef.current) lastSeqRef.current = b.seq;
            cbsRef.current.onBall(b);
          } else if (data?.type === "commentary") {
            cbsRef.current.onCommentary(data as CommentaryEvent);
          } else if (data?.type === "leaderboard" && Array.isArray(data.leaderboard)) {
            cbsRef.current.onLeaderboard(data.leaderboard as LeaderboardEntry[]);
          } else if (data?.type === "chat:message" && data.message) {
            const msg = data.message as ChatMessage;
            if (seenChatIdsRef.current.has(msg.id)) return;
            seenChatIdsRef.current.add(msg.id);
            cbsRef.current.onChatMessage(msg);
          }
        } catch {
          // ignore malformed event
        }
      };

      ws.onerror = () => ws?.close();
      ws.onclose = () => {
        if (closed) {
          setStatus("offline");
          return;
        }
        attempt += 1;
        setStatus(attempt > 3 ? "offline" : "reconnecting");
        timer = setTimeout(connect, Math.min(1000 * 2 ** (attempt - 1), 10000));
      };
    }

    connect();
    return () => {
      closed = true;
      if (timer) clearTimeout(timer);
      ws?.close();
    };
  }, [matchId]);

  return { status, lastSeqRef };
}