import crypto from 'node:crypto';
import type { WebSocket } from 'ws';
import type {
  ClientToServerMessage,
  Player,
  QuizMode,
  QuizTrack,
  RoomPhase,
  RoomStateSnapshot,
  ServerToClientMessage,
  Submission,
} from '../src/shared/types.ts';
import {
  matchKnownPlayerName,
  scoreSubmission,
  sortLeaderboard,
} from '../src/utils/quizScoring.ts';
import { fetchTracksForCategories } from './musicCatalog.ts';
import {
  VoiceConfigError,
  transcribeAndParseQuizVoice,
} from './voiceService.ts';

const PLAYER_COLORS = [
  '#E59A2B',
  '#38BDF8',
  '#34D399',
  '#FB7185',
  '#A78BFA',
  '#FBBF24',
  '#2DD4BF',
  '#F472B6',
];

interface Room {
  roomCode: string;
  hostSecret: string;
  mode: QuizMode;
  phase: RoomPhase;
  roundDurationSec: number;
  tracks: QuizTrack[];
  roundIndex: number;
  players: Map<string, Player>;
  submissions: Map<string, Submission>;
  buzzedPlayerId: string | null;
  buzzedPlayerName: string | null;
  buzzLockedUntil: number | null;
  roundStartedAt: number | null;
  isPlayingAudio: boolean;
  createdAt: number;
  sockets: Set<WebSocket>;
  socketMeta: Map<WebSocket, { role: 'host' | 'player'; playerId?: string }>;
}

export class RoomManager {
  private rooms = new Map<string, Room>();

  createRoom(options: {
    tracks: QuizTrack[];
    mode?: QuizMode;
    roundDurationSec?: number;
  }): { roomCode: string; hostSecret: string; state: RoomStateSnapshot } {
    let roomCode = '';
    for (let attempt = 0; attempt < 20; attempt++) {
      const candidate = String(Math.floor(1000 + Math.random() * 9000));
      if (!this.rooms.has(candidate)) {
        roomCode = candidate;
        break;
      }
    }
    if (!roomCode) {
      roomCode = crypto.randomBytes(2).toString('hex').toUpperCase();
    }

    const hostSecret = crypto.randomBytes(16).toString('hex');
    const room: Room = {
      roomCode,
      hostSecret,
      mode: options.mode ?? 'buzzer',
      phase: 'LOBBY',
      roundDurationSec: options.roundDurationSec ?? 30,
      tracks: options.tracks,
      roundIndex: 0,
      players: new Map(),
      submissions: new Map(),
      buzzedPlayerId: null,
      buzzedPlayerName: null,
      buzzLockedUntil: null,
      roundStartedAt: null,
      isPlayingAudio: false,
      createdAt: Date.now(),
      sockets: new Set(),
      socketMeta: new Map(),
    };

    this.rooms.set(roomCode, room);
    return {
      roomCode,
      hostSecret,
      state: this.toSnapshot(room),
    };
  }

  getRoomSnapshot(roomCode: string): RoomStateSnapshot | null {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) return null;
    return this.toSnapshot(room);
  }

  getRoomTrackAudioUrl(roomCode: string, roundIndex: number): string | null {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) return null;
    const track = room.tracks[roundIndex];
    return track?.audioUrl ?? null;
  }

  attachSocket(ws: WebSocket) {
    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as ClientToServerMessage;
        void this.handleMessage(ws, msg);
      } catch {
        this.send(ws, { type: 'error', message: 'Ugyldig melding til server.' });
      }
    });

    ws.on('close', () => {
      for (const room of this.rooms.values()) {
        if (room.sockets.has(ws)) {
          const meta = room.socketMeta.get(ws);
          room.sockets.delete(ws);
          room.socketMeta.delete(ws);
          if (meta?.role === 'player' && meta.playerId) {
            // Only mark disconnected if no other socket for same player
            const stillConnected = Array.from(room.socketMeta.values()).some(
              (m) => m.playerId === meta.playerId
            );
            const player = room.players.get(meta.playerId);
            if (player && !stillConnected) {
              player.connected = false;
              this.broadcast(room);
            }
          }
        }
      }
    });
  }

  private async handleMessage(ws: WebSocket, msg: ClientToServerMessage) {
    if (msg.type === 'host:create_room') {
      try {
        const categories = Array.isArray(msg.categories) ? msg.categories : [];
        const count = Math.min(20, Math.max(2, Number(msg.count || 8)));
        const customTracks = Array.isArray(msg.customTracks) ? msg.customTracks : [];

        const generated =
          categories.length > 0
            ? await fetchTracksForCategories(categories, count)
            : [];
        const combinedTracks = [...customTracks, ...generated];
        if (combinedTracks.length === 0) {
          this.send(ws, {
            type: 'error',
            message: 'Fant ingen spillbare låter. Velg flere kategorier eller legg til MP3-filer.',
          });
          return;
        }

        const created = this.createRoom({
          tracks: combinedTracks,
          mode: msg.mode === 'simultaneous' ? 'simultaneous' : 'buzzer',
          roundDurationSec: Math.min(60, Math.max(15, Number(msg.roundDurationSec || 30))),
        });

        const room = this.rooms.get(created.roomCode);
        if (room) {
          room.sockets.add(ws);
          room.socketMeta.set(ws, { role: 'host' });
        }

        this.send(ws, {
          type: 'room:created',
          roomCode: created.roomCode,
          hostSecret: created.hostSecret,
          tracks: combinedTracks,
          state: created.state,
        });
      } catch {
        this.send(ws, {
          type: 'error',
          message: 'Kunne ikke opprette quiz-rom akkurat nå.',
        });
      }
      return;
    }

    if (msg.type === 'voice:transcribe') {
      const requestId = String(msg.requestId || '');
      try {
        const audioBase64 = String(msg.audioBase64 || '').trim();
        if (!audioBase64) {
          this.send(ws, {
            type: 'voice:error',
            requestId,
            message: 'Mangler lydopptak.',
          });
          return;
        }
        const result = await transcribeAndParseQuizVoice({
          audioBase64,
          mimeType: String(msg.mimeType || 'audio/webm').trim(),
          knownPlayers: Array.isArray(msg.knownPlayers)
            ? msg.knownPlayers.map((x) => String(x)).filter(Boolean)
            : [],
          expectPlayerName: Boolean(msg.expectPlayerName),
        });
        this.send(ws, {
          type: 'voice:result',
          requestId,
          transcript: result.transcript,
          playerName: result.playerName,
          artist: result.artist,
          title: result.title,
        });
      } catch (err) {
        const message =
          err instanceof VoiceConfigError || err instanceof Error
            ? err.message
            : 'Kunne ikke tolke taleopptaket akkurat nå.';
        this.send(ws, {
          type: 'voice:error',
          requestId,
          message,
        });
      }
      return;
    }

    const code = msg.roomCode?.trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) {
      this.send(ws, { type: 'error', message: `Fant ikke quiz-rom med kode ${code}.` });
      return;
    }

    room.sockets.add(ws);

    switch (msg.type) {
      case 'host:subscribe': {
        if (msg.hostSecret !== room.hostSecret) {
          this.send(ws, { type: 'error', message: 'Mangler gyldig verts-tilgang.' });
          return;
        }
        room.socketMeta.set(ws, { role: 'host' });
        this.send(ws, { type: 'room:state', state: this.toSnapshot(room) });
        return;
      }

      case 'host:update_mode': {
        if (!this.verifyHost(ws, room, msg.hostSecret)) return;
        room.mode = msg.mode;
        this.broadcast(room);
        return;
      }

      case 'host:start_round': {
        if (!this.verifyHost(ws, room, msg.hostSecret)) return;
        const targetIdx = typeof msg.roundIndex === 'number' ? msg.roundIndex : room.roundIndex;
        if (targetIdx < 0 || targetIdx >= room.tracks.length) {
          room.phase = 'FINISHED';
          room.isPlayingAudio = false;
          this.broadcast(room);
          return;
        }
        room.roundIndex = targetIdx;
        room.phase = 'PLAYING';
        room.submissions.clear();
        room.buzzedPlayerId = null;
        room.buzzedPlayerName = null;
        room.buzzLockedUntil = null;
        room.roundStartedAt = Date.now();
        room.isPlayingAudio = true;
        this.broadcast(room);
        return;
      }

      case 'host:toggle_audio': {
        if (!this.verifyHost(ws, room, msg.hostSecret)) return;
        room.isPlayingAudio = msg.isPlaying;
        this.broadcast(room);
        return;
      }

      case 'host:reveal_round': {
        if (!this.verifyHost(ws, room, msg.hostSecret)) return;
        room.phase = 'REVEAL';
        room.isPlayingAudio = false;
        room.buzzedPlayerId = null;
        room.buzzLockedUntil = null;
        this.broadcast(room);
        return;
      }

      case 'host:next_round': {
        if (!this.verifyHost(ws, room, msg.hostSecret)) return;
        const nextIdx = room.roundIndex + 1;
        if (nextIdx >= room.tracks.length) {
          room.phase = 'FINISHED';
          room.isPlayingAudio = false;
          this.broadcast(room);
          return;
        }
        room.roundIndex = nextIdx;
        room.phase = 'PLAYING';
        room.submissions.clear();
        room.buzzedPlayerId = null;
        room.buzzedPlayerName = null;
        room.buzzLockedUntil = null;
        room.roundStartedAt = Date.now();
        room.isPlayingAudio = true;
        this.broadcast(room);
        return;
      }

      case 'host:restart_quiz': {
        if (!this.verifyHost(ws, room, msg.hostSecret)) return;
        room.roundIndex = 0;
        room.phase = 'LOBBY';
        room.submissions.clear();
        room.buzzedPlayerId = null;
        room.buzzedPlayerName = null;
        room.buzzLockedUntil = null;
        room.roundStartedAt = null;
        room.isPlayingAudio = false;
        for (const p of room.players.values()) {
          p.score = 0;
          p.lastResponseMs = undefined;
        }
        this.broadcast(room);
        return;
      }

      case 'host:add_player': {
        if (!this.verifyHost(ws, room, msg.hostSecret)) return;
        const cleanName = msg.playerName?.trim().slice(0, 24);
        if (!cleanName) return;

        const existingName = matchKnownPlayerName(
          cleanName,
          Array.from(room.players.values()).map((p) => p.name)
        );
        if (existingName) {
          this.send(ws, {
            type: 'error',
            message: `${existingName} er allerede med i poengtavlen.`,
          });
          return;
        }

        const playerId = crypto.randomBytes(6).toString('hex');
        const color =
          msg.color || PLAYER_COLORS[room.players.size % PLAYER_COLORS.length];
        room.players.set(playerId, {
          id: playerId,
          name: cleanName,
          color,
          score: 0,
          connected: true,
        });
        this.broadcast(room);
        return;
      }

      case 'host:remove_player': {
        if (!this.verifyHost(ws, room, msg.hostSecret)) return;
        room.players.delete(msg.playerId);
        room.submissions.delete(msg.playerId);
        this.broadcast(room);
        return;
      }

      case 'host:submit_oral_answer': {
        if (!this.verifyHost(ws, room, msg.hostSecret)) return;
        const track = room.tracks[room.roundIndex];
        if (!track) return;
        if (room.phase !== 'PLAYING' && room.phase !== 'BUZZED') return;

        const playersList = Array.from(room.players.values());
        let spokenName = (msg.playerName || '').trim().slice(0, 24);

        if (!spokenName) {
          if (playersList.length === 1) {
            spokenName = playersList[0].name;
          } else {
            this.send(ws, {
              type: 'error',
              message:
                'Oppgi eller si navnet på deltakeren før svaret (f.eks. «Magnus: U2 med With or Without You»).',
            });
            return;
          }
        }

        const matchedName = matchKnownPlayerName(
          spokenName,
          playersList.map((p) => p.name)
        );
        let player = matchedName
          ? playersList.find((p) => p.name === matchedName)
          : undefined;

        if (!player) {
          const playerId = crypto.randomBytes(6).toString('hex');
          const color = PLAYER_COLORS[room.players.size % PLAYER_COLORS.length];
          player = {
            id: playerId,
            name: spokenName,
            color,
            score: 0,
            connected: true,
          };
          room.players.set(playerId, player);
        }

        const now = Date.now();
        const responseTimeMs = room.roundStartedAt
          ? Math.max(0, now - room.roundStartedAt)
          : 0;
        const result = scoreSubmission(
          msg.guessArtist || '',
          msg.guessTitle || '',
          track.artist,
          track.title
        );

        const prevSub = room.submissions.get(player.id);
        const prevPoints = prevSub?.pointsAwarded ?? 0;

        const submission: Submission = {
          playerId: player.id,
          playerName: player.name,
          guessArtist: (msg.guessArtist || '').trim(),
          guessTitle: (msg.guessTitle || '').trim(),
          usedVoice: true,
          artistCorrect: result.artistCorrect,
          titleCorrect: result.titleCorrect,
          pointsAwarded: result.totalPoints,
          submittedAt: now,
          responseTimeMs,
        };

        room.submissions.set(player.id, submission);
        player.score = Math.max(0, player.score - prevPoints + result.totalPoints);
        player.lastResponseMs = responseTimeMs;
        room.isPlayingAudio = false;

        this.broadcast(room);
        return;
      }

      case 'host:override_submission': {
        if (!this.verifyHost(ws, room, msg.hostSecret)) return;
        let sub = room.submissions.get(msg.playerId);
        const player = room.players.get(msg.playerId);
        if (!player) return;

        if (!sub) {
          // Host can award points directly even if player shouted answer in the room
          sub = {
            playerId: player.id,
            playerName: player.name,
            guessArtist: '(Muntlig i rommet)',
            guessTitle: '(Muntlig i rommet)',
            usedVoice: true,
            artistCorrect: false,
            titleCorrect: false,
            pointsAwarded: 0,
            submittedAt: Date.now(),
            responseTimeMs: room.roundStartedAt ? Date.now() - room.roundStartedAt : 0,
          };
          room.submissions.set(player.id, sub);
        }

        const prevPoints = sub.pointsAwarded;
        sub.artistCorrect = msg.artistCorrect;
        sub.titleCorrect = msg.titleCorrect;
        sub.pointsAwarded = (msg.artistCorrect ? 1 : 0) + (msg.titleCorrect ? 1 : 0);
        sub.overriddenByHost = true;

        player.score = Math.max(0, player.score - prevPoints + sub.pointsAwarded);
        this.broadcast(room);
        return;
      }

      case 'player:join': {
        const cleanName = msg.playerName?.trim().slice(0, 24);
        if (!cleanName) {
          this.send(ws, { type: 'error', message: 'Skriv inn et navn eller lagnavn.' });
          return;
        }

        const existingPlayer = msg.playerId ? room.players.get(msg.playerId) : undefined;
        if (existingPlayer) {
          existingPlayer.name = cleanName;
          existingPlayer.connected = true;
          room.socketMeta.set(ws, { role: 'player', playerId: existingPlayer.id });
          this.send(ws, {
            type: 'player:joined',
            playerId: existingPlayer.id,
            playerName: existingPlayer.name,
            color: existingPlayer.color,
          });
          this.broadcast(room);
          return;
        }

        const playerId = crypto.randomBytes(6).toString('hex');
        const color =
          msg.color || PLAYER_COLORS[room.players.size % PLAYER_COLORS.length];
        const player: Player = {
          id: playerId,
          name: cleanName,
          color,
          score: 0,
          connected: true,
        };
        room.players.set(playerId, player);
        room.socketMeta.set(ws, { role: 'player', playerId });

        this.send(ws, {
          type: 'player:joined',
          playerId,
          playerName: cleanName,
          color,
        });
        this.broadcast(room);
        return;
      }

      case 'player:buzz': {
        const player = room.players.get(msg.playerId);
        if (!player) {
          this.send(ws, { type: 'error', message: 'Fant ikke deltaker i rommet.' });
          return;
        }
        if (room.mode !== 'buzzer' || room.phase !== 'PLAYING') {
          return;
        }
        // Only the very first player locks the buzzer
        if (room.buzzedPlayerId !== null) {
          return;
        }
        room.buzzedPlayerId = player.id;
        room.buzzedPlayerName = player.name;
        room.phase = 'BUZZED';
        room.isPlayingAudio = false;
        room.buzzLockedUntil = Date.now() + 25_000;
        this.broadcast(room);
        return;
      }

      case 'player:submit': {
        const player = room.players.get(msg.playerId);
        const track = room.tracks[room.roundIndex];
        if (!player || !track) return;
        if (room.phase !== 'PLAYING' && room.phase !== 'BUZZED') return;

        if (room.mode === 'buzzer' && room.phase === 'BUZZED' && room.buzzedPlayerId !== player.id) {
          this.send(ws, {
            type: 'error',
            message: `${room.buzzedPlayerName} trykket først og svarer nå.`,
          });
          return;
        }

        // Prevent duplicate submissions in same round unless host re-opened
        const existingSub = room.submissions.get(player.id);
        if (existingSub) return;

        const now = Date.now();
        const responseTimeMs = room.roundStartedAt ? Math.max(0, now - room.roundStartedAt) : 0;
        const result = scoreSubmission(
          msg.guessArtist || '',
          msg.guessTitle || '',
          track.artist,
          track.title
        );

        const submission: Submission = {
          playerId: player.id,
          playerName: player.name,
          guessArtist: (msg.guessArtist || '').trim(),
          guessTitle: (msg.guessTitle || '').trim(),
          usedVoice: Boolean(msg.usedVoice),
          artistCorrect: result.artistCorrect,
          titleCorrect: result.titleCorrect,
          pointsAwarded: result.totalPoints,
          submittedAt: now,
          responseTimeMs,
        };

        room.submissions.set(player.id, submission);
        player.score += result.totalPoints;
        player.lastResponseMs = responseTimeMs;

        if (room.mode === 'buzzer') {
          // Move to REVEAL if they scored or everyone buzzed, or keep in REVEAL so Host sees result and can override/next
          room.phase = 'REVEAL';
          room.isPlayingAudio = false;
          room.buzzLockedUntil = null;
        } else {
          // In simultaneous mode, auto-reveal once all connected players have submitted
          const connectedPlayers = Array.from(room.players.values()).filter((p) => p.connected);
          if (
            connectedPlayers.length > 0 &&
            connectedPlayers.every((p) => room.submissions.has(p.id))
          ) {
            room.phase = 'REVEAL';
            room.isPlayingAudio = false;
          }
        }

        this.broadcast(room);
        return;
      }
    }
  }

  private verifyHost(ws: WebSocket, room: Room, hostSecret: string): boolean {
    if (hostSecret !== room.hostSecret) {
      this.send(ws, { type: 'error', message: 'Ugyldig vertsnøkkel.' });
      return false;
    }
    return true;
  }

  private toSnapshot(room: Room): RoomStateSnapshot {
    const track = room.tracks[room.roundIndex];
    const showReveal = room.phase === 'REVEAL' || room.phase === 'FINISHED';

    return {
      roomCode: room.roomCode,
      mode: room.mode,
      phase: room.phase,
      roundDurationSec: room.roundDurationSec,
      players: sortLeaderboard(Array.from(room.players.values())),
      currentRound: track
        ? {
            roundIndex: room.roundIndex,
            totalRounds: room.tracks.length,
            categoryLabel: track.categoryLabel,
            source: track.source,
            triviaQuestion: track.triviaQuestion,
            durationSec: track.durationSec,
            startedAt: room.roundStartedAt,
          }
        : null,
      buzzedPlayerId: room.buzzedPlayerId,
      buzzedPlayerName: room.buzzedPlayerName,
      buzzLockedUntil: room.buzzLockedUntil,
      submissions: Array.from(room.submissions.values()),
      submittedPlayerIds: Array.from(room.submissions.keys()),
      reveal:
        showReveal && track
          ? {
              artist: track.artist,
              title: track.title,
              artworkUrl: track.artworkUrl,
              year: track.year,
              triviaQuestion: track.triviaQuestion,
              triviaAnswer: track.triviaAnswer,
              licenseNote: track.licenseNote,
              source: track.source,
            }
          : null,
      isPlayingAudio: room.isPlayingAudio,
      createdAt: room.createdAt,
    };
  }

  private send(ws: WebSocket, payload: ServerToClientMessage) {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  private broadcast(room: Room) {
    const payload = JSON.stringify({
      type: 'room:state',
      state: this.toSnapshot(room),
    } satisfies ServerToClientMessage);

    for (const ws of room.sockets) {
      if (ws.readyState === ws.OPEN) {
        ws.send(payload);
      }
    }
  }
}
