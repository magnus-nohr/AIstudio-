import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFilenameToTrack, extractId3FromBuffer } from './audioMetadata';

test('parseFilenameToTrack parses track number, artist, and title', () => {
  assert.deepEqual(parseFilenameToTrack('01 - a-ha - Take On Me.mp3'), {
    artist: 'a-ha',
    title: 'Take On Me',
  });
  assert.deepEqual(parseFilenameToTrack('Karpe - Påfugl.mp3'), {
    artist: 'Karpe',
    title: 'Påfugl',
  });
  assert.deepEqual(parseFilenameToTrack('03. Queen - Don\'t Stop Me Now.m4a'), {
    artist: 'Queen',
    title: "Don't Stop Me Now",
  });
  assert.deepEqual(parseFilenameToTrack('sommerlat_demo.wav'), {
    artist: 'Ukjent artist',
    title: 'sommerlat demo',
  });
});

test('extractId3FromBuffer reads ID3v1 TAG metadata cleanly', () => {
  const buf = new Uint8Array(128);
  const enc = new TextEncoder();
  buf.set(enc.encode('TAG'), 0);
  buf.set(enc.encode('Take On Me'), 3);
  buf.set(enc.encode('a-ha'), 33);
  const parsed = extractId3FromBuffer(buf.buffer);
  assert.deepEqual(parsed, {
    title: 'Take On Me',
    artist: 'a-ha',
  });
});
