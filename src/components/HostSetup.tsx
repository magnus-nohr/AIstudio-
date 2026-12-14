import { useRef, useState } from 'react';
import {
  Disc3,
  FileAudio,
  Mic,
  Music2,
  Play,
  Plus,
  Radio,
  Search,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  QuizCategoryId,
  QuizCategoryInfo,
  QuizMode,
  QuizTrack,
} from '../shared/types';
import { extractId3FromBuffer, parseFilenameToTrack } from '../utils/audioMetadata';
import { studioAudio } from '../utils/audioPlayer';

interface HostSetupProps {
  categories: QuizCategoryInfo[];
  selectedCategories: QuizCategoryId[];
  onToggleCategory: (id: QuizCategoryId) => void;
  mode: QuizMode;
  onChangeMode: (mode: QuizMode) => void;
  roundCount: number;
  onChangeRoundCount: (count: number) => void;
  customTracks: QuizTrack[];
  onAddCustomTrack: (track: QuizTrack) => void;
  onUpdateCustomTrack: (id: string, patch: Partial<QuizTrack>) => void;
  onRemoveCustomTrack: (id: string) => void;
  onCreateRoom: () => void;
  onStartLocalQuiz?: () => void;
  onGoToJoin: () => void;
  isCreating: boolean;
  setupError: string | null;
}

export function HostSetup({
  categories,
  selectedCategories,
  onToggleCategory,
  mode,
  onChangeMode,
  roundCount,
  onChangeRoundCount,
  customTracks,
  onAddCustomTrack,
  onUpdateCustomTrack,
  onRemoveCustomTrack,
  onCreateRoom,
  onStartLocalQuiz,
  onGoToJoin,
  isCreating,
  setupError,
}: HostSetupProps) {
  const [sourceTab, setSourceTab] = useState<'categories' | 'local' | 'search'>('categories');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<QuizTrack[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [previewTrackId, setPreviewTrackId] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleLocalFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;

    for (const file of Array.from(fileList)) {
      if (!file.type.startsWith('audio/') && !/\.(mp3|m4a|wav|ogg|flac|aac)$/i.test(file.name)) {
        continue;
      }

      const fallback = parseFilenameToTrack(file.name);
      let artist = fallback.artist;
      let title = fallback.title;

      try {
        // Read head (for ID3v2) and tail (for ID3v1) efficiently
        const headSlice = await file.slice(0, 65536).arrayBuffer();
        const id3Head = extractId3FromBuffer(headSlice);
        if (id3Head.artist) artist = id3Head.artist;
        if (id3Head.title) title = id3Head.title;

        if ((!id3Head.artist || !id3Head.title) && file.size > 128) {
          const tailSlice = await file.slice(file.size - 128).arrayBuffer();
          const id3Tail = extractId3FromBuffer(tailSlice);
          if (!id3Head.artist && id3Tail.artist) artist = id3Tail.artist;
          if (!id3Head.title && id3Tail.title) title = id3Tail.title;
        }
      } catch {
        // Use filename fallback
      }

      const objectUrl = URL.createObjectURL(file);
      const track: QuizTrack = {
        id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        artist,
        title,
        category: 'local_mp3',
        categoryLabel: 'Lokal MP3-fil',
        source: 'local',
        audioUrl: objectUrl,
        startOffsetSec: 0,
        durationSec: 30,
        licenseNote: `Lokal fil · ${file.name}`,
      };
      onAddCustomTrack(track);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setIsSearching(true);
    try {
      const res = await fetch(
        `/api/tracks/search?q=${encodeURIComponent(searchQuery.trim())}`,
        { credentials: 'same-origin' }
      );
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.includes('application/json')) {
        const data = (await res.json()) as { tracks: QuizTrack[] };
        setSearchResults(data.tracks || []);
      }
    } finally {
      setIsSearching(false);
    }
  };

  const togglePreview = async (track: QuizTrack) => {
    if (previewTrackId === track.id) {
      studioAudio.stop();
      setPreviewTrackId(null);
      return;
    }
    setPreviewTrackId(track.id);
    await studioAudio.playTrack(track.audioUrl, track.startOffsetSec ?? 0);
  };

  const totalSelectedHint =
    selectedCategories.length === 0 && customTracks.length === 0
      ? 'Velg minst én kategori eller legg til lokale MP3-filer'
      : customTracks.length > 0 && selectedCategories.length === 0
      ? `${customTracks.length} egne låter klare`
      : `${roundCount} låter fra ${selectedCategories.length} kategori${
          selectedCategories.length === 1 ? '' : 'er'
        }${customTracks.length > 0 ? ` + ${customTracks.length} egne` : ''}`;

  return (
    <div className="min-h-screen bg-[#0F1115] text-[#F5F3EE]">
      {/* 3-Zone Top Bar Contract */}
      <header className="max-w-7xl mx-auto flex items-center justify-between gap-8 px-6 py-5 border-b border-white/10">
        <a
          href="/"
          className="font-display text-xl font-bold tracking-tight text-[#F5F3EE] whitespace-nowrap shrink-0"
        >
          Magnus Musikkquiz
        </a>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#A3A8B3]">
          <a
            href="#kategorier"
            onClick={() => setSourceTab('categories')}
            className="hover:text-[#F5F3EE] transition-colors whitespace-nowrap shrink-0"
          >
            Kategorier
          </a>
          <a
            href="#lokale-mp3"
            onClick={() => setSourceTab('local')}
            className="hover:text-[#F5F3EE] transition-colors whitespace-nowrap shrink-0"
          >
            Lokale MP3-låter
          </a>
          <a
            href="#spillmodus"
            className="hover:text-[#F5F3EE] transition-colors whitespace-nowrap shrink-0"
          >
            Poeng og regler
          </a>
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={onGoToJoin}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border border-white/15 bg-[#171A21] text-[#F5F3EE] hover:bg-[#1F242E] transition-colors whitespace-nowrap shrink-0"
          >
            <Smartphone className="w-4 h-4 text-[#E59A2B]" aria-hidden="true" />
            Bli med på mobil
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-8 sm:py-10 space-y-12">
        {/* Hero Stage Split */}
        <section className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#171A21] grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-6 p-7 sm:p-10 flex flex-col justify-between gap-8 z-10">
            <div className="space-y-4">
              <p className="text-xs font-medium tracking-wide text-[#E59A2B]">
                Interaktiv musikkquiz · Lovlig strømming & lokale MP3-filer
              </p>
              <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#F5F3EE] leading-[1.08]">
                Spill av musikken, trykk på mobilen og snakk svaret.
              </h1>
              <p className="text-base text-[#B6BAC4] max-w-xl leading-relaxed">
                Deltakerne kobler seg til med mobilen som mentometer-knapp eller bruker stemmemodus.
                1 poeng for riktig artist eller gruppe, og 1 poeng for riktig låttittel.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                data-start="true"
                onClick={onCreateRoom}
                disabled={isCreating || (selectedCategories.length === 0 && customTracks.length === 0)}
                className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl bg-[#E59A2B] text-[#111318] font-semibold text-base hover:bg-[#EDA93D] disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
              >
                <Disc3 className="w-5 h-5" aria-hidden="true" />
                {isCreating ? 'Laster låter...' : 'Opprett quiz-rom'}
              </button>

              <button
                type="button"
                onClick={onGoToJoin}
                className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl border border-white/15 bg-[#0F1115]/60 text-[#F5F3EE] text-sm font-medium hover:bg-[#1F242E] transition-colors whitespace-nowrap shrink-0"
              >
                Jeg har romkode
              </button>
            </div>

            {setupError && (
              <div role="alert" className="space-y-3">
                <p className="text-sm text-red-400 leading-relaxed">{setupError}</p>
                {onStartLocalQuiz && customTracks.length > 0 && (
                  <button
                    type="button"
                    onClick={onStartLocalQuiz}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F1115] border border-[#E59A2B] text-[#E59A2B] text-xs font-semibold hover:bg-[#1F242E] transition-colors"
                  >
                    Start lokal stue-quiz med {customTracks.length} egne låter (uten mobil)
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="lg:col-span-6 relative min-h-[260px] lg:min-h-[380px]">
            <img
              src="/src/assets/images/magnus_vinyl_stage_1797240964824.jpg"
              alt="Magnus Musikkquiz lytterom med platespiller og rørforsterker"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover lg:absolute lg:inset-0"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#171A21] via-[#171A21]/30 to-transparent" />
          </div>
        </section>

        {/* Source & Playlist Configurator */}
        <section id="kategorier" className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-8 space-y-6">
            {/* Segmented Tab Switch */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div
                role="tablist"
                aria-label="Musikkilde"
                className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#171A21] border border-white/10"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={sourceTab === 'categories'}
                  onClick={() => setSourceTab('categories')}
                  className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    sourceTab === 'categories'
                      ? 'bg-[#E59A2B] text-[#111318]'
                      : 'text-[#B6BAC4] hover:text-[#F5F3EE]'
                  }`}
                >
                  Kategorier ({selectedCategories.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={sourceTab === 'local'}
                  onClick={() => setSourceTab('local')}
                  className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    sourceTab === 'local'
                      ? 'bg-[#E59A2B] text-[#111318]'
                      : 'text-[#B6BAC4] hover:text-[#F5F3EE]'
                  }`}
                >
                  Lokale MP3-låter ({customTracks.filter((t) => t.source === 'local').length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={sourceTab === 'search'}
                  onClick={() => setSourceTab('search')}
                  className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    sourceTab === 'search'
                      ? 'bg-[#E59A2B] text-[#111318]'
                      : 'text-[#B6BAC4] hover:text-[#F5F3EE]'
                  }`}
                >
                  Søk etter låt
                </button>
              </div>

              <span className="text-sm text-[#A3A8B3] tabular-nums">{totalSelectedHint}</span>
            </div>

            {/* Tab 1: Curated Categories */}
            {sourceTab === 'categories' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {categories.map((cat) => {
                  const selected = selectedCategories.includes(cat.id);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => onToggleCategory(cat.id)}
                      aria-pressed={selected}
                      className={`text-left p-5 rounded-xl border transition-colors flex flex-col justify-between gap-3 ${
                        selected
                          ? 'bg-[#1F242E] border-[#E59A2B]'
                          : 'bg-[#171A21] border-white/10 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <h2 className="font-display text-lg font-semibold text-[#F5F3EE]">
                          {cat.label}
                        </h2>
                        <span
                          className={`text-xs font-medium shrink-0 ${
                            selected ? 'text-[#E59A2B]' : 'text-[#7F8694]'
                          }`}
                        >
                          {selected ? 'Valgt' : 'Velg'}
                        </span>
                      </div>
                      <p className="text-sm text-[#A3A8B3] leading-relaxed">{cat.description}</p>
                      <div className="text-xs text-[#7F8694] flex items-center gap-2 pt-1">
                        <span>{cat.sourceLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>Artist + tittel (2p)</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Tab 2: Local MP3 files from hard disk */}
            {sourceTab === 'local' && (
              <div id="lokale-mp3" className="space-y-4">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    void handleLocalFiles(e.dataTransfer.files);
                  }}
                  className={`rounded-xl border border-dashed p-8 text-center transition-colors ${
                    dragActive
                      ? 'border-[#E59A2B] bg-[#E59A2B]/10'
                      : 'border-white/20 bg-[#171A21]'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="audio/*,.mp3,.m4a,.wav,.ogg,.flac"
                    multiple
                    className="sr-only"
                    id="local-mp3-input"
                    onChange={(e) => {
                      void handleLocalFiles(e.target.files);
                      e.target.value = '';
                    }}
                  />
                  <div className="flex flex-col items-center gap-3">
                    <FileAudio className="w-10 h-10 text-[#E59A2B]" aria-hidden="true" />
                    <div className="space-y-1">
                      <h3 className="font-display text-lg font-semibold text-[#F5F3EE]">
                        Hent MP3- og lydfiler fra egen harddisk
                      </h3>
                      <p className="text-sm text-[#A3A8B3] max-w-md mx-auto">
                        Dra og slipp MP3-filer hit, eller velg filer fra datamaskinen. Vi leser ID3-tagger
                        og filnavn på formen «Artist - Tittel.mp3» automatisk.
                      </p>
                    </div>
                    <label
                      htmlFor="local-mp3-input"
                      className="mt-2 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#E59A2B] text-[#111318] font-semibold text-sm cursor-pointer hover:bg-[#EDA93D] transition-colors"
                    >
                      <Upload className="w-4 h-4" aria-hidden="true" />
                      Velg lydfiler fra disk
                    </label>
                  </div>
                </div>

                {customTracks.length > 0 && (
                  <div className="rounded-xl border border-white/10 bg-[#171A21] divide-y divide-white/10">
                    {customTracks.map((track) => (
                      <div
                        key={track.id}
                        className="p-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 flex-1">
                          <div>
                            <label className="block text-xs text-[#7F8694] mb-1">
                              Artist / Gruppe
                            </label>
                            <input
                              type="text"
                              value={track.artist}
                              onChange={(e) =>
                                onUpdateCustomTrack(track.id, { artist: e.target.value })
                              }
                              className="w-full px-3 py-1.5 rounded-lg bg-[#0F1115] border border-white/10 text-sm text-[#F5F3EE] focus:outline-none focus:border-[#E59A2B]"
                            />
                          </div>
                          <div>
                            <label className="block text-xs text-[#7F8694] mb-1">
                              Låttittel
                            </label>
                            <input
                              type="text"
                              value={track.title}
                              onChange={(e) =>
                                onUpdateCustomTrack(track.id, { title: e.target.value })
                              }
                              className="w-full px-3 py-1.5 rounded-lg bg-[#0F1115] border border-white/10 text-sm text-[#F5F3EE] focus:outline-none focus:border-[#E59A2B]"
                            />
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 pt-2 sm:pt-5">
                          <select
                            aria-label={`Starttid for ${track.title}`}
                            value={track.startOffsetSec ?? 0}
                            onChange={(e) =>
                              onUpdateCustomTrack(track.id, {
                                startOffsetSec: Number(e.target.value),
                              })
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-[#0F1115] border border-white/10 text-xs text-[#B6BAC4]"
                          >
                            <option value={0}>Start 0:00</option>
                            <option value={15}>Start 0:15</option>
                            <option value={30}>Start 0:30</option>
                            <option value={45}>Start 0:45</option>
                          </select>

                          <button
                            type="button"
                            onClick={() => togglePreview(track)}
                            aria-label={`Forhåndslytt til ${track.title}`}
                            className="p-2 rounded-lg border border-white/10 hover:bg-[#1F242E] text-[#E59A2B]"
                          >
                            <Play className="w-4 h-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveCustomTrack(track.id)}
                            aria-label={`Fjern ${track.title}`}
                            className="p-2 rounded-lg border border-white/10 hover:bg-red-500/15 text-[#A3A8B3] hover:text-red-400"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Tab 3: Open Search */}
            {sourceTab === 'search' && (
              <div className="space-y-4">
                <form onSubmit={handleSearch} className="flex gap-2">
                  <label htmlFor="song-search" className="sr-only">
                    Søk etter artist eller låt
                  </label>
                  <input
                    id="song-search"
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Søk etter artist eller låt, f.eks. «Klovner i Kamp» eller «Queen»..."
                    className="flex-1 px-4 py-3 rounded-xl bg-[#171A21] border border-white/15 text-sm text-[#F5F3EE] placeholder:text-[#7F8694] focus:outline-none focus:border-[#E59A2B]"
                  />
                  <button
                    type="submit"
                    disabled={isSearching}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#E59A2B] text-[#111318] font-semibold text-sm hover:bg-[#EDA93D] disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    <Search className="w-4 h-4" aria-hidden="true" />
                    {isSearching ? 'Søker...' : 'Søk'}
                  </button>
                </form>

                {searchResults.length > 0 && (
                  <div className="rounded-xl border border-white/10 bg-[#171A21] divide-y divide-white/10">
                    {searchResults.map((track) => {
                      const alreadyAdded = customTracks.some((t) => t.id === track.id);
                      return (
                        <div
                          key={track.id}
                          className="p-3.5 flex items-center justify-between gap-4"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {track.artworkUrl ? (
                              <img
                                src={track.artworkUrl}
                                alt={track.title}
                                referrerPolicy="no-referrer"
                                className="w-11 h-11 rounded-lg object-cover shrink-0"
                              />
                            ) : (
                              <div className="w-11 h-11 rounded-lg bg-[#0F1115] flex items-center justify-center shrink-0">
                                <Music2 className="w-5 h-5 text-[#E59A2B]" aria-hidden="true" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-[#F5F3EE] truncate">
                                {track.title}
                              </p>
                              <p className="text-xs text-[#A3A8B3] truncate">
                                {track.artist} · {track.year || 'Forhåndsvisning'}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => togglePreview(track)}
                              aria-label={`Lytt til ${track.title}`}
                              className="p-2 rounded-lg border border-white/10 hover:bg-[#1F242E] text-[#E59A2B]"
                            >
                              <Play className="w-4 h-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={alreadyAdded}
                              onClick={() => onAddCustomTrack(track)}
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#1F242E] hover:bg-[#E59A2B] hover:text-[#111318] text-xs font-medium text-[#F5F3EE] disabled:opacity-45 transition-colors whitespace-nowrap"
                            >
                              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                              {alreadyAdded ? 'Lagt til' : 'Legg til'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Column: Quiz Mode & Scoring Rules */}
          <aside id="spillmodus" className="lg:col-span-4 space-y-6">
            <div className="rounded-xl border border-white/10 bg-[#171A21] p-6 space-y-5">
              <h2 className="font-display text-lg font-semibold text-[#F5F3EE]">
                Hvordan skal dere svare?
              </h2>

              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => onChangeMode('buzzer')}
                  aria-pressed={mode === 'buzzer'}
                  className={`w-full text-left p-4 rounded-xl border transition-colors ${
                    mode === 'buzzer'
                      ? 'bg-[#1F242E] border-[#E59A2B]'
                      : 'bg-[#0F1115]/60 border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-medium text-sm text-[#F5F3EE] inline-flex items-center gap-2">
                      <Radio className="w-4 h-4 text-[#E59A2B]" aria-hidden="true" />
                      Mentometer-buzzer (Førstemann)
                    </span>
                    <span className="text-xs text-[#E59A2B]">
                      {mode === 'buzzer' ? 'Aktiv' : ''}
                    </span>
                  </div>
                  <p className="text-xs text-[#A3A8B3] leading-relaxed">
                    Deltakerne trykker på mobilknappen så fort de kjenner igjen låten. Førstemann
                    får svare med stemme eller tekst.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => onChangeMode('simultaneous')}
                  aria-pressed={mode === 'simultaneous'}
                  className={`w-full text-left p-4 rounded-xl border transition-colors ${
                    mode === 'simultaneous'
                      ? 'bg-[#1F242E] border-[#E59A2B]'
                      : 'bg-[#0F1115]/60 border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-medium text-sm text-[#F5F3EE] inline-flex items-center gap-2">
                      <Mic className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
                      Alle svarer samtidig
                    </span>
                    <span className="text-xs text-[#E59A2B]">
                      {mode === 'simultaneous' ? 'Aktiv' : ''}
                    </span>
                  </div>
                  <p className="text-xs text-[#A3A8B3] leading-relaxed">
                    Alle sender inn artist og låttittel på mobilen mens musikken spiller i 30
                    sekunder.
                  </p>
                </button>
              </div>

              <div className="pt-2 border-t border-white/10 space-y-2">
                <label className="block text-sm font-medium text-[#F5F3EE]">
                  Antall låter fra kategorier
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[5, 8, 12].map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => onChangeRoundCount(count)}
                      className={`py-2 rounded-lg text-sm font-mono tabular-nums border transition-colors ${
                        roundCount === count
                          ? 'bg-[#E59A2B] text-[#111318] border-[#E59A2B] font-semibold'
                          : 'bg-[#0F1115]/60 text-[#B6BAC4] border-white/10 hover:border-white/25'
                      }`}
                    >
                      {count} låter
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-white/10 space-y-2 text-xs text-[#A3A8B3]">
                <p className="font-medium text-[#F5F3EE]">Poengberegning per låt</p>
                <p>1 poeng for riktig gruppe eller artist</p>
                <p>1 poeng for riktig tittel på låten</p>
                <p>Quizmaster kan alltid godkjenne muntlige svar direkte i poengtavlen.</p>
              </div>
            </div>
          </aside>
        </section>
      </main>
    </div>
  );
}
