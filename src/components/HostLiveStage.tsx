import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Check,
  Copy,
  Eye,
  Mic,
  MicOff,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  Trash2,
  Trophy,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import type {
  QuizMode,
  QuizTrack,
  RoomStateSnapshot,
} from '../shared/types';
import { AudioSpectrum } from './AudioSpectrum';
import { studioAudio } from '../utils/audioPlayer';
import { useVoiceRecorder } from '../hooks/useVoiceRecorder';
import type { SocketVoicePayload, SocketVoiceResult } from '../hooks/useQuizSocket';
import { computeLeaderboardStandings } from '../utils/quizScoring';
import vinylFallbackImg from '../assets/images/magnus_vinyl_record_1797240964895.jpg';

interface HostLiveStageProps {
  roomState: RoomStateSnapshot;
  tracks: QuizTrack[];
  connected: boolean;
  onStartRound: (roundIndex?: number) => void;
  onToggleAudio: (isPlaying: boolean) => void;
  onRevealRound: () => void;
  onNextRound: () => void;
  onUpdateMode: (mode: QuizMode) => void;
  onOverrideSubmission: (
    playerId: string,
    artistCorrect: boolean,
    titleCorrect: boolean
  ) => void;
  onAddPlayer: (playerName: string) => void;
  onRemovePlayer: (playerId: string) => void;
  onSubmitOralAnswer: (
    playerName: string,
    guessArtist: string,
    guessTitle: string,
    rawTranscript?: string
  ) => void;
  onTranscribeVoice?: (payload: SocketVoicePayload) => Promise<SocketVoiceResult>;
  onRestartQuiz: () => void;
  onExitToSetup: () => void;
  localOnly?: boolean;
}

export function HostLiveStage({
  roomState,
  tracks,
  connected,
  onStartRound,
  onToggleAudio,
  onRevealRound,
  onNextRound,
  onUpdateMode,
  onOverrideSubmission,
  onAddPlayer,
  onRemovePlayer,
  onSubmitOralAnswer,
  onTranscribeVoice,
  onRestartQuiz,
  onExitToSetup,
  localOnly = false,
}: HostLiveStageProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [remainingSec, setRemainingSec] = useState(roomState.roundDurationSec);
  const [newPlayerName, setNewPlayerName] = useState('');
  const [pendingVoiceDraft, setPendingVoiceDraft] = useState<{
    transcript: string;
    playerName: string;
    artist: string;
    title: string;
    autoSubmitted: boolean;
  } | null>(null);

  const lastRoundPlayedRef = useRef<number>(-1);
  const prevPhaseRef = useRef(roomState.phase);

  const isDevPreviewHost =
    typeof window !== 'undefined' &&
    window.location.hostname.startsWith('ais-dev-');

  const publicShareHostUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return window.location.origin.replace('://ais-dev-', '://ais-pre-');
  }, []);

  const joinUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return `${window.location.origin}/?join=${roomState.roomCode}`;
  }, [roomState.roomCode]);

  const {
    supported: voiceSupported,
    recording: voiceRecording,
    recordingSec,
    maxRecordingSec,
    processing: voiceProcessing,
    transcript: voiceTranscript,
    voiceError,
    startRecording,
    stopRecording,
    clearVoiceError,
    resetVoice,
  } = useVoiceRecorder({
    knownPlayers: roomState.players.map((p) => p.name),
    expectPlayerName: true,
    transcribeFn: onTranscribeVoice,
    onResult: (parsed) => {
      const onlyOnePlayer =
        roomState.players.length === 1 ? roomState.players[0].name : '';
      const resolvedName = parsed.playerName || onlyOnePlayer;

      if (resolvedName && (parsed.artist || parsed.title)) {
        onSubmitOralAnswer(
          resolvedName,
          parsed.artist,
          parsed.title,
          parsed.transcript
        );
        setPendingVoiceDraft({
          transcript: parsed.transcript,
          playerName: resolvedName,
          artist: parsed.artist,
          title: parsed.title,
          autoSubmitted: true,
        });
      } else {
        setPendingVoiceDraft({
          transcript: parsed.transcript,
          playerName: resolvedName,
          artist: parsed.artist,
          title: parsed.title,
          autoSubmitted: false,
        });
      }
    },
  });

  // Clear pending voice draft when moving to a new round
  useEffect(() => {
    if (roomState.phase === 'LOBBY' || roomState.phase === 'REVEAL') {
      // Keep draft visible on REVEAL if needed, clear on next round start
    }
  }, [roomState.phase]);

  useEffect(() => {
    setPendingVoiceDraft(null);
    clearVoiceError();
  }, [roomState.currentRound?.roundIndex]);

  const handleToggleHostRecording = async () => {
    if (voiceRecording) {
      stopRecording();
      return;
    }
    if (roomState.isPlayingAudio) {
      onToggleAudio(false);
    }
    await startRecording();
  };

  const handleAddLocalPlayer = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPlayerName.trim();
    if (!trimmed) return;
    onAddPlayer(trimmed);
    setNewPlayerName('');
  };

  // Generate scannable QR code for mobile participants
  useEffect(() => {
    if (!joinUrl) return;
    void QRCode.toDataURL(joinUrl, {
      width: 240,
      margin: 2,
      color: {
        dark: '#0F1115',
        light: '#F5F3EE',
      },
    })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [joinUrl]);

  // Synchronize studio audio playback with authoritative room state
  useEffect(() => {
    const roundIdx = roomState.currentRound?.roundIndex ?? -1;
    const track = roundIdx >= 0 ? tracks[roundIdx] : undefined;

    if (roomState.phase === 'PLAYING' && roomState.isPlayingAudio && track) {
      if (lastRoundPlayedRef.current !== roundIdx) {
        lastRoundPlayedRef.current = roundIdx;
        void studioAudio.playTrack(track.audioUrl, track.startOffsetSec ?? 0);
      } else {
        void studioAudio.resume();
      }
    } else if (roomState.phase === 'BUZZED') {
      studioAudio.pause();
      if (prevPhaseRef.current === 'PLAYING') {
        studioAudio.playBuzzerFx();
      }
    } else if (!roomState.isPlayingAudio || roomState.phase === 'REVEAL' || roomState.phase === 'FINISHED' || roomState.phase === 'LOBBY') {
      if (roomState.phase === 'REVEAL' || roomState.phase === 'FINISHED' || roomState.phase === 'LOBBY') {
        studioAudio.stop();
        if (roomState.phase === 'LOBBY') {
          lastRoundPlayedRef.current = -1;
        }
        if (prevPhaseRef.current !== 'REVEAL' && roomState.phase === 'REVEAL') {
          const anyScored = roomState.submissions.some((s) => s.pointsAwarded > 0);
          if (anyScored) studioAudio.playSuccessFx();
        }
      } else {
        studioAudio.pause();
      }
    }

    prevPhaseRef.current = roomState.phase;
  }, [
    roomState.phase,
    roomState.isPlayingAudio,
    roomState.currentRound?.roundIndex,
    roomState.submissions,
    tracks,
  ]);

  useEffect(() => {
    return () => {
      studioAudio.stop();
    };
  }, []);

  // Round countdown timer
  useEffect(() => {
    const startedAt = roomState.currentRound?.startedAt;
    const duration = roomState.currentRound?.durationSec ?? roomState.roundDurationSec;

    if (roomState.phase !== 'PLAYING' || !startedAt) {
      if (roomState.phase === 'LOBBY') setRemainingSec(duration);
      return;
    }

    const updateTimer = () => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      setRemainingSec(Math.max(0, duration - elapsed));
    };
    updateTimer();
    const timer = window.setInterval(updateTimer, 250);
    return () => window.clearInterval(timer);
  }, [
    roomState.phase,
    roomState.currentRound?.startedAt,
    roomState.currentRound?.durationSec,
    roomState.roundDurationSec,
  ]);

  const handleCopyJoinLink = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const currentTrack =
    roomState.currentRound && tracks[roomState.currentRound.roundIndex]
      ? tracks[roomState.currentRound.roundIndex]
      : null;

  const submissionByPlayer = useMemo(() => {
    const map = new Map(roomState.submissions.map((s) => [s.playerId, s]));
    return map;
  }, [roomState.submissions]);

  const standings = useMemo(
    () => computeLeaderboardStandings(roomState.players),
    [roomState.players]
  );

  return (
    <div className="min-h-screen bg-[#0F1115] text-[#F5F3EE] flex flex-col">
      {/* Compact Studio HUD Header */}
      <header className="border-b border-white/10 bg-[#14171D]">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-6">
          <div className="flex items-center gap-4 min-w-0">
            <button
              type="button"
              onClick={() => {
                studioAudio.stop();
                onExitToSetup();
              }}
              className="inline-flex items-center gap-1.5 text-sm text-[#A3A8B3] hover:text-[#F5F3EE] transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              Oppsett
            </button>
            <span className="text-white/20" aria-hidden="true">
              /
            </span>
            <span className="font-display text-lg font-bold text-[#F5F3EE] whitespace-nowrap">
              Magnus Musikkquiz
            </span>
          </div>

          <div className="flex items-center gap-5 text-sm whitespace-nowrap shrink-0">
            {!localOnly ? (
              <span className="text-[#A3A8B3]">
                Romkode{' '}
                <strong className="font-mono text-base text-[#E59A2B] tabular-nums ml-1">
                  {roomState.roomCode}
                </strong>
              </span>
            ) : (
              <span className="text-[#E59A2B] font-medium">Lokal stue-modus</span>
            )}
            <span className="text-white/20" aria-hidden="true">
              ·
            </span>
            <span className="text-[#A3A8B3] tabular-nums">
              {roomState.players.length} deltaker{roomState.players.length === 1 ? '' : 'e'}
            </span>
            {!localOnly && (
              <>
                <span className="hidden sm:inline text-white/20" aria-hidden="true">
                  ·
                </span>
                <span className="hidden sm:inline text-xs text-[#7F8694]">
                  {connected ? 'Sanntid aktiv' : 'Kobler til...'}
                </span>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-8">
        {/* PHASE 1: LOBBY */}
        {roomState.phase === 'LOBBY' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <section className="lg:col-span-7 rounded-2xl border border-white/10 bg-[#171A21] p-7 sm:p-9 space-y-8">
              <div className="space-y-3">
                <p className="text-sm font-medium text-[#E59A2B]">
                  Klar for musikkquiz · {tracks.length} låter i spillelisten
                </p>
                <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#F5F3EE]">
                  {localOnly
                    ? 'Stue-quiz på denne skjermen'
                    : 'Koble til med mobilen som mentometer'}
                </h1>
                <p className="text-sm sm:text-base text-[#A3A8B3] max-w-xl leading-relaxed">
                  {localOnly
                    ? 'Legg til deltakerne i listen til høyre, spill musikken fra høyttalerne og gi poeng for artist og tittel.'
                    : 'Skann QR-koden eller gå til lenken på telefonen og skriv inn romkoden. Når alle er klare, starter du første låt.'}
                </p>
              </div>

              {!localOnly && (
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-7 p-6 rounded-xl bg-[#0F1115] border border-white/10">
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt={`QR-kode for rom ${roomState.roomCode}`}
                      className="w-36 h-36 rounded-lg shrink-0 bg-[#F5F3EE] p-1"
                    />
                  ) : (
                    <div className="w-36 h-36 rounded-lg bg-[#171A21] shrink-0" />
                  )}

                  <div className="space-y-4 min-w-0 flex-1">
                    <div>
                      <p className="text-xs text-[#7F8694]">Romkode (PIN)</p>
                      <p
                        data-testid="room-pin"
                        className="font-mono text-5xl font-bold tracking-wider text-[#E59A2B] tabular-nums mt-1"
                      >
                        {roomState.roomCode}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={handleCopyJoinLink}
                        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-white/15 bg-[#171A21] text-xs font-medium text-[#F5F3EE] hover:bg-[#1F242E] transition-colors"
                      >
                        <Copy className="w-3.5 h-3.5 text-[#E59A2B]" aria-hidden="true" />
                        {copiedLink ? 'Lenke kopiert' : 'Kopier deltakerlenke'}
                      </button>

                      <a
                        href={`/?join=${roomState.roomCode}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-medium text-[#E59A2B] hover:underline"
                      >
                        Åpne deltaker-fane
                      </a>
                    </div>

                    {isDevPreviewHost && (
                      <div className="pt-1 space-y-1.5">
                        <a
                          href={publicShareHostUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-block text-xs text-[#E59A2B] hover:underline font-medium"
                        >
                          Åpne vert i delt app (anbefalt for mobilspill) →
                        </a>
                        <p className="text-[11px] text-[#7F8694] leading-snug">
                          For at mobiler og iPhone skal koble seg til samme rom uten
                          sikkerhetskapsel-feil: trykk Share/Publish øverst i AI Studio og åpne
                          den delte appen på denne skjermen først.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Mode toggle & Start CTA */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-white/10">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-[#A3A8B3]">Svarmodus:</span>
                  <div className="inline-flex p-1 rounded-lg bg-[#0F1115] border border-white/10">
                    <button
                      type="button"
                      onClick={() => onUpdateMode('buzzer')}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                        roomState.mode === 'buzzer'
                          ? 'bg-[#E59A2B] text-[#111318]'
                          : 'text-[#A3A8B3] hover:text-[#F5F3EE]'
                      }`}
                    >
                      Buzzer (Førstemann)
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateMode('simultaneous')}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                        roomState.mode === 'simultaneous'
                          ? 'bg-[#E59A2B] text-[#111318]'
                          : 'text-[#A3A8B3] hover:text-[#F5F3EE]'
                      }`}
                    >
                      Alle svarer
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  data-start="true"
                  onClick={() => onStartRound(0)}
                  className="inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-xl bg-[#E59A2B] text-[#111318] font-semibold text-base hover:bg-[#EDA93D] transition-colors whitespace-nowrap"
                >
                  <Play className="w-5 h-5" aria-hidden="true" />
                  Start første låt
                </button>
              </div>
            </section>

            {/* Connected / Oral Participants Panel */}
            <aside className="lg:col-span-5 rounded-2xl border border-white/10 bg-[#171A21] p-6 space-y-5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-semibold text-[#F5F3EE] inline-flex items-center gap-2">
                  <Users className="w-5 h-5 text-[#E59A2B]" aria-hidden="true" />
                  Deltakere i quizen
                </h2>
                <span className="font-mono text-sm text-[#A3A8B3] tabular-nums">
                  {roomState.players.length}
                </span>
              </div>

              {/* Add local oral participants directly on Host */}
              <form onSubmit={handleAddLocalPlayer} className="flex gap-2">
                <label htmlFor="lobby-add-player" className="sr-only">
                  Legg til muntlig deltaker
                </label>
                <input
                  id="lobby-add-player"
                  type="text"
                  maxLength={24}
                  value={newPlayerName}
                  onChange={(e) => setNewPlayerName(e.target.value)}
                  placeholder="Legg til navn (f.eks. Magnus)..."
                  className="flex-1 min-h-[40px] px-3.5 py-2 rounded-lg bg-[#0F1115] border border-white/15 text-sm text-[#F5F3EE] placeholder:text-[#7F8694] focus:outline-none focus:border-[#E59A2B]"
                />
                <button
                  type="submit"
                  disabled={!newPlayerName.trim()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#E59A2B] text-[#111318] text-xs font-semibold hover:bg-[#EDA93D] disabled:opacity-45 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Legg til
                </button>
              </form>

              {roomState.players.length === 0 ? (
                <div className="py-8 px-6 text-center space-y-2 border border-dashed border-white/10 rounded-xl">
                  <p className="text-sm text-[#A3A8B3]">Ingen deltakere lagt til ennå.</p>
                  <p className="text-xs text-[#7F8694]">
                    Legg til navn over for muntlig stue-quiz, eller koble til med mobiltelefon.
                  </p>
                </div>
              ) : (
                <ul className="space-y-2.5" data-testid="lobby-player-list">
                  {roomState.players.map((player) => (
                    <li
                      key={player.id}
                      className="flex items-center justify-between px-4 py-3 rounded-xl bg-[#0F1115] border border-white/10"
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: player.color }}
                          aria-hidden="true"
                        />
                        <span className="font-medium text-sm text-[#F5F3EE]">
                          {player.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-xs text-[#A3A8B3]">
                          {player.connected ? 'Klar' : 'Frakoblet'}
                        </span>
                        <button
                          type="button"
                          onClick={() => onRemovePlayer(player.id)}
                          aria-label={`Fjern ${player.name}`}
                          className="p-1 text-[#7F8694] hover:text-red-400 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </aside>
          </div>
        )}

        {/* PHASE 2 & 3: PLAYING / BUZZED / REVEAL */}
        {(roomState.phase === 'PLAYING' ||
          roomState.phase === 'BUZZED' ||
          roomState.phase === 'REVEAL') &&
          roomState.currentRound && (
            <div className="space-y-6">
              {/* Prominent Live Standings & Leader Banner */}
              <section
                aria-label="Stillingen i quizen"
                data-testid="host-leader-banner"
                className={`rounded-2xl border px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                  standings.hasScores
                    ? 'bg-[#171A21] border-[#E59A2B]/50'
                    : 'bg-[#171A21] border-white/10'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      standings.hasScores
                        ? 'bg-[#E59A2B]/15 text-[#E59A2B]'
                        : 'bg-[#0F1115] text-[#7F8694]'
                    }`}
                  >
                    <Trophy className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs text-[#A3A8B3]">Stillingen nå</p>
                    <p className="font-display text-lg font-bold text-[#F5F3EE] truncate">
                      {standings.headline}
                    </p>
                  </div>
                </div>

                {standings.entries.length > 0 && (
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                    {standings.entries.slice(0, 4).map((entry) => (
                      <div
                        key={entry.id}
                        className="inline-flex items-center gap-2 whitespace-nowrap"
                      >
                        <span
                          className={`font-mono text-xs tabular-nums ${
                            entry.isLeader ? 'text-[#E59A2B] font-bold' : 'text-[#7F8694]'
                          }`}
                        >
                          {entry.rank}.
                        </span>
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: entry.color }}
                          aria-hidden="true"
                        />
                        <span
                          className={
                            entry.isLeader
                              ? 'font-semibold text-[#F5F3EE]'
                              : 'text-[#D1D5DB]'
                          }
                        >
                          {entry.name}
                        </span>
                        <span className="font-mono font-bold text-[#E59A2B] tabular-nums">
                          {entry.score}p
                        </span>
                        {standings.hasScores && entry.gapToLeader > 0 && (
                          <span className="font-mono text-xs text-[#7F8694] tabular-nums">
                            (-{entry.gapToLeader})
                          </span>
                        )}
                      </div>
                    ))}
                    {standings.entries.length > 4 && (
                      <span className="text-xs text-[#7F8694] tabular-nums">
                        +{standings.entries.length - 4} flere
                      </span>
                    )}
                  </div>
                )}
              </section>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                {/* Main Audio & Question Stage */}
                <section className="lg:col-span-8 rounded-2xl border border-white/10 bg-[#171A21] p-6 sm:p-8 space-y-7">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
                  <div className="space-y-1">
                    <p className="text-xs text-[#E59A2B] font-medium">
                      Runde {roomState.currentRound.roundIndex + 1} av{' '}
                      {roomState.currentRound.totalRounds} ·{' '}
                      {roomState.currentRound.categoryLabel}
                    </p>
                    <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F5F3EE]">
                      {roomState.phase === 'REVEAL' && roomState.reveal
                        ? `${roomState.reveal.artist} — ${roomState.reveal.title}`
                        : roomState.phase === 'BUZZED'
                        ? `${roomState.buzzedPlayerName} trykket først!`
                        : 'Hvilken gruppe/artist og hvilken låt?'}
                    </h1>
                  </div>

                  {roomState.phase !== 'REVEAL' && (
                    <div className="text-right shrink-0">
                      <span className="block text-xs text-[#7F8694]">Tid igjen</span>
                      <span className="font-mono text-3xl font-bold tabular-nums text-[#F5F3EE]">
                        {remainingSec}s
                      </span>
                    </div>
                  )}
                </div>

                {/* Center Stage: Vinyl + Visualizer during PLAYING/BUZZED */}
                {roomState.phase !== 'REVEAL' && (
                  <div className="py-2 flex flex-col items-center gap-6">
                    <AudioSpectrum
                      isPlaying={roomState.isPlayingAudio}
                      artworkUrl={roomState.reveal?.artworkUrl}
                      revealed={false}
                      label={currentTrack?.title}
                    />

                    {/* Audio playback bar */}
                    <div className="w-full max-w-md flex items-center justify-between gap-4 px-4 py-3 rounded-xl bg-[#0F1115] border border-white/10">
                      <button
                        type="button"
                        onClick={() => onToggleAudio(!roomState.isPlayingAudio)}
                        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#E59A2B] text-[#111318] text-xs font-semibold hover:bg-[#EDA93D] transition-colors whitespace-nowrap"
                      >
                        {roomState.isPlayingAudio ? (
                          <>
                            <Pause className="w-4 h-4" aria-hidden="true" />
                            Pause musikk
                          </>
                        ) : (
                          <>
                            <Play className="w-4 h-4" aria-hidden="true" />
                            Spill musikk
                          </>
                        )}
                      </button>

                      <div className="flex items-center gap-2 flex-1 max-w-[160px]">
                        <Volume2 className="w-4 h-4 text-[#A3A8B3] shrink-0" aria-hidden="true" />
                        <input
                          type="range"
                          aria-label="Volum"
                          min={0}
                          max={1}
                          step={0.05}
                          value={volume}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            setVolume(v);
                            studioAudio.setVolume(v);
                          }}
                          className="w-full accent-[#E59A2B]"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Buzz Lockout Banner */}
                {roomState.phase === 'BUZZED' && (
                  <div className="p-5 rounded-xl bg-[#E59A2B]/15 border border-[#E59A2B] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <p className="font-display text-lg font-bold text-[#F5F3EE]">
                        {roomState.buzzedPlayerName} har ordet
                      </p>
                      <p className="text-sm text-[#E5E0D5]">
                        Venter på svar fra mobilen (stemme eller tekst)...
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onStartRound(roomState.currentRound?.roundIndex)}
                      className="px-4 py-2 rounded-lg bg-[#0F1115] border border-white/15 text-xs font-medium text-[#F5F3EE] hover:bg-[#1F242E] whitespace-nowrap"
                    >
                      Åpne buzzer på nytt
                    </button>
                  </div>
                )}

                {/* Tospråklig Stue-Stemmemodus (Si navn + svar høyt) */}
                {roomState.phase === 'PLAYING' && voiceSupported && (
                  <div
                    className={`p-4 rounded-xl border space-y-3 transition-colors ${
                      voiceRecording
                        ? 'bg-red-500/10 border-red-500/60'
                        : 'bg-[#0F1115] border-white/10'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="text-sm space-y-0.5">
                        <p className="font-medium text-[#F5F3EE]">
                          {voiceRecording ? (
                            <span className="font-mono text-red-300 tabular-nums">
                              Tar opp nå · 0:{String(recordingSec).padStart(2, '0')} / 0:
                              {String(maxRecordingSec).padStart(2, '0')}
                            </span>
                          ) : (
                            'Muntlig stemmemodus (norsk + engelsk)'
                          )}
                        </p>
                        <p className="text-xs text-[#A3A8B3]">
                          {voiceRecording
                            ? 'Si navnet ditt først, deretter artist og tittel (f.eks. «Magnus: U2 med With or Without You»)'
                            : voiceProcessing
                            ? 'Tolker taleopptaket...'
                            : voiceTranscript
                            ? `Hørte: «${voiceTranscript}»`
                            : 'Pauser musikken mens du sier navnet ditt og svaret høyt'}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {(voiceTranscript || voiceError) && !voiceRecording && !voiceProcessing && (
                          <button
                            type="button"
                            onClick={() => {
                              resetVoice();
                              setPendingVoiceDraft(null);
                            }}
                            className="px-3 py-2 rounded-lg border border-white/10 text-xs text-[#A3A8B3] hover:text-[#F5F3EE]"
                          >
                            Nullstill
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={voiceProcessing}
                          onClick={() => void handleToggleHostRecording()}
                          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                            voiceRecording
                              ? 'bg-red-500 text-white hover:bg-red-600'
                              : 'bg-[#E59A2B] text-[#111318] hover:bg-[#EDA93D] disabled:opacity-60'
                          }`}
                        >
                          {voiceRecording ? (
                            <>
                              <MicOff className="w-4 h-4" aria-hidden="true" />
                              Stopp og tolk svar
                            </>
                          ) : voiceProcessing ? (
                            <>
                              <Mic className="w-4 h-4" aria-hidden="true" />
                              Tolker tale...
                            </>
                          ) : (
                            <>
                              <Mic className="w-4 h-4" aria-hidden="true" />
                              Snakk navn + svar
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {voiceRecording && (
                      <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full bg-red-400 transition-all duration-200"
                          style={{
                            width: `${Math.min(100, Math.max(8, (recordingSec / maxRecordingSec) * 100))}%`,
                          }}
                        />
                      </div>
                    )}

                    {voiceError && (
                      <p role="alert" className="text-xs text-red-400">
                        {voiceError}
                      </p>
                    )}

                    {/* Confirm or assign speaker if voice didn't match a player name */}
                    {pendingVoiceDraft && (
                      <div className="p-3.5 rounded-lg bg-[#171A21] border border-white/10 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="text-[#E59A2B] font-medium">
                            {pendingVoiceDraft.autoSubmitted
                              ? `Registrert på ${pendingVoiceDraft.playerName}: «${pendingVoiceDraft.artist} — ${pendingVoiceDraft.title}»`
                              : `Hvem svarte «${pendingVoiceDraft.artist || pendingVoiceDraft.transcript}${
                                  pendingVoiceDraft.title ? ` — ${pendingVoiceDraft.title}` : ''
                                }»?`}
                          </span>
                          <button
                            type="button"
                            onClick={() => setPendingVoiceDraft(null)}
                            className="text-[#7F8694] hover:text-[#F5F3EE]"
                          >
                            Lukk
                          </button>
                        </div>

                        {!pendingVoiceDraft.autoSubmitted && (
                          <div className="flex flex-wrap items-center gap-2">
                            {roomState.players.map((p) => (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => {
                                  onSubmitOralAnswer(
                                    p.name,
                                    pendingVoiceDraft.artist,
                                    pendingVoiceDraft.title,
                                    pendingVoiceDraft.transcript
                                  );
                                  setPendingVoiceDraft({
                                    ...pendingVoiceDraft,
                                    playerName: p.name,
                                    autoSubmitted: true,
                                  });
                                }}
                                className="px-3 py-1.5 rounded-lg bg-[#0F1115] border border-white/15 hover:border-[#E59A2B] text-xs font-medium text-[#F5F3EE]"
                              >
                                Gi til {p.name}
                              </button>
                            ))}

                            <input
                              type="text"
                              placeholder="Eller skriv navn..."
                              value={pendingVoiceDraft.playerName}
                              onChange={(e) =>
                                setPendingVoiceDraft({
                                  ...pendingVoiceDraft,
                                  playerName: e.target.value,
                                })
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-[#0F1115] border border-white/15 text-xs text-[#F5F3EE]"
                            />
                            <button
                              type="button"
                              disabled={!pendingVoiceDraft.playerName.trim()}
                              onClick={() => {
                                onSubmitOralAnswer(
                                  pendingVoiceDraft.playerName.trim(),
                                  pendingVoiceDraft.artist,
                                  pendingVoiceDraft.title,
                                  pendingVoiceDraft.transcript
                                );
                                setPendingVoiceDraft({
                                  ...pendingVoiceDraft,
                                  autoSubmitted: true,
                                });
                              }}
                              className="px-3 py-1.5 rounded-lg bg-[#E59A2B] text-[#111318] text-xs font-semibold disabled:opacity-45"
                            >
                              Registrer
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Show registered oral answers this round */}
                    {roomState.submissions.length > 0 && (
                      <div className="pt-2 border-t border-white/10 flex flex-wrap gap-2">
                        {roomState.submissions.map((sub) => (
                          <span
                            key={sub.playerId}
                            className="text-xs text-[#B6BAC4]"
                          >
                            <strong className="text-[#F5F3EE]">{sub.playerName}</strong>:{' '}
                            «{sub.guessArtist || '—'} – {sub.guessTitle || '—'}» (
                            <span className="text-[#E59A2B] font-mono tabular-nums">
                              +{sub.pointsAwarded}p
                            </span>
                            )
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Reveal Card & Trivia Bonus */}
                {roomState.phase === 'REVEAL' && roomState.reveal && (
                  <div className="rounded-xl bg-[#0F1115] border border-white/10 p-6 space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-5">
                      <div className="w-24 h-24 rounded-xl overflow-hidden border border-white/15 bg-[#171A21] shrink-0 flex items-center justify-center">
                        <img
                          src={roomState.reveal.artworkUrl || vinylFallbackImg}
                          alt={roomState.reveal.title}
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            if (e.currentTarget.src !== vinylFallbackImg) {
                              e.currentTarget.src = vinylFallbackImg;
                            }
                          }}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="space-y-1.5 flex-1 min-w-0">
                        <p className="text-xs text-[#E59A2B] font-medium">Fasit</p>
                        <p className="font-display text-2xl font-bold text-[#F5F3EE]">
                          {roomState.reveal.artist} — {roomState.reveal.title}
                        </p>
                        <p className="text-xs text-[#7F8694]">
                          {roomState.reveal.year ? `${roomState.reveal.year} · ` : ''}
                          {roomState.reveal.licenseNote || currentTrack?.licenseNote || ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onToggleAudio(!roomState.isPlayingAudio)}
                        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-white/15 bg-[#171A21] text-xs font-medium text-[#F5F3EE] hover:bg-[#1F242E] transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
                      >
                        {roomState.isPlayingAudio ? (
                          <>
                            <Pause className="w-3.5 h-3.5 text-[#E59A2B]" aria-hidden="true" />
                            Pause
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5 text-[#E59A2B]" aria-hidden="true" />
                            Lytt igjen
                          </>
                        )}
                      </button>
                    </div>

                    {roomState.reveal.triviaQuestion && (
                      <div className="pt-3 border-t border-white/10 space-y-1">
                        <p className="text-xs text-[#A3A8B3]">
                          Bonusspørsmål: {roomState.reveal.triviaQuestion}
                        </p>
                        <p className="text-sm font-semibold text-emerald-400">
                          Svar: {roomState.reveal.triviaAnswer}
                        </p>
                      </div>
                    )}

                    {/* Submissions breakdown with Host 1-click overrides */}
                    {roomState.submissions.length > 0 && (
                      <div className="pt-3 border-t border-white/10 space-y-2.5">
                        <p className="text-xs font-medium text-[#A3A8B3]">
                          Innkomne svar (klikk for å godkjenne eller trekke poeng)
                        </p>
                        <div className="space-y-2">
                          {roomState.submissions.map((sub) => (
                            <div
                              key={sub.playerId}
                              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-lg bg-[#171A21] border border-white/10"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-[#F5F3EE]">
                                  {sub.playerName}{' '}
                                  <span className="font-mono text-xs text-[#E59A2B] ml-1.5 tabular-nums">
                                    +{sub.pointsAwarded}p
                                  </span>
                                </p>
                                <p className="text-xs text-[#A3A8B3] truncate">
                                  Artist: «{sub.guessArtist || '—'}» · Tittel: «
                                  {sub.guessTitle || '—'}»
                                </p>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOverrideSubmission(
                                      sub.playerId,
                                      !sub.artistCorrect,
                                      sub.titleCorrect
                                    )
                                  }
                                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                                    sub.artistCorrect
                                      ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                                      : 'bg-[#0F1115] border-white/15 text-[#A3A8B3]'
                                  }`}
                                >
                                  {sub.artistCorrect ? (
                                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                  ) : (
                                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                                  )}
                                  Artist (1p)
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOverrideSubmission(
                                      sub.playerId,
                                      sub.artistCorrect,
                                      !sub.titleCorrect
                                    )
                                  }
                                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                                    sub.titleCorrect
                                      ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                                      : 'bg-[#0F1115] border-white/15 text-[#A3A8B3]'
                                  }`}
                                >
                                  {sub.titleCorrect ? (
                                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                  ) : (
                                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                                  )}
                                  Tittel (1p)
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Host Action Footer */}
                <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-white/10">
                  <span className="text-xs text-[#A3A8B3] tabular-nums">
                    {roomState.submittedPlayerIds.length} av {roomState.players.length} har svart
                  </span>

                  <div className="flex items-center gap-3">
                    {roomState.phase !== 'REVEAL' ? (
                      <button
                        type="button"
                        onClick={onRevealRound}
                        className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#E59A2B] text-[#111318] font-semibold text-sm hover:bg-[#EDA93D] transition-colors"
                      >
                        <Eye className="w-4 h-4" aria-hidden="true" />
                        Vis fasit og poeng
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={onNextRound}
                        className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#E59A2B] text-[#111318] font-semibold text-sm hover:bg-[#EDA93D] transition-colors"
                      >
                        <SkipForward className="w-4 h-4" aria-hidden="true" />
                        {roomState.currentRound.roundIndex + 1 >=
                        roomState.currentRound.totalRounds
                          ? 'Avslutt og vis vinner'
                          : 'Neste låt'}
                      </button>
                    )}
                  </div>
                </div>
              </section>

              {/* Live Scoreboard Sidebar */}
              <aside className="lg:col-span-4 rounded-2xl border border-white/10 bg-[#171A21] p-6 space-y-5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-[#F5F3EE]">
                      Poengtavle
                    </h2>
                    <p className="text-xs text-[#A3A8B3]">
                      {standings.hasScores
                        ? standings.headline
                        : 'Maks 2p per låt'}
                    </p>
                  </div>
                  <span className="font-mono text-xs text-[#7F8694] tabular-nums">
                    {standings.entries.length} delt.
                  </span>
                </div>

                {standings.entries.length === 0 ? (
                  <p className="text-sm text-[#A3A8B3]">
                    Deltakere som blir med med kode{' '}
                    <span className="font-mono text-[#E59A2B]">{roomState.roomCode}</span> vises
                    her.
                  </p>
                ) : (
                  <ul className="space-y-2.5" data-testid="host-scoreboard">
                    {standings.entries.map((entry) => {
                      const sub = submissionByPlayer.get(entry.id);
                      return (
                        <li
                          key={entry.id}
                          className={`p-3.5 rounded-xl border space-y-2.5 transition-colors ${
                            entry.isLeader
                              ? 'bg-[#E59A2B]/10 border-[#E59A2B]/60'
                              : 'bg-[#0F1115] border-white/10'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className={`font-mono text-xs tabular-nums w-5 shrink-0 ${
                                  entry.isLeader
                                    ? 'text-[#E59A2B] font-bold'
                                    : 'text-[#7F8694]'
                                }`}
                              >
                                {entry.rank}.
                              </span>
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: entry.color }}
                                aria-hidden="true"
                              />
                              <span className="font-medium text-sm text-[#F5F3EE] truncate">
                                {entry.name}
                              </span>
                              {entry.isLeader && (
                                <span className="text-[11px] font-semibold text-[#E59A2B] shrink-0">
                                  Leder
                                </span>
                              )}
                            </div>

                            <div className="flex items-baseline gap-1.5 shrink-0">
                              <span className="font-mono text-base font-bold text-[#E59A2B] tabular-nums">
                                {entry.score} p
                              </span>
                              {standings.hasScores && entry.gapToLeader > 0 && (
                                <span className="font-mono text-[11px] text-[#7F8694] tabular-nums">
                                  (-{entry.gapToLeader})
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Visual progress bar relative to current leader */}
                          <div className="h-1.5 w-full rounded-full bg-white/5 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${entry.barPercent}%`,
                                backgroundColor: entry.color,
                              }}
                            />
                          </div>

                          {/* Quick host manual points for shouted living-room answers */}
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="text-[#7F8694] tabular-nums">
                              {sub
                                ? sub.pointsAwarded > 0
                                  ? `Svarte · +${sub.pointsAwarded}p i runden`
                                  : 'Svarte · 0p'
                                : 'Ikke svart ennå'}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  onOverrideSubmission(
                                    entry.id,
                                    !(sub?.artistCorrect ?? false),
                                    sub?.titleCorrect ?? false
                                  )
                                }
                                className={`px-2 py-1 rounded border transition-colors ${
                                  sub?.artistCorrect
                                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                                    : 'border-white/10 text-[#A3A8B3] hover:text-[#F5F3EE]'
                                }`}
                              >
                                +Artist
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onOverrideSubmission(
                                    entry.id,
                                    sub?.artistCorrect ?? false,
                                    !(sub?.titleCorrect ?? false)
                                  )
                                }
                                className={`px-2 py-1 rounded border transition-colors ${
                                  sub?.titleCorrect
                                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                                    : 'border-white/10 text-[#A3A8B3] hover:text-[#F5F3EE]'
                                }`}
                              >
                                +Tittel
                              </button>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {/* Quick add participant during active quiz */}
                <form onSubmit={handleAddLocalPlayer} className="flex gap-2 pt-2 border-t border-white/10">
                  <label htmlFor="live-add-player" className="sr-only">
                    Legg til deltaker
                  </label>
                  <input
                    id="live-add-player"
                    type="text"
                    maxLength={24}
                    value={newPlayerName}
                    onChange={(e) => setNewPlayerName(e.target.value)}
                    placeholder="Legg til deltaker..."
                    className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg bg-[#0F1115] border border-white/15 text-xs text-[#F5F3EE] placeholder:text-[#7F8694] focus:outline-none focus:border-[#E59A2B]"
                  />
                  <button
                    type="submit"
                    disabled={!newPlayerName.trim()}
                    className="px-3 py-1.5 rounded-lg bg-[#1F242E] border border-white/15 text-xs font-medium text-[#F5F3EE] hover:border-[#E59A2B] disabled:opacity-45"
                  >
                    Legg til
                  </button>
                </form>
              </aside>
            </div>
          </div>
        )}

        {/* PHASE 4: FINISHED PODIUM */}
        {roomState.phase === 'FINISHED' && (
          <section className="max-w-3xl mx-auto rounded-2xl border border-white/10 bg-[#171A21] p-8 sm:p-10 text-center space-y-8">
            <div className="space-y-2">
              <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-[#E59A2B]/15 text-[#E59A2B] mx-auto">
                <Trophy className="w-7 h-7" aria-hidden="true" />
              </div>
              <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#F5F3EE]">
                Resultater for Magnus Musikkquiz
              </h1>
              <p className="text-sm text-[#A3A8B3]">
                {standings.leaders.length === 1
                  ? `${standings.leaders[0].name} vant med ${standings.topScore} poeng!`
                  : standings.leaders.length > 1
                  ? `Delt seier mellom ${standings.leaders.map((l) => l.name).join(' og ')} (${standings.topScore} poeng)!`
                  : 'Quizen er fullført.'}
              </p>
            </div>

            {standings.entries.length > 0 && (
              <div className="space-y-2.5 text-left">
                {standings.entries.map((p) => (
                  <div
                    key={p.id}
                    className={`flex items-center justify-between px-5 py-4 rounded-xl border ${
                      p.isLeader
                        ? 'bg-[#E59A2B]/15 border-[#E59A2B]'
                        : 'bg-[#0F1115] border-white/10'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-lg font-bold text-[#E59A2B] tabular-nums w-8">
                        #{p.rank}
                      </span>
                      <span
                        className="w-3 h-3 rounded-full"
                        style={{ backgroundColor: p.color }}
                        aria-hidden="true"
                      />
                      <span className="font-semibold text-base text-[#F5F3EE]">{p.name}</span>
                    </div>
                    <span className="font-mono text-xl font-bold text-[#F5F3EE] tabular-nums">
                      {p.score} poeng
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
              <button
                type="button"
                data-start="true"
                onClick={onRestartQuiz}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#E59A2B] text-[#111318] font-semibold text-sm hover:bg-[#EDA93D] transition-colors"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                Spill samme quiz på nytt
              </button>
              <button
                type="button"
                onClick={onExitToSetup}
                className="px-6 py-3 rounded-xl border border-white/15 bg-[#0F1115] text-sm font-medium text-[#F5F3EE] hover:bg-[#1F242E] transition-colors"
              >
                Velg nye kategorier
              </button>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
