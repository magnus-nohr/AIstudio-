import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer } from 'ws';
import type { QuizCategoryId, QuizMode, QuizTrack } from './src/shared/types.ts';
import {
  QUIZ_CATEGORIES,
  fetchTracksForCategories,
  searchOnlineTracks,
} from './server/musicCatalog.ts';
import { RoomManager } from './server/roomManager.ts';
import {
  VoiceConfigError,
  transcribeAndParseQuizVoice,
} from './server/voiceService.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);

const ALLOWED_AUDIO_HOSTS = new Set([
  'audio-ssl.itunes.apple.com',
  'archive.org',
]);

function isAllowedAudioUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (ALLOWED_AUDIO_HOSTS.has(parsed.hostname)) return true;
    // Archive.org redirects to *.archive.org or *.us.archive.org
    if (parsed.hostname.endsWith('.archive.org')) return true;
    return false;
  } catch {
    return false;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  const roomManager = new RoomManager();

  // API: App info / public share URL
  app.get('/api/app-info', (_req, res) => {
    res.json({ appUrl: process.env.APP_URL || '' });
  });

  // API: Bilingual Norwegian + English speech transcription & answer extraction
  app.post('/api/voice/transcribe', async (req, res) => {
    try {
      const audioBase64 = String(req.body?.audioBase64 || '').trim();
      const mimeType = String(req.body?.mimeType || 'audio/webm').trim();
      const knownPlayers = Array.isArray(req.body?.knownPlayers)
        ? req.body.knownPlayers.map((x: unknown) => String(x)).filter(Boolean)
        : [];
      const expectPlayerName = Boolean(req.body?.expectPlayerName);

      if (!audioBase64) {
        res.status(400).json({ error: 'Mangler lydopptak.' });
        return;
      }

      const result = await transcribeAndParseQuizVoice({
        audioBase64,
        mimeType,
        knownPlayers,
        expectPlayerName,
      });
      res.json(result);
    } catch (err) {
      if (err instanceof VoiceConfigError) {
        res.status(503).json({ error: err.message });
        return;
      }
      const message =
        err instanceof Error
          ? err.message
          : 'Kunne ikke tolke taleopptaket akkurat nå.';
      res.status(500).json({ error: message });
    }
  });

  // API: Categories
  app.get('/api/categories', (_req, res) => {
    res.json({ categories: QUIZ_CATEGORIES });
  });

  // API: Fetch playable tracks for selected categories
  app.post('/api/tracks/generate', async (req, res) => {
    try {
      const categories = Array.isArray(req.body?.categories)
        ? (req.body.categories as QuizCategoryId[])
        : (['norske', 'eighties'] as QuizCategoryId[]);
      const count = Math.min(20, Math.max(2, Number(req.body?.count || 8)));
      const tracks = await fetchTracksForCategories(categories, count);
      res.json({ tracks });
    } catch (err) {
      res.status(500).json({ error: 'Kunne ikke hente låter akkurat nå.' });
    }
  });

  // API: Search legal 30s previews
  app.get('/api/tracks/search', async (req, res) => {
    const q = String(req.query.q || '').trim();
    if (!q) {
      res.json({ tracks: [] });
      return;
    }
    const tracks = await searchOnlineTracks(q);
    res.json({ tracks });
  });

  // API: CORS-safe audio proxy for Web Audio visualizer & <audio> playback
  app.get('/api/audio-proxy', async (req, res) => {
    const targetUrl = String(req.query.url || '');
    if (!targetUrl || !isAllowedAudioUrl(targetUrl)) {
      res.status(400).send('Ugyldig lyd-URL.');
      return;
    }

    try {
      const upstream = await fetch(targetUrl, {
        redirect: 'follow',
        signal: AbortSignal.timeout(10000),
      });
      if (!upstream.ok || !upstream.body) {
        res.status(upstream.status || 502).send('Kunne ikke hente lydfil.');
        return;
      }

      const contentType = upstream.headers.get('content-type') || 'audio/mpeg';
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      const contentLength = upstream.headers.get('content-length');
      if (contentLength) {
        res.setHeader('Content-Length', contentLength);
      }

      const arrayBuffer = await upstream.arrayBuffer();
      res.send(Buffer.from(arrayBuffer));
    } catch {
      res.status(502).send('Feil ved strømming av lyd.');
    }
  });

  // API: Create a live quiz room
  app.post('/api/rooms', (req, res) => {
    const tracks = Array.isArray(req.body?.tracks)
      ? (req.body.tracks as QuizTrack[])
      : [];
    if (tracks.length === 0) {
      res.status(400).json({ error: 'Legg til minst én låt før du oppretter rom.' });
      return;
    }
    const mode: QuizMode = req.body?.mode === 'simultaneous' ? 'simultaneous' : 'buzzer';
    const roundDurationSec = Math.min(60, Math.max(15, Number(req.body?.roundDurationSec || 30)));

    const created = roomManager.createRoom({ tracks, mode, roundDurationSec });
    res.json(created);
  });

  // API: Check if a room exists
  app.get('/api/rooms/:code', (req, res) => {
    const snapshot = roomManager.getRoomSnapshot(req.params.code);
    if (!snapshot) {
      res.status(404).json({ error: 'Fant ikke quiz-rom.' });
      return;
    }
    res.json({ state: snapshot });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  wss.on('connection', (ws) => {
    roomManager.attachSocket(ws);
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Magnus Quiz server listening on http://localhost:${PORT}`);
  });
}

startServer();
