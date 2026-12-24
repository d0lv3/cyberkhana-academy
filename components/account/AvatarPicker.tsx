import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, ImageUp, Loader2, Trash2, UserRound } from 'lucide-react';
import Avatar from '../ui/Avatar';
import CyberAvatar, { AVATAR_PRESETS, avatarValue } from '../ui/CyberAvatar';
import AvatarCropDialog from './AvatarCropDialog';
import {
  MAX_PICKED_MB,
  PICTURE_TYPES,
  isUploadedPicture,
  openPicture,
  pictureProblem,
  type OpenPicture,
} from '../../services/avatarImage';

interface AvatarPickerProps {
  /** Current selection: `avatar:<id>`, a photo URL, or '' for none. */
  value: string;
  onChange: (value: string) => void;
  /** Google's photo, if this account has one. Enables "use my photo". */
  googlePhotoUrl?: string;
  /** The member's own picture: the one just cropped, or the one they uploaded
   *  before. Absent when there is neither. */
  uploadedUrl?: string;
  /** A photo was picked and cropped. The form uploads it on Save. */
  onPhoto: (cropped: Blob) => void;
  displayName: string;
  lang: 'en' | 'ar';
}

/**
 * Picture chooser for the profile editor.
 *
 * Every option is a tile in one grid — the photo sits alongside the built-ins
 * rather than behind a separate button, because "use my Google photo" and "use
 * the ghost one" are the same decision and belong in the same place. Uploading
 * and removing are not tiles: they are things to do, not pictures to pick, so
 * they read as labelled controls next to the preview.
 *
 * Selection only lifts state; the editor persists it on Save, so Cancel puts
 * the old picture back like every other field on the form.
 */
const AvatarPicker: React.FC<AvatarPickerProps> = ({
  value,
  onChange,
  googlePhotoUrl,
  uploadedUrl,
  onPhoto,
  displayName,
  lang,
}) => {
  const ar = lang === 'ar';
  const hasPhoto = Boolean(googlePhotoUrl);
  const photoSelected = Boolean(googlePhotoUrl) && value === googlePhotoUrl;
  const uploadSelected = Boolean(uploadedUrl) && value === uploadedUrl;

  const fileRef = useRef<HTMLInputElement>(null);
  const [opening, setOpening] = useState(false);
  /** The photo being cropped, while its dialog is open. */
  const [picked, setPicked] = useState<OpenPicture | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);

  useEffect(() => () => { if (picked) URL.revokeObjectURL(picked.url); }, [picked]);

  const refuse = (err: unknown) => {
    setPicked(null);
    setPickError(pictureProblem(err)[lang]);
  };
  const pick = async (file: File) => {
    setPickError(null);
    setOpening(true);
    try {
      setPicked(await openPicture(file));
    } catch (err) {
      refuse(err);
    } finally {
      setOpening(false);
    }
  };
  /* Taking an upload down goes back to what was there without it: the Google
     photo, or else the initial. */
  const remove = () => {
    setPickError(null);
    onChange(uploadSelected ? googlePhotoUrl ?? '' : '');
  };

  const tileClass = (active: boolean) =>
    `group relative aspect-square overflow-hidden rounded-xl border transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00a859]/50 ${
      active
        ? 'border-[#00a859] ring-2 ring-[#00a859]/30'
        : 'border-[#263248] hover:border-[#3d4a63] hover:-translate-y-0.5'
    }`;

  const Tick = () => (
    <span className="absolute end-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#00a859] text-white shadow">
      <Check size={11} strokeWidth={3} />
    </span>
  );

  return (
    <div className="space-y-4">
      {/* Preview, upload and remove, kept out of the grid */}
      <div className="grid grid-cols-[4rem_minmax(0,1fr)] items-center gap-4 sm:grid-cols-[4rem_minmax(0,1fr)_auto]">
        <Avatar
          avatarUrl={value}
          name={displayName}
          className="w-16 h-16 rounded-2xl"
          initialClassName="text-2xl"
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-[#f3f6ff]">
            {ar ? 'صورتك' : 'Your picture'}
          </p>
          <p className="mt-0.5 text-xs text-[#8592ad]">
            {ar
              ? 'تظهر في ملفك الشخصي ولوحة المتصدرين.'
              : 'Shown on your profile and the leaderboard.'}
          </p>
          <p id="avatar-upload-hint" className="mt-0.5 text-xs text-[#8592ad]">
            {ar
              ? `ارفع صورة JPEG أو PNG أو WebP لا تتجاوز ${MAX_PICKED_MB} ميغابايت.`
              : `Upload a JPEG, PNG or WebP photo, up to ${MAX_PICKED_MB} MB.`}
          </p>
        </div>
        <div className="col-span-2 flex flex-wrap gap-2 sm:col-span-1 sm:justify-end">
          <button
            type="button"
            /* Not `disabled` while a photo opens: that would drop the focus the
               crop dialog hands back when it closes. */
            onClick={() => !opening && fileRef.current?.click()}
            aria-busy={opening}
            aria-describedby="avatar-upload-hint"
            className="inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#00a859]/50 bg-[#00a859]/10 px-2.5 py-1.5 touch:min-h-tap text-xs font-semibold text-[#d2d7e3] transition-colors hover:border-[#00a859] hover:text-[#f3f6ff] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00a859]/50 sm:flex-none"
          >
            {opening ? <Loader2 size={13} className="animate-spin" /> : <ImageUp size={13} />}
            {uploadedUrl ? (ar ? 'تغيير الصورة' : 'Change photo') : ar ? 'رفع صورة' : 'Upload a photo'}
          </button>
          {value !== '' && (
            <button
              type="button"
              onClick={remove}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#263248] px-2.5 py-1.5 touch:min-h-tap text-xs font-semibold text-[#8592ad] transition-colors hover:border-red-400/45 hover:text-red-400 sm:flex-none"
            >
              <Trash2 size={13} /> {ar ? 'إزالة' : 'Remove'}
            </button>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept={PICTURE_TYPES}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            // Cleared, so picking the same file again is still a change.
            e.target.value = '';
            if (file) void pick(file);
          }}
        />
      </div>

      {pickError && (
        <p role="alert" className="flex items-start gap-1.5 text-xs text-[#ff6b6b]">
          <AlertCircle size={13} className="mt-px flex-shrink-0" /> {pickError}
        </p>
      )}
      {isUploadedPicture(uploadedUrl) && !uploadSelected && (
        <p role="status" className="text-xs text-[#f3a43a]">
          {ar ? 'عند الحفظ تُحذف الصورة التي رفعتها.' : 'Saving will delete the photo you uploaded.'}
        </p>
      )}

      {picked && (
        <AvatarCropDialog
          picture={picked}
          lang={lang}
          onDone={(cropped) => {
            setPicked(null);
            onPhoto(cropped);
          }}
          onError={refuse}
          onCancel={() => setPicked(null)}
        />
      )}

      {/* Every choice, in one grid */}
      <div className="grid grid-cols-4 gap-2.5 sm:grid-cols-6 lg:grid-cols-7">
        {/* No picture — the initial, drawn the way it will actually appear */}
        <button
          type="button"
          onClick={() => onChange('')}
          aria-pressed={value === ''}
          title={ar ? 'بدون صورة' : 'No picture'}
          className={tileClass(value === '')}
        >
          <span className="flex h-full w-full items-center justify-center bg-[#0b1220] text-2xl font-black text-[#9fef00]">
            {(displayName || 'U').charAt(0).toUpperCase()}
          </span>
          {value === '' && <Tick />}
        </button>

        {/* Their own picture, when they have uploaded one */}
        {uploadedUrl && (
          <button
            type="button"
            onClick={() => onChange(uploadedUrl)}
            aria-pressed={uploadSelected}
            title={ar ? 'الصورة التي رفعتها' : 'The photo you uploaded'}
            className={tileClass(uploadSelected)}
          >
            <img
              src={uploadedUrl}
              alt={ar ? 'الصورة التي رفعتها' : 'The photo you uploaded'}
              className="h-full w-full object-cover"
            />
            {uploadSelected && <Tick />}
          </button>
        )}

        {/* Google's photo, when the account has one */}
        {hasPhoto && (
          <button
            type="button"
            onClick={() => onChange(googlePhotoUrl!)}
            aria-pressed={photoSelected}
            title={ar ? 'صورة Google' : 'Google photo'}
            className={tileClass(photoSelected)}
          >
            <img
              src={googlePhotoUrl}
              alt={ar ? 'صورة Google' : 'Google photo'}
              className="h-full w-full object-cover"
              referrerPolicy="no-referrer"
            />
            <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-black/65 py-0.5 text-[9px] font-bold uppercase tracking-wide text-[#d2d7e3] backdrop-blur-sm">
              <UserRound size={9} /> {ar ? 'صورتي' : 'Photo'}
            </span>
            {photoSelected && <Tick />}
          </button>
        )}

        {AVATAR_PRESETS.map((preset) => {
          const presetValue = avatarValue(preset.id);
          const active = value === presetValue;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onChange(presetValue)}
              aria-pressed={active}
              title={preset.label[lang]}
              className={tileClass(active)}
            >
              <CyberAvatar preset={preset} className="h-full w-full" />
              {active && <Tick />}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default AvatarPicker;
