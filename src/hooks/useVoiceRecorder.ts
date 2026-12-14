import { useCallback, useEffect, useRef, useState } from 'react';
import type { SocketVoicePayload, SocketVoiceResult } from './useQuizSocket';

export interface VoiceParseResult {
  transcript: string;
  playerName: string;
  artist: string;
  title: string;
}

export const MAX_VOICE_RECORDING_SEC = 12;

interface UseVoiceRecorderOptions {
  knownPlayers: string[];
  expectPlayerName: boolean;
  onResult: (result: VoiceParseResult) => void;
  transcribeFn?: (payload: SocketVoicePayload) => Promise<SocketVoiceResult>;
}

function pickSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = String(reader.result || '');
      const commaIdx = dataUrl.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Kunne ikke lese lydopptak.'));
        return;
      }
      resolve(dataUrl.slice(commaIdx + 1));
    };
    reader.onerror = () => reject(new Error('Feil ved lesing av lydfil.'));
    reader.readAsDataURL(blob);
  });
}

export function useVoiceRecorder({
  knownPlayers,
  expectPlayerName,
  onResult,
  transcribeFn,
}: UseVoiceRecorderOptions) {
  const [supported, setSupported] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [processing, setProcessing] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<number | null>(null);
  const recordStartAtRef = useRef<number>(0);

  const knownPlayersRef = useRef(knownPlayers);
  const expectNameRef = useRef(expectPlayerName);
  const onResultRef = useRef(onResult);
  const transcribeFnRef = useRef(transcribeFn);

  useEffect(() => {
    knownPlayersRef.current = knownPlayers;
  }, [knownPlayers]);

  useEffect(() => {
    expectNameRef.current = expectPlayerName;
  }, [expectPlayerName]);

  useEffect(() => {
    onResultRef.current = onResult;
  }, [onResult]);

  useEffect(() => {
    transcribeFnRef.current = transcribeFn;
  }, [transcribeFn]);

  const clearRecordingTimers = useCallback(() => {
    if (timerIntervalRef.current) {
      window.clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
  }, []);

  useEffect(() => {
    setSupported(
      typeof window !== 'undefined' &&
        Boolean(navigator.mediaDevices?.getUserMedia) &&
        typeof MediaRecorder !== 'undefined'
    );
    return () => {
      clearRecordingTimers();
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [clearRecordingTimers]);

  const stopRecording = useCallback(() => {
    clearRecordingTimers();
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.stop();
    }
    setRecording(false);
  }, [clearRecordingTimers]);

  const transcribeViaHttp = async (payload: SocketVoicePayload): Promise<SocketVoiceResult> => {
    const res = await fetch('/api/voice/transcribe', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const contentType = res.headers.get('content-type') || '';
    if (res.url.includes('__cookie_check') || !contentType.includes('application/json')) {
      throw new Error(
        'Kunne ikke nå taletjenesten over HTTP — oppdater siden eller skriv inn svaret manuelt.'
      );
    }

    const data = (await res.json()) as Partial<VoiceParseResult> & { error?: string };
    if (!res.ok) {
      throw new Error(data.error || 'Kunne ikke tolke taleopptaket.');
    }

    return {
      transcript: (data.transcript || '').trim(),
      playerName: (data.playerName || '').trim(),
      artist: (data.artist || '').trim(),
      title: (data.title || '').trim(),
    };
  };

  const startRecording = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setVoiceError('Mikrofonopptak støttes ikke i denne nettleseren.');
      return;
    }

    try {
      setVoiceError(null);
      setTranscript('');
      setRecordingSec(0);

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
      streamRef.current = stream;

      const mimeType = pickSupportedMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        clearRecordingTimers();
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        setRecording(false);

        const actualMime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: actualMime });
        if (blob.size < 400) {
          setVoiceError('Opptaket ble for kort — hold eller snakk litt lenger.');
          return;
        }

        setProcessing(true);
        try {
          const audioBase64 = await blobToBase64(blob);
          const payload: SocketVoicePayload = {
            audioBase64,
            mimeType: actualMime,
            knownPlayers: knownPlayersRef.current,
            expectPlayerName: expectNameRef.current,
          };

          let data: SocketVoiceResult;
          if (transcribeFnRef.current) {
            try {
              data = await transcribeFnRef.current(payload);
            } catch (wsErr) {
              if (wsErr instanceof Error && wsErr.message === 'WS_NOT_CONNECTED') {
                data = await transcribeViaHttp(payload);
              } else {
                throw wsErr;
              }
            }
          } else {
            data = await transcribeViaHttp(payload);
          }

          const cleanTranscript = (data.transcript || '').trim();
          setTranscript(cleanTranscript);
          if (!cleanTranscript) {
            setVoiceError('Hørte ingen tydelig tale — prøv igjen nærmere mikrofonen.');
            return;
          }

          onResultRef.current({
            transcript: cleanTranscript,
            playerName: (data.playerName || '').trim(),
            artist: (data.artist || '').trim(),
            title: (data.title || '').trim(),
          });
        } catch (err) {
          setVoiceError(
            err instanceof Error
              ? err.message
              : 'Kunne ikke tolke taleopptaket akkurat nå.'
          );
        } finally {
          setProcessing(false);
        }
      };

      recorderRef.current = recorder;
      recorder.start(250);
      recordStartAtRef.current = Date.now();
      setRecording(true);

      clearRecordingTimers();
      timerIntervalRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - recordStartAtRef.current) / 1000);
        setRecordingSec(elapsed);
        if (elapsed >= MAX_VOICE_RECORDING_SEC) {
          if (recorderRef.current && recorderRef.current.state === 'recording') {
            recorderRef.current.stop();
          }
          clearRecordingTimers();
          setRecording(false);
        }
      }, 250);
    } catch {
      clearRecordingTimers();
      setVoiceError('Mikrofontilgang ble avslått. Tillat mikrofon i nettleseren.');
      setRecording(false);
    }
  }, [clearRecordingTimers]);

  const resetVoice = useCallback(() => {
    setTranscript('');
    setVoiceError(null);
    setRecordingSec(0);
  }, []);

  return {
    supported,
    recording,
    recordingSec,
    maxRecordingSec: MAX_VOICE_RECORDING_SEC,
    processing,
    transcript,
    voiceError,
    startRecording,
    stopRecording,
    clearVoiceError: () => setVoiceError(null),
    resetVoice,
  };
}
