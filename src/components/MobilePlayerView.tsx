import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Hand,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Trophy,
  XCircle,
} from 'lucide-react';
import type { RoomStateSnapshot } from '../shared/types';
import { useVoiceRecorder } from '../hooks/useVoiceRecorder';
import type { SocketVoicePayload, SocketVoiceResult } from '../hooks/useQuizSocket';
import { studioAudio } from '../utils/audioPlayer';
import { computeLeaderboardStandings } from '../utils/quizScoring';

const AVATAR_COLORS = [
  '#E59A2B',
  '#38BDF8',
  '#34D399',
  '#FB7185',
  '#A78BFA',
  '#FBBF24',
];

interface MobilePlayerViewProps {
  initialRoomCode?: string;
  connected: boolean;
  roomState: RoomStateSnapshot | null;
  joinedPlayer: { playerId: string; playerName: string; color: string } | null;
  error: string | null;
  onClearError: () => void;
  onJoin: (roomCode: string, playerName: string, color: string) => void;
  onBuzz: (roomCode: string, playerId: string) => void;
  onSubmitAnswer: (
    roomCode: string,
    playerId: string,
    guessArtist: string,
    guessTitle: string,
    usedVoice: boolean
  ) => void;
  onTranscribeVoice?: (payload: SocketVoicePayload) => Promise<SocketVoiceResult>;
  onBackToHost: () => void;
}

export function MobilePlayerView({
  initialRoomCode = '',
  connected,
  roomState,
  joinedPlayer,
  error,
  onClearError,
  onJoin,
  onBuzz,
  onSubmitAnswer,
  onTranscribeVoice,
  onBackToHost,
}: MobilePlayerViewProps) {
  const [roomCodeInput, setRoomCodeInput] = useState(initialRoomCode);
  const [playerNameInput, setPlayerNameInput] = useState('');
  const [selectedColor, setSelectedColor] = useState(AVATAR_COLORS[0]);
  const [guessArtist, setGuessArtist] = useState('');
  const [guessTitle, setGuessTitle] = useState('');
  const [usedVoice, setUsedVoice] = useState(false);
  const [showExpandedStandings, setShowExpandedStandings] = useState(false);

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
    resetVoice,
  } = useVoiceRecorder({
    knownPlayers: roomState?.players.map((p) => p.name) ?? [],
    expectPlayerName: false,
    transcribeFn: onTranscribeVoice,
    onResult: (parsed) => {
      if (parsed.artist) setGuessArtist(parsed.artist);
      if (parsed.title) setGuessTitle(parsed.title);
      setUsedVoice(true);
    },
  });

  // Reset answer inputs whenever a new round starts
  useEffect(() => {
    if (roomState?.phase === 'PLAYING') {
      setGuessArtist('');
      setGuessTitle('');
      setUsedVoice(false);
      resetVoice();
    }
  }, [roomState?.currentRound?.roundIndex, roomState?.phase, resetVoice]);

  const standings = useMemo(
    () => computeLeaderboardStandings(roomState?.players ?? []),
    [roomState?.players]
  );

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onClearError();
    onJoin(roomCodeInput.trim().toUpperCase(), playerNameInput.trim(), selectedColor);
  };

  const handleAnswerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomState || !joinedPlayer) return;
    onSubmitAnswer(
      roomState.roomCode,
      joinedPlayer.playerId,
      guessArtist.trim(),
      guessTitle.trim(),
      usedVoice
    );
  };

  const meEntry =
    joinedPlayer
      ? standings.entries.find((p) => p.id === joinedPlayer.playerId) ?? null
      : null;

  const mySubmission =
    roomState && joinedPlayer
      ? roomState.submissions.find((s) => s.playerId === joinedPlayer.playerId)
      : null;

  // Screen 1: Join Form
  if (!joinedPlayer || !roomState) {
    return (
      <div className="min-h-screen bg-[#0F1115] text-[#F5F3EE] flex flex-col">
        <header className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <button
            type="button"
            onClick={onBackToHost}
            className="inline-flex items-center gap-1.5 min-h-[44px] text-sm text-[#A3A8B3] hover:text-[#F5F3EE]"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Tilbake
          </button>
          <span className="font-display font-bold text-base text-[#F5F3EE]">
            Magnus Musikkquiz
          </span>
        </header>

        <main className="flex-1 flex items-center justify-center p-5">
          <form
            onSubmit={handleJoinSubmit}
            className="w-full max-w-md rounded-2xl border border-white/10 bg-[#171A21] p-6 sm:p-8 space-y-6"
          >
            <div className="space-y-1.5">
              <h1 className="font-display text-2xl font-bold text-[#F5F3EE]">
                Bli med i quizen
              </h1>
              <p className="text-sm text-[#A3A8B3]">
                Mobilen din blir mentometer-knapp og stemmemikrofon.
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <label
                  htmlFor="join-room-code"
                  className="block text-sm font-medium text-[#F5F3EE] mb-1.5"
                >
                  Romkode (PIN)
                </label>
                <input
                  id="join-room-code"
                  type="text"
                  inputMode="numeric"
                  required
                  maxLength={6}
                  value={roomCodeInput}
                  onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                  placeholder="F.eks. 4829"
                  className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#0F1115] border border-white/15 font-mono text-xl tracking-widest text-[#E59A2B] placeholder:text-[#7F8694] focus:outline-none focus:border-[#E59A2B]"
                />
              </div>

              <div>
                <label
                  htmlFor="join-player-name"
                  className="block text-sm font-medium text-[#F5F3EE] mb-1.5"
                >
                  Ditt navn eller lagnavn
                </label>
                <input
                  id="join-player-name"
                  type="text"
                  required
                  maxLength={24}
                  value={playerNameInput}
                  onChange={(e) => setPlayerNameInput(e.target.value)}
                  placeholder="F.eks. Sofie eller Lag Nord"
                  className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#0F1115] border border-white/15 text-base text-[#F5F3EE] placeholder:text-[#7F8694] focus:outline-none focus:border-[#E59A2B]"
                />
              </div>

              <div>
                <span className="block text-sm font-medium text-[#F5F3EE] mb-2">
                  Velg lagfarge
                </span>
                <div className="flex items-center gap-3">
                  {AVATAR_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setSelectedColor(c)}
                      aria-label={`Velg farge ${c}`}
                      aria-pressed={selectedColor === c}
                      className={`w-11 h-11 rounded-full transition-transform ${
                        selectedColor === c ? 'ring-2 ring-white scale-110' : 'opacity-70'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
            </div>

            {error && (
              <p role="alert" className="text-sm text-red-400">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={!connected}
              className="w-full min-h-[48px] rounded-xl bg-[#E59A2B] text-[#111318] font-semibold text-base hover:bg-[#EDA93D] disabled:opacity-50 transition-colors"
            >
              {connected ? 'Bli med i Magnus Musikkquiz' : 'Kobler til server...'}
            </button>
          </form>
        </main>
      </div>
    );
  }

  // Screen 2: Connected Participant Controller (Mobile-First Ergonomics)
  const isMyBuzzTurn =
    roomState.mode === 'buzzer' &&
    roomState.phase === 'BUZZED' &&
    roomState.buzzedPlayerId === joinedPlayer.playerId;

  const canAnswerNow =
    (isMyBuzzTurn ||
      (roomState.mode === 'simultaneous' && roomState.phase === 'PLAYING')) &&
    !mySubmission;

  const renderStandingsList = (title = 'Stillingen nå') => (
    <section
      aria-label={title}
      data-testid="mobile-standings-list"
      className="w-full rounded-2xl bg-[#171A21] border border-white/10 p-4 space-y-3 text-left"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Trophy className="w-4 h-4 text-[#E59A2B] shrink-0" aria-hidden="true" />
          <h2 className="font-display text-sm font-bold text-[#F5F3EE] truncate">
            {standings.hasScores ? standings.headline : title}
          </h2>
        </div>
        <span className="font-mono text-xs text-[#7F8694] tabular-nums shrink-0">
          {standings.entries.length} delt.
        </span>
      </div>

      <ul className="space-y-2">
        {standings.entries.map((entry) => {
          const isMe = entry.id === joinedPlayer.playerId;
          return (
            <li
              key={entry.id}
              className={`px-3 py-2.5 rounded-xl border space-y-1.5 ${
                entry.isLeader
                  ? 'bg-[#E59A2B]/10 border-[#E59A2B]/55'
                  : isMe
                  ? 'bg-[#1F242E] border-white/25'
                  : 'bg-[#0F1115] border-white/10'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`font-mono tabular-nums w-5 shrink-0 ${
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
                  <span className="font-medium text-sm text-[#F5F3EE] truncate">
                    {entry.name}
                    {isMe && (
                      <span className="text-xs text-[#A3A8B3] ml-1">(Deg)</span>
                    )}
                  </span>
                  {entry.isLeader && (
                    <span className="text-[11px] font-semibold text-[#E59A2B] shrink-0">
                      Leder
                    </span>
                  )}
                </div>

                <div className="flex items-baseline gap-1.5 shrink-0">
                  <span className="font-mono text-sm font-bold text-[#E59A2B] tabular-nums">
                    {entry.score} p
                  </span>
                  {standings.hasScores && entry.gapToLeader > 0 && (
                    <span className="font-mono text-[11px] text-[#7F8694] tabular-nums">
                      (-{entry.gapToLeader})
                    </span>
                  )}
                </div>
              </div>

              {standings.hasScores && (
                <div className="h-1 w-full rounded-full bg-white/5 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${entry.barPercent}%`,
                      backgroundColor: entry.color,
                    }}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );

  return (
    <div className="min-h-screen bg-[#0F1115] text-[#F5F3EE] flex flex-col">
      {/* Compact Mobile Top Bar (<= 56px) */}
      <header className="px-4 h-14 border-b border-white/10 bg-[#14171D] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="w-3 h-3 rounded-full shrink-0"
            style={{ backgroundColor: joinedPlayer.color }}
            aria-hidden="true"
          />
          <span className="font-semibold text-sm text-[#F5F3EE] truncate">
            {joinedPlayer.playerName}
          </span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 text-xs text-[#A3A8B3]">
          {meEntry && standings.hasScores && (
            <>
              <span className="font-mono font-semibold text-[#F5F3EE] tabular-nums">
                #{meEntry.rank}
              </span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <span className="font-mono font-bold text-[#E59A2B] tabular-nums">
            {meEntry?.score ?? 0} p
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">Rom {roomState.roomCode}</span>
        </div>
      </header>

      <main className="flex-1 flex flex-col justify-between max-w-lg w-full mx-auto p-5 gap-5">
        {/* Compact Live Leader Bar during active round (keeps Buzzer / Voice form dominant) */}
        {(roomState.phase === 'PLAYING' || roomState.phase === 'BUZZED') &&
          !mySubmission &&
          standings.entries.length > 0 && (
            <div className="space-y-2">
              <button
                type="button"
                aria-expanded={showExpandedStandings}
                data-testid="mobile-leader-bar"
                onClick={() => setShowExpandedStandings((prev) => !prev)}
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-2 text-left transition-colors ${
                  standings.hasScores
                    ? 'bg-[#171A21] border-[#E59A2B]/45'
                    : 'bg-[#171A21] border-white/10'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Trophy
                    className={`w-4 h-4 shrink-0 ${
                      standings.hasScores ? 'text-[#E59A2B]' : 'text-[#7F8694]'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="text-xs font-medium text-[#F5F3EE] truncate">
                    {standings.hasScores
                      ? standings.headline
                      : `${standings.entries.length} deltakere klare`}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 text-xs text-[#E59A2B] font-medium shrink-0">
                  {meEntry && standings.hasScores
                    ? meEntry.isLeader
                      ? 'Du leder'
                      : `Du: #${meEntry.rank} (-${meEntry.gapToLeader}p)`
                    : 'Stillingen'}
                  {showExpandedStandings ? (
                    <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </span>
              </button>

              {showExpandedStandings && renderStandingsList('Stillingen mellom deltakerne')}
            </div>
          )}

        {/* LOBBY WAITING */}
        {roomState.phase === 'LOBBY' && (
          <div className="flex-1 flex flex-col justify-center space-y-6">
            <div className="flex flex-col items-center text-center space-y-3">
              <div className="w-16 h-16 rounded-2xl bg-[#171A21] border border-white/10 flex items-center justify-center">
                <Hand className="w-8 h-8 text-[#E59A2B]" aria-hidden="true" />
              </div>
              <h1 className="font-display text-2xl font-bold text-[#F5F3EE]">
                Du er med i Magnus Musikkquiz!
              </h1>
              <p className="text-sm text-[#A3A8B3] max-w-xs">
                Venter på at quizmaster starter første låt. Gjør tommelen eller stemmen klar.
              </p>
            </div>

            {standings.entries.length > 0 && renderStandingsList('Deltakere i rommet')}
          </div>
        )}

        {/* PLAYING IN BUZZER MODE: Giant Thumb-Zone Mentometer Button */}
        {roomState.phase === 'PLAYING' && roomState.mode === 'buzzer' && (
          <div className="flex-1 flex flex-col justify-between py-2 gap-6">
            <div className="text-center space-y-1.5">
              <p className="text-xs font-medium text-[#E59A2B]">
                Runde {(roomState.currentRound?.roundIndex ?? 0) + 1} av{' '}
                {roomState.currentRound?.totalRounds ?? 1} ·{' '}
                {roomState.currentRound?.categoryLabel}
              </p>
              <h1 className="font-display text-2xl font-bold text-[#F5F3EE]">
                Lytt til musikken!
              </h1>
              <p className="text-sm text-[#A3A8B3]">
                Trykk så fort du vet artist eller låttittel.
              </p>
            </div>

            <button
              type="button"
              data-testid="mentometer-buzzer"
              onClick={() => {
                studioAudio.playBuzzerFx();
                onBuzz(roomState.roomCode, joinedPlayer.playerId);
              }}
              className="w-full min-h-[200px] rounded-3xl bg-[#E59A2B] hover:bg-[#EDA93D] active:scale-[0.98] text-[#111318] flex flex-col items-center justify-center gap-3 shadow-2xl transition-transform"
            >
              <Hand className="w-12 h-12" aria-hidden="true" />
              <span className="font-display text-2xl font-bold tracking-tight">
                TRYKK FOR Å SVARE!
              </span>
              <span className="text-xs font-medium opacity-80">
                1p Artist · 1p Låttittel
              </span>
            </button>
          </div>
        )}

        {/* SOMEONE ELSE BUZZED */}
        {roomState.phase === 'BUZZED' && !isMyBuzzTurn && (
          <div className="flex-1 flex flex-col items-center justify-center text-center space-y-3">
            <div className="px-5 py-6 rounded-2xl bg-[#171A21] border border-white/10 w-full space-y-2">
              <p className="text-xs text-[#E59A2B] font-medium">Buzzer låst</p>
              <h1 className="font-display text-2xl font-bold text-[#F5F3EE]">
                {roomState.buzzedPlayerName} trykket først
              </h1>
              <p className="text-sm text-[#A3A8B3]">
                Venter på svaret deres...
              </p>
            </div>
          </div>
        )}

        {/* ANSWERING FORM (Your Buzz Turn OR Simultaneous Mode) */}
        {canAnswerNow && (
          <form onSubmit={handleAnswerSubmit} className="flex-1 flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div className="space-y-1">
                <p className="text-xs font-medium text-[#E59A2B]">
                  {isMyBuzzTurn ? 'Du var først! Svar nå' : 'Send inn ditt svar'}
                </p>
                <h1 className="font-display text-2xl font-bold text-[#F5F3EE]">
                  Hvem synger og hva heter låten?
                </h1>
              </div>

              {/* Stemmemodus Voice Input (WebSocket -> Gemini) */}
              {voiceSupported && (
                <div
                  className={`p-4 rounded-2xl border space-y-3 transition-colors ${
                    voiceRecording
                      ? 'bg-red-500/10 border-red-500/70'
                      : 'bg-[#171A21] border-white/10'
                  }`}
                >
                  <button
                    type="button"
                    disabled={voiceProcessing}
                    onClick={() =>
                      voiceRecording ? stopRecording() : void startRecording()
                    }
                    className={`w-full min-h-[56px] rounded-xl font-semibold text-sm inline-flex items-center justify-center gap-2.5 transition-colors ${
                      voiceRecording
                        ? 'bg-red-500 text-white hover:bg-red-600'
                        : 'bg-[#1F242E] border border-[#E59A2B]/60 text-[#F5F3EE] hover:bg-[#272D3A] disabled:opacity-60'
                    }`}
                  >
                    {voiceRecording ? (
                      <>
                        <MicOff className="w-5 h-5 shrink-0" aria-hidden="true" />
                        <span className="font-mono tabular-nums">
                          Trykk når ferdig (0:{String(recordingSec).padStart(2, '0')} / 0:
                          {String(maxRecordingSec).padStart(2, '0')})
                        </span>
                      </>
                    ) : voiceProcessing ? (
                      <>
                        <Mic className="w-5 h-5 text-[#E59A2B] shrink-0" aria-hidden="true" />
                        Tolker norsk og engelsk tale...
                      </>
                    ) : (
                      <>
                        <Mic className="w-5 h-5 text-[#E59A2B] shrink-0" aria-hidden="true" />
                        {voiceTranscript ? 'Snakk svaret på nytt' : 'Snakk svaret (Stemmemodus)'}
                      </>
                    )}
                  </button>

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

                  <div className="flex items-center justify-between gap-2 text-xs text-[#A3A8B3]">
                    <p className="flex-1 text-center">
                      {voiceRecording
                        ? 'Snakk tydelig nær mikrofonen nå...'
                        : voiceTranscript
                        ? `Hørte: «${voiceTranscript}» — sjekk feltene og send inn`
                        : 'Trykk én gang for å starte. Si f.eks. «U2 med With or Without You»'}
                    </p>
                    {voiceTranscript && !voiceRecording && !voiceProcessing && (
                      <button
                        type="button"
                        onClick={resetVoice}
                        aria-label="Nullstill taleopptak"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0F1115] border border-white/10 text-[#A3A8B3] hover:text-[#F5F3EE] shrink-0"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        Tøm
                      </button>
                    )}
                  </div>

                  {voiceError && (
                    <p role="alert" className="text-xs text-red-400 text-center">
                      {voiceError}
                    </p>
                  )}
                </div>
              )}

              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="guess-artist"
                    className="block text-sm font-medium text-[#F5F3EE] mb-1.5"
                  >
                    Gruppe eller artist (1 poeng)
                  </label>
                  <input
                    id="guess-artist"
                    type="text"
                    value={guessArtist}
                    onChange={(e) => setGuessArtist(e.target.value)}
                    placeholder="F.eks. a-ha"
                    className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#171A21] border border-white/15 text-base text-[#F5F3EE] placeholder:text-[#7F8694] focus:outline-none focus:border-[#E59A2B]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="guess-title"
                    className="block text-sm font-medium text-[#F5F3EE] mb-1.5"
                  >
                    Tittel på låten (1 poeng)
                  </label>
                  <input
                    id="guess-title"
                    type="text"
                    value={guessTitle}
                    onChange={(e) => setGuessTitle(e.target.value)}
                    placeholder="F.eks. Take On Me"
                    className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#171A21] border border-white/15 text-base text-[#F5F3EE] placeholder:text-[#7F8694] focus:outline-none focus:border-[#E59A2B]"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={!guessArtist.trim() && !guessTitle.trim()}
              className="w-full min-h-[52px] rounded-xl bg-[#E59A2B] text-[#111318] font-semibold text-base inline-flex items-center justify-center gap-2 hover:bg-[#EDA93D] disabled:opacity-45 transition-colors"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              Send inn svar
            </button>
          </form>
        )}

        {/* WAITING AFTER SUBMIT IN SIMULTANEOUS MODE */}
        {roomState.phase === 'PLAYING' && mySubmission && (
          <div className="flex-1 flex flex-col justify-center space-y-6">
            <div className="flex flex-col items-center text-center space-y-3">
              <CheckCircle2 className="w-12 h-12 text-emerald-400" aria-hidden="true" />
              <h1 className="font-display text-2xl font-bold text-[#F5F3EE]">
                Svar sendt inn!
              </h1>
              <p className="text-sm text-[#A3A8B3]">
                Venter på de andre deltakerne før fasit vises.
              </p>
            </div>

            {standings.entries.length > 0 && renderStandingsList('Stillingen nå')}
          </div>
        )}

        {/* REVEAL SCREEN */}
        {roomState.phase === 'REVEAL' && roomState.reveal && (
          <div className="flex-1 flex flex-col justify-center space-y-4">
            <div className="rounded-2xl bg-[#171A21] border border-white/10 p-5 space-y-2 text-center">
              <p className="text-xs text-[#E59A2B] font-medium">Riktig svar</p>
              <h1 className="font-display text-2xl font-bold text-[#F5F3EE]">
                {roomState.reveal.artist}
              </h1>
              <p className="text-base text-[#D1D5DB]">{roomState.reveal.title}</p>
            </div>

            {mySubmission ? (
              <div className="rounded-2xl bg-[#171A21] border border-white/10 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-[#F5F3EE]">Ditt resultat</span>
                  <span className="font-mono text-lg font-bold text-[#E59A2B] tabular-nums">
                    +{mySubmission.pointsAwarded} poeng
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-[#0F1115] flex items-center gap-2">
                    {mySubmission.artistCorrect ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-red-400 shrink-0" />
                    )}
                    <span>Artist ({mySubmission.artistCorrect ? '1p' : '0p'})</span>
                  </div>
                  <div className="p-3 rounded-xl bg-[#0F1115] flex items-center gap-2">
                    {mySubmission.titleCorrect ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-red-400 shrink-0" />
                    )}
                    <span>Tittel ({mySubmission.titleCorrect ? '1p' : '0p'})</span>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-sm text-center text-[#A3A8B3]">
                Du sendte ikke inn svar denne runden. Gjør deg klar for neste låt!
              </p>
            )}

            {standings.entries.length > 0 && renderStandingsList('Stillingen etter runden')}
          </div>
        )}

        {/* FINISHED SCREEN */}
        {roomState.phase === 'FINISHED' && (
          <div className="flex-1 flex flex-col justify-center space-y-6">
            <div className="flex flex-col items-center text-center space-y-3">
              <Trophy className="w-12 h-12 text-[#E59A2B]" aria-hidden="true" />
              <div className="space-y-1">
                <h1 className="font-display text-3xl font-bold text-[#F5F3EE]">
                  Quizen er ferdig!
                </h1>
                <p className="text-base text-[#A3A8B3]">
                  Du endte på{' '}
                  <strong className="text-[#E59A2B]">{meEntry?.rank ?? 1}. plass</strong>{' '}
                  med{' '}
                  <strong className="font-mono text-[#F5F3EE] tabular-nums">
                    {meEntry?.score ?? 0} poeng
                  </strong>
                  .
                </p>
              </div>
            </div>

            {standings.entries.length > 0 && renderStandingsList('Endelig resultatliste')}
          </div>
        )}
      </main>
    </div>
  );
}
