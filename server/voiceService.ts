import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { parseSpokenAnswerWithName } from '../src/utils/quizScoring.ts';

export class VoiceConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VoiceConfigError';
  }
}

let aiClient: GoogleGenAI | null = null;
let lastKeyFingerprint = '';

function getAiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || process.env.API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new VoiceConfigError(
      'Stemmegjenkjenning på serveren er ikke aktivert ennå — bruk +Artist / +Tittel i poengtavlen.'
    );
  }
  if (!aiClient || lastKeyFingerprint !== apiKey) {
    lastKeyFingerprint = apiKey;
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return aiClient;
}

export interface VoiceTranscriptionResult {
  transcript: string;
  playerName: string;
  artist: string;
  title: string;
}

/**
 * Transcribes mixed Norwegian + English spoken music quiz answers using Gemini Audio
 * (`gemini-3.5-transcribe`), then extracts `{ playerName, artist, title }` cleanly
 * using `gemini-4-hydrogen` structured JSON output.
 */
export async function transcribeAndParseQuizVoice(params: {
  audioBase64: string;
  mimeType: string;
  knownPlayers: string[];
  expectPlayerName: boolean;
}): Promise<VoiceTranscriptionResult> {
  const ai = getAiClient();

  const cleanMime = params.mimeType.split(';')[0].trim() || 'audio/webm';
  const audioPart = {
    inlineData: {
      mimeType: cleanMime,
      data: params.audioBase64,
    },
  };

  let transcribeText = '';
  try {
    const transcribeResponse = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          audioPart,
          {
            text:
              'Transcribe this short music quiz voice recording verbatim. ' +
              'The speaker speaks Norwegian, English, or a mix of Norwegian and English ' +
              '(for example saying a person name, a band/artist name, and a song title). ' +
              'Preserve Norwegian names and English band/song titles accurately. Return only the spoken text.',
          },
        ],
      },
    });
    transcribeText = (transcribeResponse.text ?? '').trim();
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    if (/API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(rawMsg)) {
      throw new VoiceConfigError(
        'Stemmegjenkjenning på serveren mangler gyldig tilgang — bruk +Artist / +Tittel i poengtavlen.'
      );
    }
    if (/RESOURCE_EXHAUSTED|429/i.test(rawMsg)) {
      throw new Error('For mange stemmeopptak på kort tid — prøv igjen om litt.');
    }
    throw new Error('Kunne ikke tolke lydopptaket akkurat nå — prøv igjen.');
  }

  const transcript = transcribeText;
  if (!transcript) {
    return {
      transcript: '',
      playerName: '',
      artist: '',
      title: '',
    };
  }

  const knownListText =
    params.knownPlayers.length > 0
      ? `Registered participants in this quiz room: ${params.knownPlayers.join(', ')}.`
      : 'No participants registered yet.';

  const parsePrompt = [
    `Spoken quiz transcript: "${transcript}"`,
    knownListText,
    params.expectPlayerName
      ? 'The speaker may start by saying their name (e.g. "Magnus her, U2 med With or Without You" or "Sofie: a-ha Take On Me"). Match to a registered participant name if close, or extract the spoken name. If no person name was spoken, leave playerName empty.'
      : 'Extract the music artist/band and song title from the transcript. Leave playerName empty unless a person clearly introduced themselves.',
    'Note: Connectors like "med", "av", "synger", "by", or a pause often separate artist and song title. Fix obvious speech-to-text artifacts for well-known bands/titles only when phonetically clear from the transcript itself.',
  ].join('\n');

  try {
    const parseResponse = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: parsePrompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            playerName: {
              type: Type.STRING,
              description: 'Participant name if spoken, otherwise empty string.',
            },
            artist: {
              type: Type.STRING,
              description: 'Band or artist name guessed.',
            },
            title: {
              type: Type.STRING,
              description: 'Song title guessed.',
            },
          },
          required: ['playerName', 'artist', 'title'],
        },
      },
    });

    const parsedJson = JSON.parse((parseResponse.text ?? '{}').trim()) as {
      playerName?: string;
      artist?: string;
      title?: string;
    };

    return {
      transcript,
      playerName: (parsedJson.playerName ?? '').trim(),
      artist: (parsedJson.artist ?? '').trim(),
      title: (parsedJson.title ?? '').trim(),
    };
  } catch {
    const fallback = parseSpokenAnswerWithName(transcript, params.knownPlayers);
    return {
      transcript,
      playerName: fallback.playerName,
      artist: fallback.artist,
      title: fallback.title,
    };
  }
}
