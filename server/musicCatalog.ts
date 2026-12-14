import type { QuizCategoryId, QuizCategoryInfo, QuizTrack } from '../src/shared/types.ts';

export const QUIZ_CATEGORIES: QuizCategoryInfo[] = [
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
    accentColor: '#F59E0B',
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

interface SeedQuery {
  query: string;
  artistHint: string;
  titleHint: string;
  year?: string;
  triviaQuestion?: string;
  triviaAnswer?: string;
}

const ITUNES_SEEDS: Record<Exclude<QuizCategoryId, 'open_access' | 'local_mp3'>, SeedQuery[]> = {
  norske: [
    {
      query: 'a-ha Take On Me',
      artistHint: 'a-ha',
      titleHint: 'Take On Me',
      year: '1985',
      triviaQuestion: 'Hvilket år nådde «Take On Me» førsteplassen på Billboard Hot 100?',
      triviaAnswer: '1985',
    },
    {
      query: 'Sigrid Strangers',
      artistHint: 'Sigrid',
      titleHint: 'Strangers',
      year: '2017',
      triviaQuestion: 'Hvilken norsk by kommer Sigrid opprinnelig fra?',
      triviaAnswer: 'Ålesund',
    },
    {
      query: 'Madcon Beggin',
      artistHint: 'Madcon',
      titleHint: 'Beggin',
      year: '2007',
      triviaQuestion: 'Hvem ga ut originalversjonen av «Beggin’» i 1967?',
      triviaAnswer: 'The Four Seasons',
    },
    {
      query: 'AURORA Runaway',
      artistHint: 'AURORA',
      titleHint: 'Runaway',
      year: '2015',
      triviaQuestion: 'Hva er fornavnet og etternavnet til artisten AURORA?',
      triviaAnswer: 'Aurora Aksnes',
    },
    {
      query: 'Röyksopp Eple',
      artistHint: 'Röyksopp',
      titleHint: 'Eple',
      year: '2001',
      triviaQuestion: 'Hvilken nordnorsk by ble Röyksopp dannet i?',
      triviaAnswer: 'Tromsø',
    },
    {
      query: 'DumDum Boys Splitter Pine',
      artistHint: 'DumDum Boys',
      titleHint: 'Splitter pine',
      year: '1989',
      triviaQuestion: 'Hvilken by kommer DumDum Boys fra?',
      triviaAnswer: 'Trondheim',
    },
    {
      query: 'Karpe Påfugl',
      artistHint: 'Karpe',
      titleHint: 'Påfugl',
      year: '2012',
      triviaQuestion: 'Hva het albumet som inneholdt «Påfugl»?',
      triviaAnswer: 'Kors på halsen, ti kniver i hjertet, mor og far i døden',
    },
    {
      query: 'Kygo Firestone',
      artistHint: 'Kygo',
      titleHint: 'Firestone',
      year: '2014',
      triviaQuestion: 'Hvem synger vokalen på Kygos gjennombruddslåt «Firestone»?',
      triviaAnswer: 'Conrad Sewell',
    },
  ],
  eighties: [
    {
      query: 'Michael Jackson Billie Jean',
      artistHint: 'Michael Jackson',
      titleHint: 'Billie Jean',
      year: '1982',
      triviaQuestion: 'Hvilket album er «Billie Jean» hentet fra?',
      triviaAnswer: 'Thriller',
    },
    {
      query: 'Toto Africa',
      artistHint: 'Toto',
      titleHint: 'Africa',
      year: '1982',
      triviaQuestion: 'Hvilket fjell nevnes i teksten til «Africa»?',
      triviaAnswer: 'Kilimanjaro',
    },
    {
      query: 'Bon Jovi Livin on a Prayer',
      artistHint: 'Bon Jovi',
      titleHint: "Livin' On a Prayer",
      year: '1986',
      triviaQuestion: 'Hva heter paret i teksten til «Livin’ on a Prayer»?',
      triviaAnswer: 'Tommy og Gina',
    },
    {
      query: 'Eurythmics Sweet Dreams',
      artistHint: 'Eurythmics',
      titleHint: 'Sweet Dreams (Are Made of This)',
      year: '1983',
      triviaQuestion: 'Hva heter vokalisten i Eurythmics?',
      triviaAnswer: 'Annie Lennox',
    },
    {
      query: 'Whitney Houston I Wanna Dance with Somebody',
      artistHint: 'Whitney Houston',
      titleHint: 'I Wanna Dance with Somebody',
      year: '1987',
    },
    {
      query: 'Cyndi Lauper Girls Just Want to Have Fun',
      artistHint: 'Cyndi Lauper',
      titleHint: 'Girls Just Want to Have Fun',
      year: '1983',
    },
  ],
  nineties_2000s: [
    {
      query: 'Oasis Wonderwall',
      artistHint: 'Oasis',
      titleHint: 'Wonderwall',
      year: '1995',
      triviaQuestion: 'Hva heter de to brødrene som frontet Oasis?',
      triviaAnswer: 'Liam og Noel Gallagher',
    },
    {
      query: 'Nirvana Smells Like Teen Spirit',
      artistHint: 'Nirvana',
      titleHint: 'Smells Like Teen Spirit',
      year: '1991',
      triviaQuestion: 'Hva het trommeslageren i Nirvana?',
      triviaAnswer: 'Dave Grohl',
    },
    {
      query: 'Daft Punk One More Time',
      artistHint: 'Daft Punk',
      titleHint: 'One More Time',
      year: '2000',
      triviaQuestion: 'Hvilket land kommer duoen Daft Punk fra?',
      triviaAnswer: 'Frankrike',
    },
    {
      query: 'Robyn Dancing On My Own',
      artistHint: 'Robyn',
      titleHint: 'Dancing On My Own',
      year: '2010',
      triviaQuestion: 'Hvilket land kommer Robyn fra?',
      triviaAnswer: 'Sverige',
    },
    {
      query: 'Coldplay Viva La Vida',
      artistHint: 'Coldplay',
      titleHint: 'Viva La Vida',
      year: '2008',
    },
    {
      query: 'OutKast Hey Ya',
      artistHint: 'OutKast',
      titleHint: 'Hey Ya!',
      year: '2003',
    },
  ],
  rock_pop: [
    {
      query: 'Queen Bohemian Rhapsody',
      artistHint: 'Queen',
      titleHint: 'Bohemian Rhapsody',
      year: '1975',
      triviaQuestion: 'Hvilket år ble «Bohemian Rhapsody» utgitt?',
      triviaAnswer: '1975',
    },
    {
      query: 'ABBA Dancing Queen',
      artistHint: 'ABBA',
      titleHint: 'Dancing Queen',
      year: '1976',
      triviaQuestion: 'Hvilket Eurovision-år vant ABBA med «Waterloo»?',
      triviaAnswer: '1974',
    },
    {
      query: 'Fleetwood Mac Dreams',
      artistHint: 'Fleetwood Mac',
      titleHint: 'Dreams',
      year: '1977',
      triviaQuestion: 'Hva heter det legendariske albumet «Dreams» er hentet fra?',
      triviaAnswer: 'Rumours',
    },
    {
      query: 'David Bowie Heroes',
      artistHint: 'David Bowie',
      titleHint: 'Heroes',
      year: '1977',
      triviaQuestion: 'Hvilken by bodde Bowie i da han spilte inn «Heroes»?',
      triviaAnswer: 'Berlin',
    },
    {
      query: 'Elton John Rocket Man',
      artistHint: 'Elton John',
      titleHint: 'Rocket Man',
      year: '1972',
    },
    {
      query: 'Bruce Springsteen Born in the U.S.A.',
      artistHint: 'Bruce Springsteen',
      titleHint: 'Born in the U.S.A.',
      year: '1984',
    },
  ],
  film_tv: [
    {
      query: 'John Williams Imperial March Star Wars',
      artistHint: 'John Williams',
      titleHint: 'The Imperial March',
      year: '1980',
      triviaQuestion: 'Hvilken karakter er dette ledemotivet knyttet til?',
      triviaAnswer: 'Darth Vader',
    },
    {
      query: 'Hans Zimmer Time Inception',
      artistHint: 'Hans Zimmer',
      titleHint: 'Time',
      year: '2010',
      triviaQuestion: 'Hvilken Christopher Nolan-film er «Time» fra?',
      triviaAnswer: 'Inception',
    },
    {
      query: 'Klaus Badelt He\'s a Pirate',
      artistHint: 'Klaus Badelt',
      titleHint: "He's a Pirate",
      year: '2003',
      triviaQuestion: 'Hvilken filmserie stammer dette temaet fra?',
      triviaAnswer: 'Pirates of the Caribbean',
    },
    {
      query: 'Ramin Djawadi Game of Thrones Main Title',
      artistHint: 'Ramin Djawadi',
      titleHint: 'Main Title (Game of Thrones)',
      year: '2011',
    },
    {
      query: 'John Williams Hedwig\'s Theme',
      artistHint: 'John Williams',
      titleHint: "Hedwig's Theme",
      year: '2001',
      triviaQuestion: 'Hva slags skapning er Hedwig i filmene?',
      triviaAnswer: 'Snøugle',
    },
  ],
};

// Verified Open Access / Public Domain recordings hosted on Internet Archive
const OPEN_ACCESS_ARCHIVE_SEEDS: Array<{
  identifier: string;
  artist: string;
  title: string;
  year: string;
  licenseNote: string;
  triviaQuestion?: string;
  triviaAnswer?: string;
}> = [
  {
    identifier: 'edvard-grieg-peer-gynt-suite-no.-1-morning-mood',
    artist: 'Edvard Grieg',
    title: 'Morgenstemning (Peer Gynt)',
    year: '1875',
    licenseNote: 'Public Domain · Internet Archive',
    triviaQuestion: 'Hvilket kjent skuespill av Henrik Ibsen ble denne musikken skrevet til?',
    triviaAnswer: 'Peer Gynt',
  },
  {
    identifier: 'beethoven-symphony-no.-5-1st-movement',
    artist: 'Ludwig van Beethoven',
    title: 'Symfoni nr. 5',
    year: '1808',
    licenseNote: 'Public Domain · Internet Archive',
    triviaQuestion: 'Hva kalles denne symfonien ofte på norsk?',
    triviaAnswer: 'Skjebnesymfonien',
  },
  {
    identifier: 'EineKleineNachtmusik_201809',
    artist: 'Wolfgang Amadeus Mozart',
    title: 'Eine kleine Nachtmusik',
    year: '1787',
    licenseNote: 'Public Domain · Internet Archive',
  },
  {
    identifier: 'scott-joplin-the-entertainer_202203',
    artist: 'Scott Joplin',
    title: 'The Entertainer',
    year: '1902',
    licenseNote: 'Public Domain · Internet Archive',
    triviaQuestion: 'Hvilken musikksjanger regnes Scott Joplin som kongen av?',
    triviaAnswer: 'Ragtime',
  },
];

const trackCache = new Map<string, QuizTrack>();

function proxyUrl(rawUrl: string): string {
  return `/api/audio-proxy?url=${encodeURIComponent(rawUrl)}`;
}

async function resolveItunesSeed(
  seed: SeedQuery,
  category: Exclude<QuizCategoryId, 'open_access' | 'local_mp3'>,
  categoryLabel: string
): Promise<QuizTrack | null> {
  const cacheKey = `itunes:${seed.query}`;
  if (trackCache.has(cacheKey)) {
    return trackCache.get(cacheKey)!;
  }

  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
      seed.query
    )}&entity=song&country=NO&limit=3`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      results?: Array<{
        trackId?: number;
        artistName?: string;
        trackName?: string;
        previewUrl?: string;
        artworkUrl100?: string;
        releaseDate?: string;
      }>;
    };

    const hit = data.results?.find((r) => Boolean(r.previewUrl));
    if (!hit || !hit.previewUrl) return null;

    const track: QuizTrack = {
      id: `itunes-${hit.trackId ?? Math.random().toString(36).slice(2, 9)}`,
      artist: seed.artistHint || hit.artistName || 'Ukjent artist',
      title: seed.titleHint || hit.trackName || 'Ukjent tittel',
      category,
      categoryLabel,
      source: 'itunes',
      audioUrl: proxyUrl(hit.previewUrl),
      artworkUrl: hit.artworkUrl100?.replace('100x100bb', '600x600bb'),
      year: seed.year || (hit.releaseDate ? hit.releaseDate.slice(0, 4) : undefined),
      triviaQuestion: seed.triviaQuestion,
      triviaAnswer: seed.triviaAnswer,
      durationSec: 30,
      licenseNote: '30s lovlig forhåndsvisning via iTunes Search API',
    };
    trackCache.set(cacheKey, track);
    return track;
  } catch {
    return null;
  }
}

async function resolveArchiveSeed(
  seed: (typeof OPEN_ACCESS_ARCHIVE_SEEDS)[number],
  categoryLabel: string
): Promise<QuizTrack | null> {
  const cacheKey = `archive:${seed.identifier}`;
  if (trackCache.has(cacheKey)) {
    return trackCache.get(cacheKey)!;
  }

  try {
    const metaUrl = `https://archive.org/metadata/${encodeURIComponent(seed.identifier)}/files`;
    const res = await fetch(metaUrl, { signal: AbortSignal.timeout(4500) });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      result?: Array<{ name?: string; format?: string }>;
    };
    const mp3File = data.result?.find(
      (f) =>
        f.name &&
        (f.name.toLowerCase().endsWith('.mp3') ||
          f.format?.toLowerCase().includes('mp3'))
    );
    if (!mp3File?.name) return null;

    const directMp3 = `https://archive.org/download/${encodeURIComponent(
      seed.identifier
    )}/${encodeURIComponent(mp3File.name)}`;

    const track: QuizTrack = {
      id: `archive-${seed.identifier}`,
      artist: seed.artist,
      title: seed.title,
      category: 'open_access',
      categoryLabel,
      source: 'archive',
      audioUrl: proxyUrl(directMp3),
      year: seed.year,
      triviaQuestion: seed.triviaQuestion,
      triviaAnswer: seed.triviaAnswer,
      durationSec: 30,
      licenseNote: seed.licenseNote,
    };
    trackCache.set(cacheKey, track);
    return track;
  } catch {
    return null;
  }
}

export async function fetchTracksForCategories(
  categories: QuizCategoryId[],
  desiredCount = 8
): Promise<QuizTrack[]> {
  const activeCategories = categories.filter((c) => c !== 'local_mp3');
  const promises: Promise<QuizTrack | null>[] = [];

  for (const catId of activeCategories) {
    const info = QUIZ_CATEGORIES.find((c) => c.id === catId);
    const label = info?.label ?? catId;

    if (catId === 'open_access') {
      for (const seed of OPEN_ACCESS_ARCHIVE_SEEDS) {
        promises.push(resolveArchiveSeed(seed, label));
      }
    } else if (catId in ITUNES_SEEDS) {
      const seeds = ITUNES_SEEDS[catId as keyof typeof ITUNES_SEEDS];
      for (const seed of seeds) {
        promises.push(resolveItunesSeed(seed, catId, label));
      }
    }
  }

  const settled = await Promise.all(promises);
  const valid = settled.filter((t): t is QuizTrack => t !== null);

  // Shuffle deterministically-ish with Fisher-Yates
  for (let i = valid.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [valid[i], valid[j]] = [valid[j], valid[i]];
  }

  // Fallback synthetic tracks if network failed completely
  if (valid.length === 0) {
    return buildFallbackTracks(activeCategories);
  }

  return valid.slice(0, desiredCount);
}

export async function searchOnlineTracks(query: string): Promise<QuizTrack[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const tracks: QuizTrack[] = [];
  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
      trimmed
    )}&entity=song&country=NO&limit=8`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
    if (res.ok) {
      const data = (await res.json()) as {
        results?: Array<{
          trackId?: number;
          artistName?: string;
          trackName?: string;
          previewUrl?: string;
          artworkUrl100?: string;
          releaseDate?: string;
          primaryGenreName?: string;
        }>;
      };
      for (const hit of data.results ?? []) {
        if (!hit.previewUrl || !hit.artistName || !hit.trackName) continue;
        tracks.push({
          id: `search-${hit.trackId ?? Math.random().toString(36).slice(2, 8)}`,
          artist: hit.artistName,
          title: hit.trackName,
          category: 'rock_pop',
          categoryLabel: hit.primaryGenreName || 'Egendefinert søk',
          source: 'itunes',
          audioUrl: proxyUrl(hit.previewUrl),
          artworkUrl: hit.artworkUrl100?.replace('100x100bb', '600x600bb'),
          year: hit.releaseDate ? hit.releaseDate.slice(0, 4) : undefined,
          durationSec: 30,
          licenseNote: '30s lovlig forhåndsvisning via iTunes Search API',
        });
      }
    }
  } catch {
    // Ignore transient errors
  }

  return tracks;
}

function buildFallbackTracks(categories: QuizCategoryId[]): QuizTrack[] {
  const cat = categories[0] || 'open_access';
  const info = QUIZ_CATEGORIES.find((c) => c.id === cat);
  return [
    {
      id: 'synth-grieg',
      artist: 'Edvard Grieg',
      title: 'Morgenstemning',
      category: cat,
      categoryLabel: info?.label ?? 'Open Access',
      source: 'synth',
      year: '1875',
      durationSec: 25,
      licenseNote: 'Innebygd Web Audio synth-forhåndsvisning',
    },
    {
      id: 'synth-beethoven',
      artist: 'Ludwig van Beethoven',
      title: 'Ode til gleden',
      category: cat,
      categoryLabel: info?.label ?? 'Open Access',
      source: 'synth',
      year: '1824',
      durationSec: 25,
      licenseNote: 'Innebygd Web Audio synth-forhåndsvisning',
    },
  ];
}
