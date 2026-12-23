import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ImagePlus, Loader2, AlertTriangle, Trash2, Layers, Code2 } from 'lucide-react';
import { api } from '../../services/api';
import { coverImageSrc, isSvgCover } from '../../data/fundamentalsData';
import { labelCls, useTr } from './module-editor/fields';
import { btnQuiet, btnSecond } from './studio/ui';

interface CoverImageUploaderProps {
  value: string;
  onChange: (cover: string) => void;
  /** Accent color used for the empty-state preview tint. */
  accent?: string;
  /** Field label (defaults to "Cover"). */
  label?: string;
  /** Where the cover appears, e.g. "module tile" (used in the helper line). */
  shownOn?: string;
}

type Tr = (en: string, ar: string) => string;

/** Validate pasted/uploaded SVG markup (rendered sandboxed, but keep it sane). */
function validateSvg(svg: string, tr: Tr): string | null {
  if (!svg.startsWith('<svg') || !svg.includes('</svg>')) {
    return tr("That isn't SVG. It starts with <svg and ends with </svg>.", 'هذه ليست شيفرة SVG. تبدأ بـ <svg وتنتهي بـ </svg>.');
  }
  if (svg.length > 200_000) {
    return tr('This SVG is over 200 KB. Simplify it or use a smaller one.', 'حجم ملف SVG يتجاوز 200 كيلوبايت. بسّطه أو استخدم ملفًا أصغر.');
  }
  return null;
}

/**
 * Square cover picker for modules. Accepts either a raster image (uploaded to
 * `/uploads` — PNG/JPEG/WebP/GIF, 2 MB — storing the returned URL) or raw SVG
 * (uploaded `.svg` file or pasted markup, stored verbatim). SVG is rendered as
 * a sandboxed data-URI image everywhere via `coverImageSrc()`, so pasted markup
 * can't execute scripts. The preview mirrors the live module tile.
 */
const CoverImageUploader: React.FC<CoverImageUploaderProps> = ({
  value,
  onChange,
  accent = '#34d399',
  label,
  shownOn,
}) => {
  const tr = useTr();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPaste, setShowPaste] = useState(false);
  const [draft, setDraft] = useState(isSvgCover(value) ? value : '');

  const isSvg = isSvgCover(value);

  // Reflect external SVG changes back into the textarea draft.
  useEffect(() => {
    if (isSvgCover(value)) setDraft(value);
  }, [value]);

  const commitSvg = useCallback(
    (raw: string) => {
      setDraft(raw);
      const svg = raw.trim();
      if (svg === '') {
        setError(null);
        onChange('');
        return;
      }
      const err = validateSvg(svg, tr);
      if (err) {
        setError(err); // keep the draft visible, don't push invalid markup up
        return;
      }
      setError(null);
      onChange(svg);
    },
    [onChange, tr]
  );

  const handleFile = useCallback(
    async (file: File) => {
      setError(null);
      const isSvgFile = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);

      if (isSvgFile) {
        try {
          const text = await file.text();
          setShowPaste(true);
          commitSvg(text);
        } catch {
          setError(tr("That file couldn't be read.", 'تعذّرت قراءة الملف.'));
        }
        return;
      }

      // Raster → upload to the server, store the URL.
      setUploading(true);
      try {
        const { url } = await api.upload<{ url: string }>('/uploads', 'image', file);
        setDraft('');
        setShowPaste(false);
        onChange(url);
      } catch (err) {
        setError(err instanceof Error ? err.message : tr("The image couldn't be uploaded.", 'تعذّر رفع الصورة.'));
      } finally {
        setUploading(false);
      }
    },
    [commitSvg, onChange, tr]
  );

  const remove = () => {
    setDraft('');
    setShowPaste(false);
    setError(null);
    onChange('');
  };

  return (
    <div>
      <p className={`${labelCls} mb-1.5`}>{label ?? tr('Cover', 'الغلاف')}</p>
      <div className="flex flex-wrap items-center gap-4">
        {/* Square preview — matches the module tile */}
        <div
          className="relative h-24 w-24 flex-shrink-0 overflow-hidden rounded-xl border border-[#263248]"
          style={value ? undefined : { background: `linear-gradient(150deg, ${accent}33 0%, #0d1117 70%)` }}
        >
          {value ? (
            <img src={coverImageSrc(value)} alt={tr('The cover', 'الغلاف')} className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <Layers size={22} style={{ color: accent }} className="opacity-50" />
            </div>
          )}
          {isSvg && (
            <span className="absolute bottom-1 end-1 rounded bg-black/60 px-1.5 py-0.5 text-[12px] font-bold text-[#9fef00] backdrop-blur-sm">
              SVG
            </span>
          )}
        </div>

        <div className="flex min-w-0 flex-1 basis-56 flex-col justify-center gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
              className={btnSecond}
            >
              {uploading ? <Loader2 size={15} aria-hidden className="animate-spin" /> : <ImagePlus size={15} aria-hidden />}
              {uploading ? tr('Uploading', 'جارٍ الرفع') : value ? tr('Replace', 'استبدال') : tr('Upload a cover', 'رفع غلاف')}
            </button>
            <button
              type="button"
              onClick={() => setShowPaste((s) => !s)}
              aria-expanded={showPaste}
              className={btnQuiet}
            >
              <Code2 size={15} aria-hidden /> {tr('Paste SVG', 'لصق SVG')}
            </button>
            {value && !uploading && (
              <button
                type="button"
                onClick={remove}
                className={`${btnQuiet} hover:!text-[#ff9a9a]`}
              >
                <Trash2 size={15} aria-hidden /> {tr('Remove', 'إزالة')}
              </button>
            )}
          </div>
          <p className="text-[13px] leading-relaxed text-[#8592ad]">
            {tr('PNG, JPEG, WebP or GIF up to 2 MB, or SVG up to 200 KB.', 'PNG أو JPEG أو WebP أو GIF حتى 2 ميغابايت، أو SVG حتى 200 كيلوبايت.')}
            {shownOn && ` ${tr(`Shown on ${shownOn}.`, `يظهر على ${shownOn}.`)}`}
          </p>
          {error && (
            <p role="alert" className="flex items-center gap-1.5 text-[13px] text-red-400">
              <AlertTriangle size={14} aria-hidden className="flex-shrink-0" /> {error}
            </p>
          )}
        </div>
      </div>

      {showPaste && (
        <textarea
          value={draft}
          onChange={(e) => commitSvg(e.target.value)}
          aria-label={tr('SVG code', 'شيفرة SVG')}
          placeholder="<svg viewBox='0 0 800 800'>...</svg>"
          rows={4}
          spellCheck={false}
          className="mt-3 w-full bg-[#0a0f18] border border-[#263248] rounded-lg px-3 py-2 text-xs text-[#d2d7e3] font-mono focus:outline-none focus:border-[#00a859]/50 transition-colors"
          dir="ltr"
        />
      )}

      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,.svg"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleFile(f);
          e.target.value = '';
        }}
      />
    </div>
  );
};

export default CoverImageUploader;
