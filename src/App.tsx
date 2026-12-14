import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  Player,
  QuizCategoryId,
  QuizCategoryInfo,
  QuizMode,
  QuizTrack,
  RoomStateSnapshot,
  Submission,
} from './shared/types';
import { useQuizSocket } from './hooks/useQuizSocket';
import { HostSetup } from './components/HostSetup';
import { HostLiveStage } from './components/HostLiveStage';
import { MobilePlayerView } from './components/MobilePlayerView';
import {
  matchKnownPlayerName,
  scoreSubmission,
  sortLeaderboard,
} from './utils/quizScoring';

const LOCAL_PLAYER_COLORS = [
  '#E59A2B',
  '#38BDF8',
  '#34D399',
  '#FB7185',
  '#A78BFA',
  '#FBBF24',
  '#2DD4BF',
  '#F472B6',
];

async function safeFetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    credentials: 'same-origin',
  });
  const ct = res.headers.get('content-type') || '';
  if (res.url.includes('__cookie_check') || !ct.includes('application/json')) {
    throw new Error('PROXY_COOKIE_BLOCKED');
  }
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

const FALLBACK_CATEGORIES: QuizCategoryInfo[] = [
  {
    id: 'norske',
    label: 'Norske Klassikere',
    description: 'a-ha, Karpe, Sigrid, Aurora, Madcon, Röyksopp og DumDum Boys',
    sourceLabel: 'Lovlig 30s strømming',
    accentColor: '#E59A2B',
  },
  {
    id: 'eighties',
    label: '80-tallets Hits',
    description: 'Synth, arena-rock og udødelige popklassikere fra 1980-tallet',
    sourceLabel: 'Lovlig 30s strømming',
    accentColor: '#F5F3EE',
  },
  {
    id: 'nineties_2000s',
    label: '90- & 2000-tallet',
    description: 'Britpop, Eurodance, R&B og millennium-favoritter',
    sourceLabel: 'Lovlig 30s strømming',
    accentColor: '#38BDF8',
  },
  {
    id: 'rock_pop',
    label: 'Rock & Pop-ikoner',
    description: 'Tidløse legender fra 60- og 70-tallet til i dag',
    sourceLabel: 'Lovlig 30s strømming',
    accentColor: '#FB7185',
  },
  {
    id: 'film_tv',
    label: 'Film, TV & Spill',
    description: 'Kjente temaer fra kino, serier og klassiske lydspor',
    sourceLabel: 'Lovlig 30s strømming',
    accentColor: '#A78BFA',
  },
  {
    id: 'open_access',
    label: 'Open Access (Fri musikk)',
    description: 'Public Domain & Creative Commons-opptak fra Internet Archive',
    sourceLabel: 'Open Access MP3',
    accentColor: '#34D399',
  },
];

export default function App() {
  const initialParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const joinParam = initialParams?.get('join')?.trim().toUpperCase() || '';
  const autostartParam = initialParams?.get('autostart') === '1';

  const [view, setView] = useState<'setup' | 'host' | 'player'>(
    joinParam ? 'player' : 'setup'
  );
  const [categories, setCategories] = useState<QuizCategoryInfo[]>(FALLBACK_CATEGORIES);
  const [selectedCategories, setSelectedCategories] = useState<QuizCategoryId[]>([
    'norske',
    'eighties',
  ]);
  const [mode, setMode] = useState<QuizMode>('buzzer');
  const [roundCount, setRoundCount] = useState<number>(8);
  const [customTracks, setCustomTracks] = useState<QuizTrack[]>([]);
  const [activeTracks, setActiveTracks] = useState<QuizTrack[]>([]);
  const [hostCreds, setHostCreds] = useState<{
    roomCode: string;
    hostSecret: string;
  } | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [localRoomState, setLocalRoomState] = useState<RoomStateSnapshot | null>(null);

  const autostartTriggeredRef = useRef(false);
  const pendingLocalUrlsRef = useRef<Map<string, string>>(new Map());
  const wsCreateTimeoutRef = useRef<number | null>(null);

  const {
    connected,
    roomState,
    createdRoom,
    clearCreatedRoom,
    joinedPlayer,
    error,
    clearError,
    send,
    transcribeVoice,
  } = useQuizSocket();

  // Complete room creation when server responds over WebSocket
  useEffect(() => {
    if (!createdRoom) return;
    if (wsCreateTimeoutRef.current) {
      window.clearTimeout(wsCreateTimeoutRef.current);
      wsCreateTimeoutRef.current = null;
    }
    const localMap = pendingLocalUrlsRef.current;
    const restoredTracks = createdRoom.tracks.map((t) => {
      const localUrl = localMap.get(t.id);
      return localUrl ? { ...t, audioUrl: localUrl } : t;
    });
    setLocalRoomState(null);
    setActiveTracks(restoredTracks);
    setHostCreds({
      roomCode: createdRoom.roomCode,
      hostSecret: createdRoom.hostSecret,
    });
    setView('host');
    setIsCreating(false);
    setSetupError(null);
    clearCreatedRoom();
  }, [createdRoom, clearCreatedRoom]);

  useEffect(() => {
    if (view === 'setup' && error && isCreating) {
      if (wsCreateTimeoutRef.current) {
        window.clearTimeout(wsCreateTimeoutRef.current);
        wsCreateTimeoutRef.current = null;
      }
      setIsCreating(false);
      setSetupError(error);
      clearError();
    }
  }, [view, error, isCreating, clearError]);

  // Load categories from backend
  useEffect(() => {
    void safeFetchJson<{ categories?: QuizCategoryInfo[] }>('/api/categories')
      .then((data) => {
        if (data?.categories?.length) {
          setCategories(data.categories);
        }
      })
      .catch(() => {});
  }, []);

  // Mirror phase to body dataset for state visibility & testing
  useEffect(() => {
    if (view === 'setup') {
      document.body.dataset.state = 'title';
    } else if (roomState?.phase === 'FINISHED' || localRoomState?.phase === 'FINISHED') {
      document.body.dataset.state = 'gameover';
    } else {
      document.body.dataset.state = 'playing';
    }
  }, [view, roomState?.phase, localRoomState?.phase]);

  const handleToggleCategory = (id: QuizCategoryId) => {
    setSelectedCategories((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
    );
  };

  const handleAddCustomTrack = (track: QuizTrack) => {
    setCustomTracks((prev) => [...prev, track]);
  };

  const handleUpdateCustomTrack = (id: string, patch: Partial<QuizTrack>) => {
    setCustomTracks((prev) =>
      prev.map((t) => (t.id === id ? { ...t, ...patch } : t))
    );
  };

  const handleRemoveCustomTrack = (id: string) => {
    setCustomTracks((prev) => prev.filter((t) => t.id !== id));
  };

  const buildLocalRoomSnapshot = useCallback(
    (tracks: QuizTrack[], quizMode: QuizMode): RoomStateSnapshot => {
      const firstTrack = tracks[0];
      return {
        roomCode: 'STUE',
        mode: quizMode,
        phase: 'LOBBY',
        roundDurationSec: 30,
        players: [],
        currentRound: firstTrack
          ? {
              roundIndex: 0,
              totalRounds: tracks.length,
              categoryLabel: firstTrack.categoryLabel,
              source: firstTrack.source,
              triviaQuestion: firstTrack.triviaQuestion,
              durationSec: firstTrack.durationSec,
              startedAt: null,
            }
          : null,
        buzzedPlayerId: null,
        buzzedPlayerName: null,
        buzzLockedUntil: null,
        submissions: [],
        submittedPlayerIds: [],
        reveal: null,
        isPlayingAudio: false,
        createdAt: Date.now(),
      };
    },
    []
  );

  const handleStartLocalQuiz = useCallback(() => {
    if (customTracks.length === 0) {
      setSetupError('Legg til minst én lokal MP3-låt først.');
      return;
    }
    setSetupError(null);
    setActiveTracks(customTracks);
    setHostCreds(null);
    setLocalRoomState(buildLocalRoomSnapshot(customTracks, mode));
    setView('host');
  }, [customTracks, mode, buildLocalRoomSnapshot]);

  const createRoomViaHttp = useCallback(async () => {
    let generatedTracks: QuizTrack[] = [];
    if (selectedCategories.length > 0) {
      try {
        const data = await safeFetchJson<{ tracks: QuizTrack[] }>('/api/tracks/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            categories: selectedCategories,
            count: roundCount,
          }),
        });
        generatedTracks = data.tracks || [];
      } catch (err) {
        if (customTracks.length === 0) {
          throw err;
        }
      }
    }

    const combinedTracks = [...customTracks, ...generatedTracks];
    if (combinedTracks.length === 0) {
      throw new Error('NO_TRACKS');
    }

    const serverTracks = combinedTracks.map((t) => ({
      ...t,
      audioUrl: t.source === 'local' ? undefined : t.audioUrl,
    }));

    const created = await safeFetchJson<{ roomCode: string; hostSecret: string }>(
      '/api/rooms',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tracks: serverTracks,
          mode,
          roundDurationSec: 30,
        }),
      }
    );

    setLocalRoomState(null);
    setActiveTracks(combinedTracks);
    setHostCreds(created);
    setView('host');

    send({
      type: 'host:subscribe',
      roomCode: created.roomCode,
      hostSecret: created.hostSecret,
    });
  }, [selectedCategories, customTracks, roundCount, mode, send]);

  const handleCreateRoom = useCallback(async () => {
    if (selectedCategories.length === 0 && customTracks.length === 0) {
      setSetupError('Velg minst én kategori eller legg til lokale MP3-låter.');
      return;
    }

    setIsCreating(true);
    setSetupError(null);

    const localMap = new Map<string, string>();
    for (const t of customTracks) {
      if (t.source === 'local' && t.audioUrl) {
        localMap.set(t.id, t.audioUrl);
      }
    }
    pendingLocalUrlsRef.current = localMap;

    const strippedCustomTracks = customTracks.map((t) => ({
      ...t,
      audioUrl: t.source === 'local' ? undefined : t.audioUrl,
    }));

    if (connected) {
      send({
        type: 'host:create_room',
        categories: selectedCategories,
        count: roundCount,
        customTracks: strippedCustomTracks,
        mode,
        roundDurationSec: 30,
      });

      if (wsCreateTimeoutRef.current) {
        window.clearTimeout(wsCreateTimeoutRef.current);
      }
      wsCreateTimeoutRef.current = window.setTimeout(() => {
        wsCreateTimeoutRef.current = null;
        void createRoomViaHttp()
          .catch((err) => {
            if (err instanceof Error && err.message === 'NO_TRACKS') {
              setSetupError('Fant ingen spillbare låter. Prøv å velge flere kategorier.');
            } else {
              setSetupError(
                'Kunne ikke nå quiz-serveren akkurat nå. Prøv igjen eller start lokal stue-quiz nedenfor.'
              );
            }
          })
          .finally(() => setIsCreating(false));
      }, 6000);
      return;
    }

    try {
      await createRoomViaHttp();
    } catch (err) {
      if (err instanceof Error && err.message === 'NO_TRACKS') {
        setSetupError('Fant ingen spillbare låter. Prøv å velge flere kategorier.');
      } else {
        setSetupError(
          'Kunne ikke nå quiz-serveren akkurat nå. Prøv igjen eller start lokal stue-quiz nedenfor.'
        );
      }
    } finally {
      setIsCreating(false);
    }
  }, [selectedCategories, customTracks, roundCount, mode, connected, send, createRoomViaHttp]);

  // Support ?autostart=1 for instant lobby verification
  useEffect(() => {
    if (autostartParam && !joinParam && !autostartTriggeredRef.current) {
      autostartTriggeredRef.current = true;
      void handleCreateRoom();
    }
  }, [autostartParam, joinParam, handleCreateRoom]);

  if (view === 'player') {
    return (
      <MobilePlayerView
        initialRoomCode={joinParam}
        connected={connected}
        roomState={roomState}
        joinedPlayer={joinedPlayer}
        error={error}
        onClearError={clearError}
        onJoin={(roomCode, playerName, color) =>
          send({ type: 'player:join', roomCode, playerName, color })
        }
        onBuzz={(roomCode, playerId) =>
          send({ type: 'player:buzz', roomCode, playerId })
        }
        onSubmitAnswer={(roomCode, playerId, guessArtist, guessTitle, usedVoice) =>
          send({
            type: 'player:submit',
            roomCode,
            playerId,
            guessArtist,
            guessTitle,
            usedVoice,
          })
        }
        onTranscribeVoice={connected ? transcribeVoice : undefined}
        onBackToHost={() => setView('setup')}
      />
    );
  }

  if (view === 'host' && localRoomState) {
    const updateLocal = (updater: (prev: RoomStateSnapshot) => RoomStateSnapshot) => {
      setLocalRoomState((prev) => (prev ? updater(prev) : prev));
    };

    const toRevealPayload = (track: QuizTrack) => ({
      artist: track.artist,
      title: track.title,
      artworkUrl: track.artworkUrl,
      year: track.year,
      triviaQuestion: track.triviaQuestion,
      triviaAnswer: track.triviaAnswer,
      licenseNote: track.licenseNote,
      source: track.source,
    });

    return (
      <HostLiveStage
        roomState={localRoomState}
        tracks={activeTracks}
        connected={true}
        localOnly={true}
        onStartRound={(roundIndex) =>
          updateLocal((prev) => {
            const idx = typeof roundIndex === 'number' ? roundIndex : prev.currentRound?.roundIndex ?? 0;
            const track = activeTracks[idx];
            if (!track) return { ...prev, phase: 'FINISHED', isPlayingAudio: false };
            return {
              ...prev,
              phase: 'PLAYING',
              currentRound: {
                roundIndex: idx,
                totalRounds: activeTracks.length,
                categoryLabel: track.categoryLabel,
                source: track.source,
                triviaQuestion: track.triviaQuestion,
                durationSec: track.durationSec,
                startedAt: Date.now(),
              },
              submissions: [],
              submittedPlayerIds: [],
              reveal: null,
              isPlayingAudio: true,
            };
          })
        }
        onToggleAudio={(isPlaying) =>
          updateLocal((prev) => ({ ...prev, isPlayingAudio: isPlaying }))
        }
        onRevealRound={() =>
          updateLocal((prev) => {
            const idx = prev.currentRound?.roundIndex ?? 0;
            const track = activeTracks[idx];
            return {
              ...prev,
              phase: 'REVEAL',
              isPlayingAudio: false,
              reveal: track ? toRevealPayload(track) : null,
            };
          })
        }
        onNextRound={() =>
          updateLocal((prev) => {
            const nextIdx = (prev.currentRound?.roundIndex ?? 0) + 1;
            const track = activeTracks[nextIdx];
            if (!track) {
              return { ...prev, phase: 'FINISHED', isPlayingAudio: false };
            }
            return {
              ...prev,
              phase: 'PLAYING',
              currentRound: {
                roundIndex: nextIdx,
                totalRounds: activeTracks.length,
                categoryLabel: track.categoryLabel,
                source: track.source,
                triviaQuestion: track.triviaQuestion,
                durationSec: track.durationSec,
                startedAt: Date.now(),
              },
              submissions: [],
              submittedPlayerIds: [],
              reveal: null,
              isPlayingAudio: true,
            };
          })
        }
        onUpdateMode={(nextMode) =>
          updateLocal((prev) => ({ ...prev, mode: nextMode }))
        }
        onAddPlayer={(playerName) =>
          updateLocal((prev) => {
            const clean = playerName.trim().slice(0, 24);
            if (!clean) return prev;
            if (matchKnownPlayerName(clean, prev.players.map((p) => p.name))) return prev;
            const newPlayer: Player = {
              id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              name: clean,
              color: LOCAL_PLAYER_COLORS[prev.players.length % LOCAL_PLAYER_COLORS.length],
              score: 0,
              connected: true,
            };
            return { ...prev, players: sortLeaderboard([...prev.players, newPlayer]) };
          })
        }
        onRemovePlayer={(playerId) =>
          updateLocal((prev) => ({
            ...prev,
            players: prev.players.filter((p) => p.id !== playerId),
            submissions: prev.submissions.filter((s) => s.playerId !== playerId),
            submittedPlayerIds: prev.submittedPlayerIds.filter((id) => id !== playerId),
          }))
        }
        onOverrideSubmission={(playerId, artistCorrect, titleCorrect) =>
          updateLocal((prev) => {
            const player = prev.players.find((p) => p.id === playerId);
            if (!player) return prev;
            const existing = prev.submissions.find((s) => s.playerId === playerId);
            const prevPts = existing?.pointsAwarded ?? 0;
            const nextPts = (artistCorrect ? 1 : 0) + (titleCorrect ? 1 : 0);
            const updatedSub: Submission = existing
              ? {
                  ...existing,
                  artistCorrect,
                  titleCorrect,
                  pointsAwarded: nextPts,
                  overriddenByHost: true,
                }
              : {
                  playerId: player.id,
                  playerName: player.name,
                  guessArtist: '(Muntlig i stua)',
                  guessTitle: '(Muntlig i stua)',
                  usedVoice: true,
                  artistCorrect,
                  titleCorrect,
                  pointsAwarded: nextPts,
                  submittedAt: Date.now(),
                  responseTimeMs: 0,
                  overriddenByHost: true,
                };
            const nextSubs = existing
              ? prev.submissions.map((s) => (s.playerId === playerId ? updatedSub : s))
              : [...prev.submissions, updatedSub];
            const nextPlayers = sortLeaderboard(
              prev.players.map((p) =>
                p.id === playerId
                  ? { ...p, score: Math.max(0, p.score - prevPts + nextPts) }
                  : p
              )
            );
            return {
              ...prev,
              players: nextPlayers,
              submissions: nextSubs,
              submittedPlayerIds: Array.from(new Set([...prev.submittedPlayerIds, playerId])),
            };
          })
        }
        onSubmitOralAnswer={(playerName, guessArtist, guessTitle) =>
          updateLocal((prev) => {
            const track = activeTracks[prev.currentRound?.roundIndex ?? 0];
            if (!track) return prev;
            let players = [...prev.players];
            let spokenName = playerName.trim().slice(0, 24);
            if (!spokenName && players.length === 1) {
              spokenName = players[0].name;
            }
            if (!spokenName) return prev;
            const matched = matchKnownPlayerName(spokenName, players.map((p) => p.name));
            let target = matched ? players.find((p) => p.name === matched) : undefined;
            if (!target) {
              target = {
                id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                name: spokenName,
                color: LOCAL_PLAYER_COLORS[players.length % LOCAL_PLAYER_COLORS.length],
                score: 0,
                connected: true,
              };
              players.push(target);
            }
            const scored = scoreSubmission(guessArtist, guessTitle, track.artist, track.title);
            const existing = prev.submissions.find((s) => s.playerId === target.id);
            const prevPts = existing?.pointsAwarded ?? 0;
            const sub: Submission = {
              playerId: target.id,
              playerName: target.name,
              guessArtist: guessArtist.trim(),
              guessTitle: guessTitle.trim(),
              usedVoice: true,
              artistCorrect: scored.artistCorrect,
              titleCorrect: scored.titleCorrect,
              pointsAwarded: scored.totalPoints,
              submittedAt: Date.now(),
              responseTimeMs: 0,
            };
            const nextSubs = existing
              ? prev.submissions.map((s) => (s.playerId === target.id ? sub : s))
              : [...prev.submissions, sub];
            players = sortLeaderboard(
              players.map((p) =>
                p.id === target.id
                  ? { ...p, score: Math.max(0, p.score - prevPts + scored.totalPoints) }
                  : p
              )
            );
            return {
              ...prev,
              players,
              submissions: nextSubs,
              submittedPlayerIds: Array.from(new Set([...prev.submittedPlayerIds, target.id])),
              isPlayingAudio: false,
            };
          })
        }
        onTranscribeVoice={connected ? transcribeVoice : undefined}
        onRestartQuiz={() =>
          updateLocal((prev) => {
            const base = buildLocalRoomSnapshot(activeTracks, prev.mode);
            return {
              ...base,
              players: prev.players.map((p) => ({ ...p, score: 0 })),
            };
          })
        }
        onExitToSetup={() => {
          setLocalRoomState(null);
          setView('setup');
        }}
      />
    );
  }

  if (view === 'host' && hostCreds && roomState) {
    return (
      <HostLiveStage
        roomState={roomState}
        tracks={activeTracks}
        connected={connected}
        onStartRound={(roundIndex) =>
          send({
            type: 'host:start_round',
            roomCode: hostCreds.roomCode,
            hostSecret: hostCreds.hostSecret,
            roundIndex,
          })
        }
        onToggleAudio={(isPlaying) =>
          send({
            type: 'host:toggle_audio',
            roomCode: hostCreds.roomCode,
            hostSecret: hostCreds.hostSecret,
            isPlaying,
          })
        }
        onRevealRound={() =>
          send({
            type: 'host:reveal_round',
            roomCode: hostCreds.roomCode,
            hostSecret: hostCreds.hostSecret,
          })
        }
        onNextRound={() =>
          send({
            type: 'host:next_round',
            roomCode: hostCreds.roomCode,
            hostSecret: hostCreds.hostSecret,
          })
        }
        onUpdateMode={(nextMode) =>
          send({
            type: 'host:update_mode',
            roomCode: hostCreds.roomCode,
            hostSecret: hostCreds.hostSecret,
            mode: nextMode,
          })
        }
        onOverrideSubmission={(playerId, artistCorrect, titleCorrect) =>
          send({
            type: 'host:override_submission',
            roomCode: hostCreds.roomCode,
            hostSecret: hostCreds.hostSecret,
            playerId,
            artistCorrect,
            titleCorrect,
          })
        }
        onAddPlayer={(playerName) =>
          send({
            type: 'host:add_player',
            roomCode: hostCreds.roomCode,
            hostSecret: hostCreds.hostSecret,
            playerName,
          })
        }
        onRemovePlayer={(playerId) =>
          send({
            type: 'host:remove_player',
            roomCode: hostCreds.roomCode,
            hostSecret: hostCreds.hostSecret,
            playerId,
          })
        }
        onSubmitOralAnswer={(playerName, guessArtist, guessTitle, rawTranscript) =>
          send({
            type: 'host:submit_oral_answer',
            roomCode: hostCreds.roomCode,
            hostSecret: hostCreds.hostSecret,
            playerName,
            guessArtist,
            guessTitle,
            rawTranscript,
          })
        }
        onTranscribeVoice={connected ? transcribeVoice : undefined}
        onRestartQuiz={() =>
          send({
            type: 'host:restart_quiz',
            roomCode: hostCreds.roomCode,
            hostSecret: hostCreds.hostSecret,
          })
        }
        onExitToSetup={() => {
          setHostCreds(null);
          setView('setup');
        }}
      />
    );
  }

  return (
    <HostSetup
      categories={categories}
      selectedCategories={selectedCategories}
      onToggleCategory={handleToggleCategory}
      mode={mode}
      onChangeMode={setMode}
      roundCount={roundCount}
      onChangeRoundCount={setRoundCount}
      customTracks={customTracks}
      onAddCustomTrack={handleAddCustomTrack}
      onUpdateCustomTrack={handleUpdateCustomTrack}
      onRemoveCustomTrack={handleRemoveCustomTrack}
      onCreateRoom={() => void handleCreateRoom()}
      onStartLocalQuiz={handleStartLocalQuiz}
      onGoToJoin={() => setView('player')}
      isCreating={isCreating}
      setupError={setupError}
    />
  );
}
