import { useCallback, useEffect, useRef, useState } from 'react';
import { parseSpokenAnswer } from '../utils/quizScoring';

interface SpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResult {
  isFinal: boolean;
  0: SpeechRecognitionAlternative;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResult>;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export function useSpeechRecognition(
  onParsedResult?: (parsed: { artist: string; title: string; raw: string }) => void
) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [speechError, setSpeechError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const callbackRef = useRef(onParsedResult);

  useEffect(() => {
    callbackRef.current = onParsedResult;
  }, [onParsedResult]);

  useEffect(() => {
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    setSupported(Boolean(w.SpeechRecognition || w.webkitSpeechRecognition));
    return () => {
      recognitionRef.current?.abort();
    };
  }, []);

  const stopListening = useCallback(() => {
    recognitionRef.current?.stop();
    setListening(false);
  }, []);

  const startListening = useCallback((lang: 'nb-NO' | 'en-US' = 'nb-NO') => {
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      setSpeechError('Nettleseren støtter ikke talegjenkjenning. Skriv svaret i feltene.');
      return;
    }

    try {
      recognitionRef.current?.abort();
      const rec = new SpeechRec();
      rec.lang = lang;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.continuous = false;

      rec.onresult = (ev) => {
        let fullText = '';
        let isFinal = false;
        for (let i = 0; i < ev.results.length; i++) {
          fullText += ev.results[i][0].transcript;
          if (ev.results[i].isFinal) isFinal = true;
        }
        setTranscript(fullText.trim());
        if (isFinal && fullText.trim()) {
          const parsed = parseSpokenAnswer(fullText.trim());
          callbackRef.current?.({
            artist: parsed.artist,
            title: parsed.title,
            raw: fullText.trim(),
          });
        }
      };

      rec.onerror = (ev) => {
        if (ev.error === 'not-allowed') {
          setSpeechError('Mikrofontilgang ble avslått. Tillat mikrofon eller skriv svaret.');
        } else if (ev.error !== 'aborted') {
          setSpeechError('Kunne ikke fange opp tale — prøv igjen eller skriv inn.');
        }
        setListening(false);
      };

      rec.onend = () => {
        setListening(false);
      };

      recognitionRef.current = rec;
      setSpeechError(null);
      setTranscript('');
      setListening(true);
      rec.start();
    } catch {
      setSpeechError('Kunne ikke starte mikrofonen.');
      setListening(false);
    }
  }, []);

  return {
    supported,
    listening,
    transcript,
    speechError,
    startListening,
    stopListening,
    setTranscript,
  };
}
