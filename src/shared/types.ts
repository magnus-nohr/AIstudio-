export type QuizCategoryId =
  | 'norske'
  | 'eighties'
  | 'nineties_2000s'
  | 'rock_pop'
  | 'film_tv'
  | 'open_access'
  | 'local_mp3';

export type QuizMode = 'buzzer' | 'simultaneous';

export type RoomPhase = 'LOBBY' | 'PLAYING' | 'BUZZED' | 'REVEAL' | 'FINISHED';

export interface QuizCategoryInfo {
  id: QuizCategoryId;
  label: string;
  description: string;
  sourceLabel: string;
  accentColor: string;
}

export interface QuizTrack {
  id: string;
  artist: string;
  title: string;
  category: QuizCategoryId;
  categoryLabel: string;
  source: 'itunes' | 'archive' | 'local' | 'synth';
  audioUrl?: string;
  artworkUrl?: string;
  year?: string;
  triviaQuestion?: string;
  triviaAnswer?: string;
  startOffsetSec?: number;
  durationSec: number;
  licenseNote?: string;
}

export interface Player {
  id: string;
  name: string;
  color: string;
  score: number;
  connected: boolean;
  lastResponseMs?: number;
}

export interface Submission {
  playerId: string;
  playerName: string;
  guessArtist: string;
  guessTitle: string;
  usedVoice: boolean;
  artistCorrect: boolean;
  titleCorrect: boolean;
  pointsAwarded: number;
  submittedAt: number;
  responseTimeMs: number;
  overriddenByHost?: boolean;
}

export interface SafeRoundInfo {
  roundIndex: number;
  totalRounds: number;
  categoryLabel: string;
  source: QuizTrack['source'];
  triviaQuestion?: string;
  durationSec: number;
  startedAt: number | null;
}

export interface TrackRevealInfo {
  artist: string;
  title: string;
  artworkUrl?: string;
  year?: string;
  triviaQuestion?: string;
  triviaAnswer?: string;
  licenseNote?: string;
  source: QuizTrack['source'];
}

export interface RoomStateSnapshot {
  roomCode: string;
  mode: QuizMode;
  phase: RoomPhase;
  roundDurationSec: number;
  players: Player[];
  currentRound: SafeRoundInfo | null;
  buzzedPlayerId: string | null;
  buzzedPlayerName: string | null;
  buzzLockedUntil: number | null;
  submissions: Submission[];
  submittedPlayerIds: string[];
  reveal: TrackRevealInfo | null;
  isPlayingAudio: boolean;
  createdAt: number;
}

export type ClientToServerMessage =
  | {
      type: 'host:create_room';
      categories: QuizCategoryId[];
      count: number;
      customTracks: QuizTrack[];
      mode: QuizMode;
      roundDurationSec?: number;
    }
  | {
      type: 'host:subscribe';
      roomCode: string;
      hostSecret: string;
    }
  | {
      type: 'host:start_round';
      roomCode: string;
      hostSecret: string;
      roundIndex?: number;
    }
  | {
      type: 'host:toggle_audio';
      roomCode: string;
      hostSecret: string;
      isPlaying: boolean;
    }
  | {
      type: 'host:reveal_round';
      roomCode: string;
      hostSecret: string;
    }
  | {
      type: 'host:next_round';
      roomCode: string;
      hostSecret: string;
    }
  | {
      type: 'host:override_submission';
      roomCode: string;
      hostSecret: string;
      playerId: string;
      artistCorrect: boolean;
      titleCorrect: boolean;
    }
  | {
      type: 'host:update_mode';
      roomCode: string;
      hostSecret: string;
      mode: QuizMode;
    }
  | {
      type: 'host:restart_quiz';
      roomCode: string;
      hostSecret: string;
    }
  | {
      type: 'host:add_player';
      roomCode: string;
      hostSecret: string;
      playerName: string;
      color?: string;
    }
  | {
      type: 'host:remove_player';
      roomCode: string;
      hostSecret: string;
      playerId: string;
    }
  | {
      type: 'host:submit_oral_answer';
      roomCode: string;
      hostSecret: string;
      playerName: string;
      guessArtist: string;
      guessTitle: string;
      rawTranscript?: string;
    }
  | {
      type: 'player:join';
      roomCode: string;
      playerName: string;
      playerId?: string;
      color?: string;
    }
  | {
      type: 'player:buzz';
      roomCode: string;
      playerId: string;
    }
  | {
      type: 'player:submit';
      roomCode: string;
      playerId: string;
      guessArtist: string;
      guessTitle: string;
      usedVoice?: boolean;
    }
  | {
      type: 'voice:transcribe';
      requestId: string;
      audioBase64: string;
      mimeType: string;
      knownPlayers: string[];
      expectPlayerName: boolean;
    };

export type ServerToClientMessage =
  | {
      type: 'room:created';
      roomCode: string;
      hostSecret: string;
      tracks: QuizTrack[];
      state: RoomStateSnapshot;
    }
  | {
      type: 'room:state';
      state: RoomStateSnapshot;
    }
  | {
      type: 'player:joined';
      playerId: string;
      playerName: string;
      color: string;
    }
  | {
      type: 'voice:result';
      requestId: string;
      transcript: string;
      playerName: string;
      artist: string;
      title: string;
    }
  | {
      type: 'voice:error';
      requestId: string;
      message: string;
    }
  | {
      type: 'error';
      message: string;
    };
