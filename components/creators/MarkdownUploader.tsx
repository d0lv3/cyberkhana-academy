import React, { useCallback, useRef, useState } from 'react';
import { Upload, ImagePlus, Loader2, AlertTriangle, Shapes } from 'lucide-react';
import { api } from '../../services/api';
import { confirmDialog } from '../ui/ConfirmHost';
import { useLang } from '../../contexts/LangContext';

interface MarkdownUploaderProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  dir?: 'ltr' | 'rtl';
}

const MarkdownUploader: React.FC<MarkdownUploaderProps> = ({
  value,
  onChange,
  placeholder = 'Write your markdown content here...',
  dir = 'ltr',
}) => {
  const { isArabic } = useLang();
  const [isDragging, setIsDragging] = useState(false);
  const [imageUploading, setImageUploading] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const svgInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  /** Drop a markdown snippet in at the caret, or on the end when there is none. */
  const insertSnippet = useCallback(
    (snippet: string) => {
      const textarea = textareaRef.current;
      if (textarea) {
        const start = textarea.selectionStart ?? value.length;
        const end = textarea.selectionEnd ?? value.length;
        const before = value.slice(0, start);
        const after = value.slice(end);
        const pad = before && !before.endsWith('\n') ? '\n\n' : '';
        onChange(`${before}${pad}${snippet}\n${after}`);
      } else {
        onChange(`${value}${value && !value.endsWith('\n') ? '\n\n' : ''}${snippet}\n`);
      }
    },
    [onChange, value]
  );

  /** Upload a raster image to the server and insert markdown at the caret. */
  const handleImageFile = useCallback(
    async (file: File) => {
      setImageError(null);
      setImageUploading(true);
      try {
        const { url } = await api.upload<{ url: string }>('/uploads', 'image', file);
        insertSnippet(`![${file.name.replace(/\.[^.]+$/, '')}](${url})`);
      } catch (err) {
        setImageError(err instanceof Error ? err.message : isArabic ? 'تعذر رفع الصورة.' : 'Image upload failed');
      } finally {
        setImageUploading(false);
      }
    },
    [insertSnippet, isArabic]
  );

  /* ── SVG ──
   * Not uploaded. The image endpoint refuses SVG on purpose: a file served as
   * image/svg+xml from our own origin can carry a script and run it there. So
   * the markup is read in the browser and embedded as a data: image instead,
   * which is what cover art already does. An SVG loaded through <img> is drawn
   * but never executed, whatever is inside it.
   *
   * The whole picture then lives in the lesson body, so it is held to a size a
   * body can carry. Parentheses are percent-encoded on top of the usual
   * escaping, because one of them would close the markdown link early and
   * transform(...) and rgb(...) are everywhere in exported SVG.
   */
  const handleSvgFile = useCallback(
    async (file: File) => {
      setImageError(null);
      try {
        const markup = (await file.text()).trim();
        if (!markup.startsWith('<svg') || !markup.includes('</svg>')) {
          setImageError(isArabic ? 'الملف ليس بصيغة SVG صحيحة؛ يجب أن يبدأ بـ <svg> ويُغلق بوسم </svg>.' : 'That file does not look like SVG (it must start with <svg> and close).');
          return;
        }
        if (markup.length > 64 * 1024) {
          setImageError(isArabic ? 'ملف SVG كبير جدًا (الحد الأقصى 64 كيلوبايت). بسّطه أو صدّره بصيغة PNG.' : 'That SVG is too large (max 64 KB). Simplify it, or export it as a PNG.');
          return;
        }
        const encoded = encodeURIComponent(markup).replace(/\(/g, '%28').replace(/\)/g, '%29');
        insertSnippet(`![${file.name.replace(/\.[^.]+$/, '')}](data:image/svg+xml,${encoded})`);
      } catch {
        setImageError(isArabic ? 'تعذرت قراءة الملف.' : 'Could not read that file.');
      }
    },
    [insertSnippet, isArabic]
  );

  /** A text file becomes the text. What is already written is not lost to a
   *  file dropped by mistake: replacing it is asked about first. */
  const handleFile = useCallback(
    async (file: File) => {
      setImageError(null);
      if (!/\.(md|markdown|txt)$/i.test(file.name)) {
        setImageError(isArabic ? 'اختر ملف .md أو .txt.' : 'Choose a .md or .txt file.');
        return;
      }
      try {
        const text = await file.text();
        if (
          value.trim() &&
          value !== text &&
          !(await confirmDialog({
            title: isArabic ? 'استبدال النص المكتوب؟' : 'Replace what is written?',
            message: isArabic
              ? `سيحل محتوى ${file.name} محل النص الحالي كله.`
              : `Everything in ${file.name} takes the place of the text here now.`,
            confirmLabel: isArabic ? 'استبدال' : 'Replace',
            cancelLabel: isArabic ? 'إلغاء' : 'Cancel',
            tone: 'default',
          }))
        )
          return;
        onChange(text);
      } catch {
        setImageError(isArabic ? 'تعذرت قراءة الملف.' : 'Could not read that file.');
      }
    },
    [onChange, value, isArabic]
  );

  /** Whatever is dropped goes where the button for it would have put it. */
  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      setIsDragging(false);
      const file = e.dataTransfer.files[0];
      if (!file) return;
      e.preventDefault();
      if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)) void handleSvgFile(file);
      else if (file.type.startsWith('image/')) void handleImageFile(file);
      else void handleFile(file);
    },
    [handleFile, handleImageFile, handleSvgFile]
  );

  const handleDragOver = useCallback((e: React.DragEvent) => {
    // Text being moved about inside the box is the browser's to handle.
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback(() => {
    setIsDragging(false);
  }, []);

  const handleFileInput = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) void handleFile(file);
      e.target.value = '';
    },
    [handleFile]
  );

  const tool =
    'inline-flex min-h-[40px] touch:min-h-tap items-center gap-2 rounded-[10px] border border-[#263248] px-3 text-[13px] font-semibold text-[#b4bcd0] outline-none transition-colors hover:border-[#354562] hover:bg-[#182235] hover:text-[#f3f6ff] focus-visible:ring-2 focus-visible:ring-[#00a859] disabled:opacity-50';

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className={tool}
          title={isArabic ? 'استخدم نص ملف .md أو .txt' : 'Use the text of a .md or .txt file'}
        >
          <Upload size={15} aria-hidden /> {isArabic ? 'رفع ملف' : 'Upload a file'}
        </button>
        <input ref={fileInputRef} type="file" accept=".md,.markdown,.txt" onChange={handleFileInput} className="hidden" />

        {/* Two ways to put a picture in a lesson, because the two need
            different handling end to end: a photo or screenshot is uploaded
            and linked, while a diagram drawn as SVG is embedded inline and
            never leaves the browser. The author picks whichever their picture
            actually is. */}
        <button
          type="button"
          disabled={imageUploading}
          onClick={() => imageInputRef.current?.click()}
          className={tool}
          title={isArabic ? 'ارفع صورة بصيغة PNG أو JPEG أو WebP أو GIF، بحد أقصى 2 ميغابايت' : 'Upload an image (PNG, JPEG, WebP, GIF, max 2 MB)'}
        >
          {imageUploading ? <Loader2 size={15} aria-hidden className="animate-spin" /> : <ImagePlus size={15} aria-hidden />}
          {imageUploading ? (isArabic ? 'جارٍ الرفع' : 'Uploading') : isArabic ? 'إدراج صورة' : 'Insert image'}
        </button>
        <input
          ref={imageInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleImageFile(f);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          onClick={() => svgInputRef.current?.click()}
          className={tool}
          title={isArabic ? 'أدرج مخطط SVG بحد أقصى 64 كيلوبايت داخل الدرس؛ لن يُرفع الملف.' : 'Embed an SVG diagram (max 64 KB). Stays inside the lesson, nothing is uploaded.'}
        >
          <Shapes size={15} aria-hidden /> {isArabic ? 'إدراج SVG' : 'Insert SVG'}
        </button>
        <input
          ref={svgInputRef}
          type="file"
          accept=".svg,image/svg+xml"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleSvgFile(f);
            e.target.value = '';
          }}
        />
      </div>

      {imageError && (
        <p role="alert" className="flex items-center gap-1.5 text-[13px] text-red-400">
          <AlertTriangle size={14} aria-hidden className="flex-shrink-0" /> {imageError}
        </p>
      )}

      <textarea
        ref={textareaRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        placeholder={isArabic && placeholder === 'Write your markdown content here...' ? 'اكتب محتوى Markdown هنا' : placeholder}
        aria-label={dir === 'rtl' ? 'محتوى الدرس بالعربية' : 'Lesson markdown content'}
        className={`w-full min-h-[340px] rounded-[10px] border bg-[#0a0f18] px-4 py-3.5 text-sm text-[#d2d7e3] ${dir === 'rtl' ? 'font-sans leading-7' : 'font-mono leading-relaxed'} resize-y focus:outline-none transition-colors placeholder:text-[#7c8aa6] custom-scrollbar ${
          isDragging ? 'border-[#00a859] bg-[#0b1a17]' : 'border-[#263248] focus:border-[#00a859]/60'
        }`}
        spellCheck={false}
        dir={dir}
      />
    </div>
  );
};

export default MarkdownUploader;
