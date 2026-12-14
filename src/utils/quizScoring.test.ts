import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeAnswer,
  isAnswerMatch,
  scoreSubmission,
  parseSpokenAnswer,
  parseSpokenAnswerWithName,
  sortLeaderboard,
  computeLeaderboardStandings,
} from './quizScoring';

test('normalizeAnswer strips remaster labels, punctuation, and handles Norwegian letters', () => {
  assert.equal(normalizeAnswer('Take On Me (2015 Remastered Version)'), 'take on me');
  assert.equal(normalizeAnswer('a-ha'), 'a ha');
  assert.equal(normalizeAnswer('Påfugl'), 'pafugl');
  assert.equal(normalizeAnswer('The Beatles'), 'beatles');
  assert.equal(normalizeAnswer('Röyksopp feat. Robyn'), 'royksopp');
});

test('isAnswerMatch handles spacing variations and small typos', () => {
  assert.equal(isAnswerMatch('aha', 'a-ha'), true);
  assert.equal(isAnswerMatch('Take on me', 'Take On Me (2015 Remastered Version)'), true);
  assert.equal(isAnswerMatch('Bohemian Rapsody', 'Bohemian Rhapsody'), true);
  assert.equal(isAnswerMatch('Madonna', 'Queen'), false);
});

test('scoreSubmission awards 1 point for artist and 1 point for title', () => {
  const full = scoreSubmission('a-ha', 'Take On Me', 'a-ha', 'Take On Me (2015 Remastered)');
  assert.deepEqual(full, {
    artistCorrect: true,
    titleCorrect: true,
    artistPoints: 1,
    titlePoints: 1,
    totalPoints: 2,
  });

  const partial = scoreSubmission('a-ha', 'Hunting High', 'a-ha', 'Take On Me');
  assert.equal(partial.totalPoints, 1);
  assert.equal(partial.artistCorrect, true);
  assert.equal(partial.titleCorrect, false);

  const swapped = scoreSubmission('Take On Me', 'a-ha', 'a-ha', 'Take On Me');
  assert.equal(swapped.totalPoints, 2);
});

test('parseSpokenAnswer splits Norwegian and English voice phrases cleanly', () => {
  assert.deepEqual(parseSpokenAnswer('a-ha med Take On Me'), {
    artist: 'a-ha',
    title: 'Take On Me',
  });
  assert.deepEqual(parseSpokenAnswer('Artist: Queen tittel: Bohemian Rhapsody'), {
    artist: 'Queen',
    title: 'Bohemian Rhapsody',
  });
  assert.deepEqual(parseSpokenAnswer('Take On Me by a-ha'), {
    artist: 'a-ha',
    title: 'Take On Me',
  });
});

test('sortLeaderboard orders by score desc then fastest response time', () => {
  const sorted = sortLeaderboard([
    { id: '1', name: 'Ola', color: '#fff', score: 4, connected: true, lastResponseMs: 3200 },
    { id: '2', name: 'Kari', color: '#fff', score: 6, connected: true, lastResponseMs: 4100 },
    { id: '3', name: 'Magnus', color: '#fff', score: 4, connected: true, lastResponseMs: 1800 },
  ]);
  assert.deepEqual(
    sorted.map((p) => p.name),
    ['Kari', 'Magnus', 'Ola']
  );
});

test('parseSpokenAnswerWithName extracts spoken player name, artist, and title', () => {
  assert.deepEqual(
    parseSpokenAnswerWithName('Magnus her, U2 med With or Without You', ['Magnus', 'Sofie']),
    {
      playerName: 'Magnus',
      artist: 'U2',
      title: 'With or Without You',
    }
  );

  assert.deepEqual(
    parseSpokenAnswerWithName('Jeg heter Sofie: a-ha - Take On Me', ['Magnus', 'Sofie']),
    {
      playerName: 'Sofie',
      artist: 'a-ha',
      title: 'Take On Me',
    }
  );

  assert.deepEqual(
    parseSpokenAnswerWithName('Magnuss, Queen med Bohemian Rhapsody', ['Magnus', 'Sofie']),
    {
      playerName: 'Magnus',
      artist: 'Queen',
      title: 'Bohemian Rhapsody',
    }
  );
});

test('computeLeaderboardStandings computes tie-aware ranks, gaps, and leader headline', () => {
  const empty = computeLeaderboardStandings([]);
  assert.equal(empty.headline, 'Ingen deltakere ennå');
  assert.equal(empty.hasScores, false);

  const zeroes = computeLeaderboardStandings([
    { id: '1', name: 'Magnus', color: '#E59A2B', score: 0, connected: true },
    { id: '2', name: 'Sofie', color: '#38BDF8', score: 0, connected: true },
  ]);
  assert.equal(zeroes.hasScores, false);
  assert.equal(zeroes.headline, 'Ingen har tatt poeng ennå');
  assert.deepEqual(zeroes.entries.map((e) => e.rank), [1, 1]);
  assert.equal(zeroes.entries.every((e) => !e.isLeader), true);

  const tiedLead = computeLeaderboardStandings([
    { id: '1', name: 'Ola', color: '#34D399', score: 2, connected: true },
    { id: '2', name: 'Magnus', color: '#E59A2B', score: 4, connected: true, lastResponseMs: 1200 },
    { id: '3', name: 'Sofie', color: '#38BDF8', score: 4, connected: true, lastResponseMs: 1800 },
  ]);
  assert.equal(tiedLead.isTiedForLead, true);
  assert.equal(tiedLead.headline, 'Delt ledelse: Magnus og Sofie (4 p)');
  assert.deepEqual(
    tiedLead.entries.map((e) => ({ name: e.name, rank: e.rank, gap: e.gapToLeader, leader: e.isLeader })),
    [
      { name: 'Magnus', rank: 1, gap: 0, leader: true },
      { name: 'Sofie', rank: 1, gap: 0, leader: true },
      { name: 'Ola', rank: 3, gap: 2, leader: false },
    ]
  );

  const soloLead = computeLeaderboardStandings([
    { id: '1', name: 'Sofie', color: '#38BDF8', score: 6, connected: true },
    { id: '2', name: 'Magnus', color: '#E59A2B', score: 3, connected: true },
  ]);
  assert.equal(soloLead.isTiedForLead, false);
  assert.equal(soloLead.headline, 'Leder nå: Sofie (6 p)');
  assert.equal(soloLead.entries[1].gapToLeader, 3);
  assert.equal(soloLead.entries[1].barPercent, 50);
});

