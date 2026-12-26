import { useCallback, useEffect, useRef, useState } from 'react';
import type { Difficulty } from '../ai/types';
import type { BidAction, Card, Combo, Seat, Suit } from '../engine/types';
import type {
  ClientMessage,
  OnlineErrorCode,
  RoomSnapshot,
  ServerMessage,
} from '../online/protocol';

const STORAGE_KEY = 'belot.online.session.v1';

export interface OnlineError {
  code: OnlineErrorCode;
  id: number;
}

interface StoredSession {
  code: string;
  playerId: string;
}

function readStored(): StoredSession | null {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (typeof parsed.code === 'string' && typeof parsed.playerId === 'string') {
      return { code: parsed.code, playerId: parsed.playerId };
    }
  } catch {
    // ignore broken storage
  }
  return null;
}

function writeStored(session: StoredSession | null): void {
  try {
    if (session) window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore storage errors (private mode etc.)
  }
}

function socketUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

const FATAL_JOIN_ERRORS: OnlineErrorCode[] = ['room_not_found', 'room_in_progress', 'bad_code'];

/**
 * Управлява WebSocket връзката към онлайн сървъра: създаване/включване в
 * частна стая, автоматично свързване отново след прекъсване и подаване на
 * ходовете. Състоянието на стаята идва готово и санитизирано от сървъра.
 */
export function useOnlineRoom(token: string | null = null) {
  const tokenRef = useRef<string | null>(token);
  tokenRef.current = token;
  const [session, setSession] = useState<RoomSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<OnlineError | null>(null);
  const [reconnecting, setReconnecting] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const sessionRef = useRef<RoomSnapshot | null>(null);
  const queueRef = useRef<ClientMessage[]>([]);
  const reconnectTimer = useRef<number | null>(null);
  const attemptRef = useRef(0);
  const manualRef = useRef(false);
  const silentRef = useRef(false);
  const errorSeq = useRef(0);

  const raiseError = useCallback((code: OnlineErrorCode) => {
    errorSeq.current += 1;
    setError({ code, id: errorSeq.current });
  }, []);

  const applyRoom = useCallback((snapshot: RoomSnapshot) => {
    sessionRef.current = snapshot;
    setSession(snapshot);
    setBusy(false);
    setError(null);
    setReconnecting(false);
    silentRef.current = false;
    attemptRef.current = 0;
    writeStored({ code: snapshot.code, playerId: snapshot.you.playerId });
  }, []);

  const dropSession = useCallback(() => {
    sessionRef.current = null;
    queueRef.current = [];
    writeStored(null);
    setSession(null);
    setReconnecting(false);
  }, []);

  const openSocket = useCallback(
    (options: { queue?: ClientMessage[]; silent?: boolean } = {}) => {
      const existing = wsRef.current;
      if (existing && existing.readyState === WebSocket.OPEN) {
        for (const message of options.queue ?? []) existing.send(JSON.stringify(message));
        return;
      }
      if (options.queue) queueRef.current.unshift(...options.queue);
      if (existing && existing.readyState === WebSocket.CONNECTING) return;

      manualRef.current = false;
      silentRef.current = options.silent ?? false;

      let ws: WebSocket;
      try {
        ws = new WebSocket(socketUrl());
      } catch {
        if (!options.silent) raiseError('connection');
        setBusy(false);
        setReconnecting(false);
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        if (wsRef.current !== ws) return;
        setReconnecting(false);
        const pending = queueRef.current;
        queueRef.current = [];
        for (const message of pending) ws.send(JSON.stringify(message));
      };

      ws.onmessage = (event) => {
        if (wsRef.current !== ws) return;
        let message: ServerMessage;
        try {
          message = JSON.parse(String(event.data)) as ServerMessage;
        } catch {
          return;
        }
        if (!message || typeof message !== 'object') return;

        if (message.type === 'room') {
          if (message.room && message.room.you) applyRoom(message.room);
          return;
        }
        if (message.type === 'error') {
          setBusy(false);
          const hadSession = sessionRef.current !== null;
          const silent = silentRef.current;
          silentRef.current = false;

          if (FATAL_JOIN_ERRORS.includes(message.code) && (hadSession || silent)) {
            // Стаята вече не съществува (или не може да се възстанови).
            manualRef.current = true;
            dropSession();
            ws.close();
            if (hadSession && !silent) raiseError(message.code);
            return;
          }
          if (silent) {
            writeStored(null);
            setReconnecting(false);
            return;
          }
          if (hadSession) raiseError(message.code);
          else {
            raiseError(message.code);
            setReconnecting(false);
          }
        }
      };

      ws.onclose = () => {
        if (wsRef.current !== ws) return;
        wsRef.current = null;
        if (manualRef.current) return;

        const active = sessionRef.current;
        if (active) {
          // Заявката за връщане в стаята се добавя наново при всяко ново
          // свързване; махаме старата, за да не се трупат дубликати при
          // няколко неуспешни опита. Потребителските ходове остават в опашката.
          queueRef.current = queueRef.current.filter((message) => message.type !== 'joinRoom');
          setReconnecting(true);
          setBusy(false);
          const wait = attemptRef.current === 0 ? 500 : 1500;
          attemptRef.current += 1;
          reconnectTimer.current = window.setTimeout(() => {
            reconnectTimer.current = null;
            openSocket({
              queue: [
                {
                  type: 'joinRoom',
                  code: active.code,
                  name: '',
                  playerId: active.you.playerId,
                  token: tokenRef.current ?? undefined,
                },
              ],
            });
          }, wait);
          return;
        }

        const silent = silentRef.current;
        silentRef.current = false;
        setBusy(false);
        setReconnecting(false);
        if (silent) writeStored(null);
        else raiseError('connection');
      };

      ws.onerror = () => {
        // Следва 'close' и той поема възстановяването/грешката.
      };
    },
    [applyRoom, dropSession, raiseError],
  );

  const resetConnection = useCallback(() => {
    if (reconnectTimer.current !== null) {
      window.clearTimeout(reconnectTimer.current);
      reconnectTimer.current = null;
    }
    const ws = wsRef.current;
    wsRef.current = null;
    queueRef.current = [];
    manualRef.current = true;
    if (ws) {
      try {
        ws.close();
      } catch {
        // ignore
      }
    }
  }, []);

  // Опит за автоматично връщане в стаята след презареждане на страницата.
  useEffect(() => {
    const stored = readStored();
    if (!stored) return;
    openSocket({
      queue: [
        {
          type: 'joinRoom',
          code: stored.code,
          name: '',
          playerId: stored.playerId,
          token: tokenRef.current ?? undefined,
        },
      ],
      silent: true,
    });
    return () => {
      resetConnection();
    };
  }, [openSocket, resetConnection]);

  const createRoom = useCallback(
    (name: string, difficulty: Difficulty) => {
      resetConnection();
      dropSession();
      setBusy(true);
      setError(null);
      setReconnecting(false);
      openSocket({
        queue: [{ type: 'createRoom', name, difficulty, token: tokenRef.current ?? undefined }],
      });
    },
    [dropSession, openSocket, resetConnection],
  );

  const joinRoom = useCallback(
    (code: string, name: string) => {
      resetConnection();
      dropSession();
      setBusy(true);
      setError(null);
      setReconnecting(false);
      openSocket({ queue: [{ type: 'joinRoom', code, name, token: tokenRef.current ?? undefined }] });
    },
    [dropSession, openSocket, resetConnection],
  );

  const leaveRoom = useCallback(() => {
    const ws = wsRef.current;
    if (reconnectTimer.current !== null) {
      window.clearTimeout(reconnectTimer.current);
      reconnectTimer.current = null;
    }
    wsRef.current = null;
    manualRef.current = true;
    queueRef.current = [];
    if (ws) {
      try {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'leaveRoom' }));
      } catch {
        // ignore
      }
      try {
        ws.close();
      } catch {
        // ignore
      }
    }
    dropSession();
    setBusy(false);
    setError(null);
    silentRef.current = false;
    attemptRef.current = 0;
  }, [dropSession]);

  const send = useCallback((message: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
    else if (ws && ws.readyState === WebSocket.CONNECTING) queueRef.current.push(message);
    else if (sessionRef.current) queueRef.current.push(message);
  }, []);

  const clearError = useCallback(() => setError(null), []);
  const switchTeam = useCallback((seat: Seat) => send({ type: 'switchTeam', seat }), [send]);
  const startGame = useCallback(() => send({ type: 'startGame' }), [send]);
  const bid = useCallback((action: BidAction) => send({ type: 'bid', action }), [send]);
  const declare = useCallback(
    (combos: Combo[], belots: Suit[]) => send({ type: 'declare', combos, belots }),
    [send],
  );
  const play = useCallback(
    (card: Card, noBelot?: boolean) =>
      send({ type: 'play', card, ...(noBelot ? { noBelot: true } : {}) }),
    [send],
  );
  const claim = useCallback((dealNumber: number, tricks: number) =>
    send({ type: 'claim', dealNumber, tricks }), [send]);
  const nextDeal = useCallback(() => send({ type: 'nextDeal' }), [send]);
  const restart = useCallback(() => send({ type: 'restart' }), [send]);

  return {
    session,
    busy,
    error,
    reconnecting,
    createRoom,
    joinRoom,
    leaveRoom,
    switchTeam,
    startGame,
    bid,
    declare,
    play,
    claim,
    nextDeal,
    restart,
    clearError,
  };
}
