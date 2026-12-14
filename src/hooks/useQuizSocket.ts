import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ClientToServerMessage,
  QuizTrack,
  RoomStateSnapshot,
  ServerToClientMessage,
} from '../shared/types';

export interface CreatedRoomEvent {
  roomCode: string;
  hostSecret: string;
  tracks: QuizTrack[];
  state: RoomStateSnapshot;
}

export interface SocketVoicePayload {
  audioBase64: string;
  mimeType: string;
  knownPlayers: string[];
  expectPlayerName: boolean;
}

export interface SocketVoiceResult {
  transcript: string;
  playerName: string;
  artist: string;
  title: string;
}

interface UseQuizSocketResult {
  connected: boolean;
  roomState: RoomStateSnapshot | null;
  createdRoom: CreatedRoomEvent | null;
  clearCreatedRoom: () => void;
  joinedPlayer: { playerId: string; playerName: string; color: string } | null;
  error: string | null;
  clearError: () => void;
  send: (msg: ClientToServerMessage) => void;
  transcribeVoice: (payload: SocketVoicePayload) => Promise<SocketVoiceResult>;
}

export function useQuizSocket(
  initialSubscribe?: ClientToServerMessage | null
): UseQuizSocketResult {
  const [connected, setConnected] = useState(false);
  const [roomState, setRoomState] = useState<RoomStateSnapshot | null>(null);
  const [createdRoom, setCreatedRoom] = useState<CreatedRoomEvent | null>(null);
  const [joinedPlayer, setJoinedPlayer] = useState<{
    playerId: string;
    playerName: string;
    color: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const queueRef = useRef<ClientToServerMessage[]>([]);
  const subscribeRef = useRef<ClientToServerMessage | null>(initialSubscribe ?? null);
  const pendingVoiceRef = useRef<
    Map<
      string,
      {
        resolve: (value: SocketVoiceResult) => void;
        reject: (err: Error) => void;
        timer: number;
      }
    >
  >(new Map());

  useEffect(() => {
    subscribeRef.current = initialSubscribe ?? null;
  }, [initialSubscribe]);

  useEffect(() => {
    let cancelled = false;
    let reconnectTimer: number | null = null;

    function rejectAllPendingVoice(message: string) {
      for (const [reqId, pending] of pendingVoiceRef.current.entries()) {
        window.clearTimeout(pending.timer);
        pending.reject(new Error(message));
        pendingVoiceRef.current.delete(reqId);
      }
    }

    function connect() {
      if (cancelled) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) return;
        setConnected(true);
        setError(null);

        if (subscribeRef.current) {
          ws.send(JSON.stringify(subscribeRef.current));
        }

        while (queueRef.current.length > 0) {
          const pending = queueRef.current.shift();
          if (pending) ws.send(JSON.stringify(pending));
        }
      };

      ws.onmessage = (event) => {
        if (cancelled) return;
        try {
          const msg = JSON.parse(event.data) as ServerToClientMessage;
          if (msg.type === 'room:created') {
            subscribeRef.current = {
              type: 'host:subscribe',
              roomCode: msg.roomCode,
              hostSecret: msg.hostSecret,
            };
            setRoomState(msg.state);
            setCreatedRoom({
              roomCode: msg.roomCode,
              hostSecret: msg.hostSecret,
              tracks: msg.tracks,
              state: msg.state,
            });
          } else if (msg.type === 'room:state') {
            setRoomState(msg.state);
          } else if (msg.type === 'player:joined') {
            setJoinedPlayer({
              playerId: msg.playerId,
              playerName: msg.playerName,
              color: msg.color,
            });
          } else if (msg.type === 'voice:result') {
            const pending = pendingVoiceRef.current.get(msg.requestId);
            if (pending) {
              window.clearTimeout(pending.timer);
              pendingVoiceRef.current.delete(msg.requestId);
              pending.resolve({
                transcript: msg.transcript,
                playerName: msg.playerName,
                artist: msg.artist,
                title: msg.title,
              });
            }
          } else if (msg.type === 'voice:error') {
            const pending = pendingVoiceRef.current.get(msg.requestId);
            if (pending) {
              window.clearTimeout(pending.timer);
              pendingVoiceRef.current.delete(msg.requestId);
              pending.reject(new Error(msg.message));
            }
          } else if (msg.type === 'error') {
            setError(msg.message);
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        setConnected(false);
        rejectAllPendingVoice('Tilkoblingen til serveren ble brutt under stemmetolking.');
        reconnectTimer = window.setTimeout(connect, 1500);
      };

      ws.onerror = () => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.close();
        }
      };
    }

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      rejectAllPendingVoice('Avbrutt.');
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, []);

  const send = useCallback((msg: ClientToServerMessage) => {
    if (
      msg.type === 'host:subscribe' ||
      msg.type === 'player:join'
    ) {
      subscribeRef.current = msg;
    }

    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    } else {
      queueRef.current.push(msg);
    }
  }, []);

  const transcribeVoice = useCallback((payload: SocketVoicePayload) => {
    return new Promise<SocketVoiceResult>((resolve, reject) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        reject(new Error('WS_NOT_CONNECTED'));
        return;
      }

      const requestId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const timer = window.setTimeout(() => {
        if (pendingVoiceRef.current.has(requestId)) {
          pendingVoiceRef.current.delete(requestId);
          reject(new Error('Stemmetolkingen tok for lang tid — prøv igjen eller skriv inn svaret.'));
        }
      }, 20000);

      pendingVoiceRef.current.set(requestId, { resolve, reject, timer });
      ws.send(
        JSON.stringify({
          type: 'voice:transcribe',
          requestId,
          ...payload,
        } satisfies ClientToServerMessage)
      );
    });
  }, []);

  const clearError = useCallback(() => setError(null), []);
  const clearCreatedRoom = useCallback(() => setCreatedRoom(null), []);

  return {
    connected,
    roomState,
    createdRoom,
    clearCreatedRoom,
    joinedPlayer,
    error,
    clearError,
    send,
    transcribeVoice,
  };
}
