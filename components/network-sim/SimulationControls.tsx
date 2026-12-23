import React from 'react';
import { SkipBack, SkipForward, Play, Pause, RotateCcw, Repeat, XCircle } from 'lucide-react';

export type PacketChip = {
  index: number;
  label: string;
  color: string;
  dropped: boolean;
  /** In the air right now. */
  active: boolean;
};

interface SimulationControlsProps {
  /** Too narrow for the step markers to share a row with the buttons. */
  compact: boolean;
  currentStep: number;
  totalSteps: number;
  isPlaying: boolean;
  /** How far autoplay is through this step, 0 to 1. */
  progress: number;
  stepTitle: string;
  stepDescription: string;
  /** Titles of every step, for the step markers. */
  stepTitles: string[];
  packets: PacketChip[];
  openPacket: number | null;
  /** Language of the step text, so an Arabic step reads right to left. */
  lang?: 'en' | 'ar';
  onPrevious: () => void;
  onNext: () => void;
  onTogglePlay: () => void;
  onReset: () => void;
  onReplay: () => void;
  onGoTo: (step: number) => void;
  onOpenPacket: (index: number) => void;
}

const iconButton =
  'inline-flex items-center justify-center p-2 rounded-lg text-[#8592ad] hover:text-[#d2d7e3] hover:bg-[#1a2332] transition-colors disabled:opacity-30 disabled:cursor-not-allowed touch:min-h-tap touch:min-w-tap';

const SimulationControls: React.FC<SimulationControlsProps> = ({
  compact,
  currentStep,
  totalSteps,
  isPlaying,
  progress,
  stepTitle,
  stepDescription,
  stepTitles,
  packets,
  openPacket,
  lang = 'en',
  onPrevious,
  onNext,
  onTogglePlay,
  onReset,
  onReplay,
  onGoTo,
  onOpenPacket,
}) => {
  const ar = lang === 'ar';
  const isFirst = currentStep <= 0;
  const isLast = currentStep >= totalSteps - 1;
  const label = {
    reset: ar ? 'العودة إلى البداية' : 'Back to the start',
    previous: ar ? 'الخطوة السابقة' : 'Previous step',
    play: ar ? 'تشغيل' : 'Play',
    pause: ar ? 'إيقاف مؤقت' : 'Pause',
    next: ar ? 'الخطوة التالية' : 'Next step',
    replay: ar ? 'أعد هذه الخطوة' : 'Replay step',
  };

  /* Step markers: how far along, and a way straight to any step */
  const markers = (
    <div className="flex min-w-0 flex-wrap items-center px-0.5" dir="ltr">
      {Array.from({ length: totalSteps }).map((_, i) => {
        const here = i === currentStep;
        const text = ar ? `الخطوة ${i + 1}` : `Step ${i + 1}`;
        const name = stepTitles[i] && stepTitles[i] !== text ? `${text}: ${stepTitles[i]}` : text;
        return (
          <button
            key={i}
            type="button"
            onClick={() => onGoTo(i)}
            aria-label={name}
            aria-current={here ? 'step' : undefined}
            title={name}
            className="group flex h-6 items-center px-0.5"
          >
            <span
              className={`relative block h-1.5 overflow-hidden rounded-full transition-all duration-300 ${
                here
                  ? isPlaying
                    ? 'w-8 bg-[#00a859]/35'
                    : 'w-8 bg-[#00a859]'
                  : i < currentStep
                    ? 'w-4 bg-[#00a859]/45 group-hover:bg-[#00a859]/80'
                    : 'w-4 bg-[#2c3a54] group-hover:bg-[#4d5a73]'
              }`}
            >
              {here && isPlaying && (
                <span
                  className="absolute inset-y-0 left-0 rounded-full bg-[#00a859]"
                  style={{ width: `${Math.round(progress * 100)}%` }}
                />
              )}
            </span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="flex min-h-0 flex-col gap-2.5">
      {/* Step info. Its direction follows the content, not the diagram: a
          topology is read left to right in any language, an Arabic sentence
          under it is not. */}
      <div
        className="custom-scrollbar min-h-[4.25rem] flex-1 overflow-y-auto px-1"
        dir={ar ? 'rtl' : 'ltr'}
      >
        <div aria-live="polite">
          <span className="mb-1 block text-[11px] font-bold uppercase tracking-[0.1em] text-[#8592ad]">
            {ar ? `الخطوة ${currentStep + 1} من ${totalSteps}` : `Step ${currentStep + 1} of ${totalSteps}`}
          </span>
          <h4 className="text-[15px] font-semibold leading-snug text-[#f3f6ff]">{stepTitle}</h4>
          <p className="mt-1 text-[13px] leading-relaxed text-[#aab4c8]">{stepDescription}</p>
        </div>
      </div>

      {/* The step's packets, each a way into its details. A moving capsule is
          hard to click and impossible to reach by keyboard. */}
      {packets.length > 0 && (
        <div
          className="custom-scrollbar flex max-h-[4.25rem] flex-shrink-0 flex-wrap gap-1.5 overflow-y-auto px-1"
          dir={ar ? 'rtl' : 'ltr'}
          role="group"
          aria-label={ar ? 'حزم هذه الخطوة' : 'Packets in this step'}
        >
          {packets.map((p) => (
            <button
              key={p.index}
              type="button"
              onClick={() => onOpenPacket(p.index)}
              aria-pressed={openPacket === p.index}
              title={ar ? 'عرض التفاصيل' : 'Show details'}
              className={`inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors touch:min-h-tap ${
                openPacket === p.index
                  ? 'border-[#d2d7e3] bg-[#1a2332] text-[#f3f6ff]'
                  : p.active
                    ? 'border-[#4d5a73] bg-[#1a2332] text-[#f3f6ff]'
                    : 'border-[#263248] bg-[#0e1522] text-[#aab4c8] hover:border-[#4d5a73] hover:text-[#f3f6ff]'
              }`}
            >
              <span className="h-2 w-2 flex-shrink-0 rounded-full" style={{ background: p.color }} aria-hidden />
              <bdi className="truncate">{p.label}</bdi>
              {p.dropped && <XCircle size={11} className="flex-shrink-0 text-[#f87171]" aria-label={ar ? 'أُسقطت' : 'dropped'} />}
            </button>
          ))}
        </div>
      )}

      {compact && markers}

      {/* Buttons */}
      <div className="flex flex-shrink-0 items-center gap-2" dir="ltr">
        <button type="button" onClick={onReset} disabled={isFirst && !isPlaying} className={iconButton} title={label.reset} aria-label={label.reset}>
          <RotateCcw size={16} />
        </button>
        <button type="button" onClick={onPrevious} disabled={isFirst} className={iconButton} title={label.previous} aria-label={label.previous}>
          <SkipBack size={16} />
        </button>
        <button
          type="button"
          onClick={onTogglePlay}
          disabled={totalSteps === 0}
          className={`inline-flex items-center justify-center p-2.5 rounded-lg transition-all touch:min-h-tap touch:min-w-tap ${
            isPlaying
              ? 'bg-[#00a859]/15 text-[#00a859] border border-[#00a859]/30'
              : 'bg-[#1a2332] text-[#d2d7e3] border border-[#263248] hover:border-[#00a859]/30 hover:text-[#00a859]'
          } disabled:opacity-30 disabled:cursor-not-allowed`}
          title={isPlaying ? label.pause : label.play}
          aria-label={isPlaying ? label.pause : label.play}
        >
          {isPlaying ? <Pause size={16} /> : <Play size={16} />}
        </button>
        <button type="button" onClick={onNext} disabled={isLast} className={iconButton} title={label.next} aria-label={label.next}>
          <SkipForward size={16} />
        </button>
        {!compact && markers}
        {packets.length > 0 && (
          <button
            type="button"
            onClick={onReplay}
            className="ml-auto inline-flex flex-shrink-0 items-center gap-1.5 rounded-lg border border-[#263248] px-2.5 py-2 text-[11px] font-semibold text-[#9aa5bf] transition-colors hover:border-[#4d5a73] hover:text-[#f3f6ff] touch:min-h-tap"
          >
            <Repeat size={13} aria-hidden /> {label.replay}
          </button>
        )}
      </div>
    </div>
  );
};

export default SimulationControls;
