import type { Player } from '../shared/types.ts';

export interface ScoreResult {
  artistCorrect: boolean;
  titleCorrect: boolean;
  artistPoints: 0 | 1;
  titlePoints: 0 | 1;
  totalPoints: 0 | 1 | 2;
}

const STRIP_PAREN_REGEX = /\(([^)]*(remaster|live|version|edit|radio|feat|ft|acoustic|mono|stereo|deluxe|bonus|original|soundtrack|motion picture)[^)]*)\)/gi;
const STRIP_BRACKET_REGEX = /\[([^\]]*(remaster|live|version|edit|radio|feat|ft|acoustic|deluxe)[^\]]*)\]/gi;
const STRIP_FEAT_REGEX = /\b(feat\.?|ft\.?|featuring)\b.*$/i;

/**
 * Normalizes a song title or artist name for tolerant quiz answer matching.
 */
export function normalizeAnswer(raw: string): string {
  if (!raw) return '';
  let text = raw
    .trim()
    .replace(STRIP_PAREN_REGEX, ' ')
    .replace(STRIP_BRACKET_REGEX, ' ')
    .replace(STRIP_FEAT_REGEX, ' ')
    .replace(/\s*-\s*\d{4}\s*remaster(ed)?/gi, ' ');

  // Transliterate Nordic & accented characters cleanly
  text = text
    .replace(/[æÆ]/g, 'ae')
    .replace(/[øØ]/g, 'o')
    .replace(/[åÅ]/g, 'a')
    .replace(/&/g, ' og ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  // Remove punctuation except alphanumeric and whitespace
  text = text.replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

  // Drop leading "the " for band names like "The Beatles" -> "beatles"
  if (text.startsWith('the ') && text.length > 5) {
    text = text.slice(4).trim();
  }

  return text;
}

/**
 * Standard Levenshtein edit distance.
 */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const matrix: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0)
  );

  for (let i = 0; i <= a.length; i++) matrix[i][0] = i;
  for (let j = 0; j <= b.length; j++) matrix[0][j] = j;

  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );
    }
  }

  return matrix[a.length][b.length];
}

/**
 * Checks whether a player's guess matches the expected artist or title.
 * Handles typos, missing punctuation ("aha" vs "a-ha"), and extra/missing subtitles.
 */
export function isAnswerMatch(guessRaw: string, expectedRaw: string): boolean {
  const guess = normalizeAnswer(guessRaw);
  const expected = normalizeAnswer(expectedRaw);

  if (!guess || !expected) return false;
  if (guess === expected) return true;

  // Compact whitespace comparison (e.g., "a ha" vs "aha", "cold play" vs "coldplay")
  const guessCompact = guess.replace(/\s+/g, '');
  const expectedCompact = expected.replace(/\s+/g, '');
  if (guessCompact === expectedCompact) return true;

  // If expected has a subtitle separated by "-" or ":", check main segment
  const primaryExpected = normalizeAnswer(expectedRaw.split(/\s+[-:]\s+/)[0] || '');
  if (primaryExpected && (guess === primaryExpected || guessCompact === primaryExpected.replace(/\s+/g, ''))) {
    return true;
  }

  // Allow small typos proportional to string length (only for length >= 4)
  const minLen = Math.min(guessCompact.length, expectedCompact.length);
  if (minLen < 3) return false;

  const maxEdits = expectedCompact.length >= 10 ? 2 : 1;
  if (levenshtein(guessCompact, expectedCompact) <= maxEdits) {
    return true;
  }

  // Token inclusion check for multi-word titles/artists when guess covers >= 80% of tokens
  const expectedTokens = expected.split(' ').filter((t) => t.length >= 2);
  const guessTokens = new Set(guess.split(' ').filter((t) => t.length >= 2));
  if (expectedTokens.length >= 2 && guessTokens.size >= expectedTokens.length) {
    const matched = expectedTokens.filter((t) => guessTokens.has(t)).length;
    if (matched === expectedTokens.length) return true;
  }

  return false;
}

/**
 * Scores a submission: 1 point for Artist/Group, 1 point for Song Title (max 2 points).
 */
export function scoreSubmission(
  guessArtist: string,
  guessTitle: string,
  actualArtist: string,
  actualTitle: string
): ScoreResult {
  const artistCorrect = isAnswerMatch(guessArtist, actualArtist);
  const titleCorrect = isAnswerMatch(guessTitle, actualTitle);

  // Also check if user accidentally swapped artist and title
  const swappedArtist = !artistCorrect && isAnswerMatch(guessTitle, actualArtist);
  const swappedTitle = !titleCorrect && isAnswerMatch(guessArtist, actualTitle);

  const finalArtistCorrect = artistCorrect || swappedArtist;
  const finalTitleCorrect = titleCorrect || swappedTitle;

  const artistPoints: 0 | 1 = finalArtistCorrect ? 1 : 0;
  const titlePoints: 0 | 1 = finalTitleCorrect ? 1 : 0;

  return {
    artistCorrect: finalArtistCorrect,
    titleCorrect: finalTitleCorrect,
    artistPoints,
    titlePoints,
    totalPoints: (artistPoints + titlePoints) as 0 | 1 | 2,
  };
}

/**
 * Parses a natural spoken Norwegian or English voice transcript into artist and title.
 * Examples:
 * - "a-ha med Take On Me"
 * - "Artist Queen tittel Bohemian Rhapsody"
 * - "Karpe - Påfugl"
 * - "Madcon Beggin" (if no separator, fills both or leaves fallback for fuzzy evaluation)
 */
export function parseSpokenAnswer(transcript: string): {
  artist: string;
  title: string;
} {
  const cleaned = transcript.trim();
  if (!cleaned) return { artist: '', title: '' };

  // Pattern 1: explicit keywords "artist ... tittel/låt/sang ..."
  const explicitMatch = cleaned.match(
    /(?:artist|gruppe|band)\s*[:,-]?\s*(.+?)\s+(?:tittel|låt|låten|sang|sangen)\s*[:,-]?\s*(.+)/i
  );
  if (explicitMatch) {
    return {
      artist: explicitMatch[1].trim(),
      title: explicitMatch[2].trim(),
    };
  }

  // Pattern 2: Norwegian/English connectors "med", "synger", "by", "-", "/"
  const connectorPatterns = [
    /^(.+?)\s+med\s+(.+)$/i,
    /^(.+?)\s+synger\s+(.+)$/i,
    /^(.+?)\s+by\s+(.+)$/i,
    /^(.+?)\s+-\s+(.+)$/,
    /^(.+?)\s*\/\s*(.+)$/,
    /^(.+?)\s*,\s*(.+)$/,
  ];

  for (const regex of connectorPatterns) {
    const match = cleaned.match(regex);
    if (match) {
      // Note: "Take on me by a-ha" has title first, artist second
      if (regex.source.includes('\\s+by\\s+')) {
        return { artist: match[2].trim(), title: match[1].trim() };
      }
      return { artist: match[1].trim(), title: match[2].trim() };
    }
  }

  // Fallback: single phrase — put in artist and title if multi-word so user can edit or match
  return { artist: cleaned, title: cleaned };
}

/**
 * Matches a spoken player name against registered room players (case-insensitive / small typo tolerance).
 */
export function matchKnownPlayerName(
  spokenName: string,
  knownNames: string[]
): string | null {
  const normSpoken = normalizeAnswer(spokenName);
  if (!normSpoken) return null;

  for (const name of knownNames) {
    const normKnown = normalizeAnswer(name);
    if (!normKnown) continue;
    if (normSpoken === normKnown) return name;
    if (normSpoken.length >= 3 && levenshtein(normSpoken, normKnown) <= 1) {
      return name;
    }
  }
  return null;
}

/**
 * Extracts an optional spoken participant name + artist + song title from a voice transcript.
 */
export function parseSpokenAnswerWithName(
  transcript: string,
  knownNames: string[] = []
): { playerName: string; artist: string; title: string } {
  const cleaned = transcript.trim();
  if (!cleaned) return { playerName: '', artist: '', title: '' };

  let playerName = '';
  let remainder = cleaned;

  const introPatterns = [
    /^(?:jeg\s+heter|det\s+er|navn(?:et)?\s+(?:mitt\s+)?er)\s+([A-ZÆØÅa-zæøå0-9_-]{2,20})(?:\s+her)?\s*[,:.-]?\s+(.+)$/i,
    /^([A-ZÆØÅa-zæøå0-9_-]{2,20})\s+her\s*[,:.-]?\s+(.+)$/i,
    /^([A-ZÆØÅa-zæøå0-9_-]{2,20})\s*:\s*(.+)$/,
  ];

  for (const regex of introPatterns) {
    const m = remainder.match(regex);
    if (m) {
      playerName = m[1].trim();
      remainder = m[2].trim();
      break;
    }
  }

  if (!playerName && knownNames.length > 0) {
    const firstWordMatch = remainder.match(/^([A-ZÆØÅa-zæøå0-9_-]{2,20})\s*[,.-]\s*(.+)$/);
    if (firstWordMatch) {
      const matched = matchKnownPlayerName(firstWordMatch[1], knownNames);
      if (matched) {
        playerName = matched;
        remainder = firstWordMatch[2].trim();
      }
    }
  }

  if (playerName && knownNames.length > 0) {
    playerName = matchKnownPlayerName(playerName, knownNames) ?? playerName;
  }

  const { artist, title } = parseSpokenAnswer(remainder);
  return { playerName, artist, title };
}

/**
 * Deterministic leaderboard sorting: highest score first, then fastest average response time, then name.
 */
export function sortLeaderboard(players: Player[]): Player[] {
  return [...players].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const aMs = a.lastResponseMs ?? Number.MAX_SAFE_INTEGER;
    const bMs = b.lastResponseMs ?? Number.MAX_SAFE_INTEGER;
    if (aMs !== bMs) return aMs - bMs;
    return a.name.localeCompare(b.name, 'nb');
  });
}

export interface StandingsEntry extends Player {
  rank: number;
  isLeader: boolean;
  gapToLeader: number;
  barPercent: number;
}

export interface LeaderboardSummary {
  entries: StandingsEntry[];
  leaders: StandingsEntry[];
  topScore: number;
  hasScores: boolean;
  isTiedForLead: boolean;
  headline: string;
}

/**
 * Computes tie-aware ranks (1, 1, 3), leader status, point gaps, and a clear Norwegian headline.
 */
export function computeLeaderboardStandings(players: Player[]): LeaderboardSummary {
  const sorted = sortLeaderboard(players);
  if (sorted.length === 0) {
    return {
      entries: [],
      leaders: [],
      topScore: 0,
      hasScores: false,
      isTiedForLead: false,
      headline: 'Ingen deltakere ennå',
    };
  }

  const topScore = Math.max(0, sorted[0].score);
  const hasScores = topScore > 0;

  let currentRank = 1;
  const entries: StandingsEntry[] = sorted.map((player, index) => {
    if (index > 0 && player.score < sorted[index - 1].score) {
      currentRank = index + 1;
    }
    const isLeader = hasScores && player.score === topScore;
    const gapToLeader = Math.max(0, topScore - player.score);
    const barPercent = hasScores
      ? Math.max(6, Math.round((Math.max(0, player.score) / topScore) * 100))
      : 0;

    return {
      ...player,
      rank: currentRank,
      isLeader,
      gapToLeader,
      barPercent,
    };
  });

  const leaders = entries.filter((e) => e.isLeader);
  const isTiedForLead = leaders.length > 1;

  let headline = 'Ingen har tatt poeng ennå';
  if (leaders.length === 1) {
    headline = `Leder nå: ${leaders[0].name} (${topScore} p)`;
  } else if (leaders.length === 2) {
    headline = `Delt ledelse: ${leaders[0].name} og ${leaders[1].name} (${topScore} p)`;
  } else if (leaders.length > 2) {
    headline = `Delt ledelse mellom ${leaders.length} deltakere (${topScore} p)`;
  }

  return {
    entries,
    leaders,
    topScore,
    hasScores,
    isTiedForLead,
    headline,
  };
}

