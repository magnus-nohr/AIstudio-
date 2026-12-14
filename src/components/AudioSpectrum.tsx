import { useEffect, useRef } from 'react';
import { Disc3 } from 'lucide-react';
import { studioAudio } from '../utils/audioPlayer';

interface AudioSpectrumProps {
  isPlaying: boolean;
  artworkUrl?: string;
  revealed: boolean;
  label?: string;
}

const BAR_COUNT = 24;

export function AudioSpectrum({
  isPlaying,
  artworkUrl,
  revealed,
  label,
}: AudioSpectrumProps) {
  const barRefs = useRef<Array<HTMLDivElement | null>>([]);

  useEffect(() => {
    let rafId = 0;
    let tick = 0;

    const renderFrame = () => {
      tick += 0.08;
      const bars = studioAudio.getFrequencyBars(BAR_COUNT);
      const hasRealSignal = bars.some((v) => v > 0.11);

      for (let i = 0; i < BAR_COUNT; i++) {
        const el = barRefs.current[i];
        if (!el) continue;

        let level = bars[i];
        // Subtle organic idle wave when audio is actively playing in browsers without CORS analyser data
        if (isPlaying && !hasRealSignal) {
          const wave =
            0.28 +
            0.22 * Math.sin(tick * 2.4 + i * 0.55) +
            0.16 * Math.cos(tick * 1.7 - i * 0.35);
          level = Math.max(0.1, Math.min(0.95, wave));
        } else if (!isPlaying) {
          level = 0.08;
        }

        el.style.transform = `scaleY(${level.toFixed(3)})`;
      }

      if (isPlaying) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    renderFrame();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isPlaying]);

  return (
    <div className="flex flex-col items-center gap-6">
      <div className="relative flex items-center justify-center w-52 h-52 sm:w-60 sm:h-60">
        {/* Outer turntable platter ring */}
        <div className="absolute inset-0 rounded-full border border-white/15 bg-[#12151C] shadow-2xl" />

        {/* Spinning vinyl disc */}
        <div
          className={`relative w-44 h-44 sm:w-52 sm:h-52 rounded-full overflow-hidden border border-white/10 shadow-xl animate-vinyl-spin ${
            isPlaying ? '' : 'animate-vinyl-paused'
          }`}
        >
          <img
            src="/src/assets/images/magnus_vinyl_record_1797240964895.jpg"
            alt={label || 'Vinylplate'}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover opacity-90"
          />
          <div className="absolute inset-0 bg-gradient-to-tr from-black/50 via-transparent to-amber-500/10" />

          {/* Center label: artwork when revealed, studio amber emblem when hidden */}
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full overflow-hidden border-2 border-[#E59A2B]/80 bg-[#171A21] flex items-center justify-center shadow-lg">
              {revealed && artworkUrl ? (
                <img
                  src={artworkUrl}
                  alt={label || 'Albumomslag'}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <Disc3 className="w-9 h-9 text-[#E59A2B]" aria-hidden="true" />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 24-bar studio spectrum */}
      <div
        className="flex items-end justify-center gap-1.5 h-14 w-full max-w-sm px-2"
        aria-hidden="true"
      >
        {Array.from({ length: BAR_COUNT }).map((_, i) => (
          <div
            key={i}
            ref={(el) => {
              barRefs.current[i] = el;
            }}
            className="w-2 h-14 rounded-full bg-gradient-to-t from-[#E59A2B]/40 via-[#E59A2B] to-[#FCD34D] origin-bottom transition-transform duration-75"
            style={{ transform: 'scaleY(0.08)' }}
          />
        ))}
      </div>
    </div>
  );
}
