import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Loader2, ZoomIn, ZoomOut } from 'lucide-react';
import Button from '../ui/EnhancedButton';
import { cropPicture, type Crop, type OpenPicture } from '../../services/avatarImage';

interface AvatarCropDialogProps {
  picture: OpenPicture;
  lang: 'en' | 'ar';
  onDone: (cropped: Blob) => void;
  onError: (error: unknown) => void;
  onCancel: () => void;
}

const MAX_ZOOM = 4;
/** How far one press of an arrow key moves the photo, as a part of the square. */
const KEY_STEP = 0.04;

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/**
 * Choosing the square of a photo that becomes the profile picture.
 *
 * The photo always covers the square, so there is no wrong position to leave it
 * in. It moves by dragging or with the arrow keys, and zooms with the slider, a
 * pinch, or the plus and minus keys. The circle marks what is left where
 * pictures are shown round.
 */
const AvatarCropDialog: React.FC<AvatarCropDialogProps> = ({ picture, lang, onDone, onError, onCancel }) => {
  const ar = lang === 'ar';
  const { width, height } = picture;
  const shortest = Math.min(width, height);

  /** How far in, and which point of the photo is in the middle of the square. */
  const [view, setView] = useState({ zoom: 1, x: width / 2, y: height / 2 });
  const [working, setWorking] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const squareRef = useRef<HTMLDivElement>(null);
  /** Every finger (or the mouse) on the square, by where it was last seen. */
  const touches = useRef(new Map<number, { x: number; y: number }>());

  /* Every change starts from the latest view and ends inside the photo, so fast
     dragging loses nothing, and zooming out near an edge slides it into place. */
  const change = (next: (v: typeof view) => typeof view) =>
    setView((v) => {
      const { zoom, x, y } = next(v);
      const z = clamp(zoom, 1, MAX_ZOOM);
      const half = shortest / z / 2;
      return { zoom: z, x: clamp(x, half, width - half), y: clamp(y, half, height - half) };
    });
  /** Move the photo by a part of the square: 1 is its whole width. */
  const moveBy = (dx: number, dy: number) =>
    change((v) => ({ ...v, x: v.x - (dx * shortest) / v.zoom, y: v.y - (dy * shortest) / v.zoom }));
  const zoomBy = (factor: number) => change((v) => ({ ...v, zoom: v.zoom * factor }));

  const crop: Crop = { x: view.x, y: view.y, side: shortest / view.zoom };

  /* Focus, Tab, Escape and scrolling, as in ConfirmHost and FeedbackDialog. */
  const cancel = useRef(onCancel);
  cancel.current = onCancel;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancel.current();
      if (e.key !== 'Tab' || !panelRef.current) return;
      const stops = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), [tabindex="0"]')
      );
      const [first, last] = [stops[0], stops[stops.length - 1]];
      const at = document.activeElement;
      if (e.shiftKey ? at === first || at === panelRef.current : at === last) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
      before?.focus?.();
    };
  }, []);

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const last = touches.current.get(e.pointerId);
    const box = squareRef.current?.clientWidth;
    if (!last || !box) return;
    const now = { x: e.clientX, y: e.clientY };
    const other = [...touches.current].find(([id]) => id !== e.pointerId)?.[1];
    touches.current.set(e.pointerId, now);
    if (other) {
      // Two fingers: how far apart they are sets the zoom.
      const apart = (p: { x: number; y: number }) => Math.hypot(p.x - other.x, p.y - other.y);
      zoomBy(apart(now) / Math.max(1, apart(last)));
    } else {
      moveBy((now.x - last.x) / box, (now.y - last.y) / box);
    }
  };
  const onPointerEnd = (e: React.PointerEvent) => void touches.current.delete(e.pointerId);

  const onSquareKey = (e: React.KeyboardEvent) => {
    const keys: Record<string, () => void> = {
      ArrowLeft: () => moveBy(-KEY_STEP, 0),
      ArrowRight: () => moveBy(KEY_STEP, 0),
      ArrowUp: () => moveBy(0, -KEY_STEP),
      ArrowDown: () => moveBy(0, KEY_STEP),
      '+': () => zoomBy(1.1),
      '=': () => zoomBy(1.1),
      '-': () => zoomBy(1 / 1.1),
    };
    if (!keys[e.key]) return;
    e.preventDefault();
    keys[e.key]();
  };

  const done = async () => {
    if (working) return;
    setWorking(true);
    try {
      onDone(await cropPicture(picture, crop));
    } catch (err) {
      onError(err);
    }
  };

  const percent = (n: number) => `${(n / crop.side) * 100}%`;

  /* In the body rather than in place: the profile card is animated, and a
     moving ancestor would hold a fixed dialog inside itself. Out here it needs
     its own direction, which also brings the Arabic font. */
  return createPortal(
    <div dir={ar ? 'rtl' : 'ltr'} className="fixed inset-0 z-[65] flex items-end justify-center sm:items-center sm:p-4">
      <div className="absolute inset-0 animate-fade-in bg-black/65 backdrop-blur-sm" onClick={onCancel} />
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="avatar-crop-title"
        className="custom-scrollbar relative max-h-[96dvh] w-full animate-modal-enter overflow-y-auto rounded-t-2xl border border-[#263248] bg-[#121a2a] p-5 shadow-2xl shadow-black/60 focus:outline-none sm:max-w-sm sm:rounded-2xl"
      >
        <h2 id="avatar-crop-title" className="text-base font-bold text-[#f3f6ff]">
          {ar ? 'اضبط صورتك' : 'Position your photo'}
        </h2>
        <p id="avatar-crop-hint" className="mt-1 text-xs leading-relaxed text-[#9aa5bf]">
          {ar
            ? 'اسحب الصورة أو استخدم مفاتيح الأسهم لتحريكها. تظهر في بعض الأماكن داخل الدائرة.'
            : 'Drag the photo or use the arrow keys to move it. In some places it shows inside the circle.'}
        </p>

        <div
          ref={squareRef}
          tabIndex={0}
          role="application"
          aria-label={ar ? 'موضع الصورة' : 'Photo position'}
          aria-describedby="avatar-crop-hint"
          onKeyDown={onSquareKey}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          className="relative mx-auto mt-4 aspect-square w-full max-w-[min(20rem,52dvh)] cursor-grab touch-none select-none overflow-hidden rounded-xl bg-[#0b1220] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00a859] active:cursor-grabbing"
        >
          <img
            src={picture.url}
            alt=""
            draggable={false}
            className="pointer-events-none absolute max-w-none"
            style={{
              width: percent(width),
              height: percent(height),
              left: percent(crop.side / 2 - crop.x),
              top: percent(crop.side / 2 - crop.y),
            }}
          />
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-full border border-white/70 shadow-[0_0_0_999px_rgba(5,9,16,0.45)]"
          />
        </div>

        <div className="mx-auto mt-4 flex max-w-[20rem] items-center gap-3 text-[#8592ad]">
          <ZoomOut size={16} aria-hidden className="flex-shrink-0" />
          <input
            type="range"
            min={1}
            max={MAX_ZOOM}
            step={0.01}
            value={view.zoom}
            onChange={(e) => change((v) => ({ ...v, zoom: Number(e.target.value) }))}
            aria-label={ar ? 'التكبير' : 'Zoom'}
            className="h-6 w-full min-w-0 cursor-pointer accent-[#00a859] touch:h-11"
          />
          <ZoomIn size={16} aria-hidden className="flex-shrink-0" />
        </div>

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onCancel} disabled={working}>
            {ar ? 'إلغاء' : 'Cancel'}
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => void done()}
            disabled={working}
            leftIcon={working ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
          >
            {ar ? 'استخدم هذه الصورة' : 'Use this photo'}
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default AvatarCropDialog;
