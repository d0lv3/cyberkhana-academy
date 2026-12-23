import React, { useId } from 'react';
import { parseYouTubeId, toYouTubeId } from '../../../services/youtube';
import { fieldCls, labelCls, useTr } from './fields';

export interface LessonVideoValue {
  /** YouTube video id. Empty for a lesson without a video. */
  videoId?: string;
  /** The video's length in minutes, which its XP is timed from. */
  videoMinutes?: number;
}

/**
 * The video of one lesson: its YouTube id and, once there is one, its length.
 * A link can be pasted in its place, and is cut down to the id: at once when it
 * is pasted, and on leaving the field when it was typed.
 * Shared by the module editor and the programming concept editor, so a video is
 * added, worded and counted the same way in both. Sits in a `space-y-4` column.
 */
const VideoFields: React.FC<{
  value: LessonVideoValue;
  onChange: (patch: LessonVideoValue) => void;
}> = ({ value, onChange }) => {
  const tr = useTr();
  const id = useId();
  const typed = value.videoId || '';
  // An id has neither of these in it, so this is a link, and not to a video.
  const deadLink = /[/.]/.test(typed) && !parseYouTubeId(typed);

  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`${id}-video`} className={`${labelCls} mb-1.5`}>{tr('YouTube video link or ID (optional)', 'رابط فيديو يوتيوب أو معرّفه (اختياري)')}</label>
          <input
            id={`${id}-video`}
            value={typed}
            onChange={(e) => {
              const pasted = (e.nativeEvent as InputEvent).inputType === 'insertFromPaste';
              onChange({ videoId: pasted ? toYouTubeId(e.target.value) : e.target.value });
            }}
            onBlur={() => {
              const videoId = toYouTubeId(typed);
              if (videoId !== typed) onChange({ videoId });
            }}
            aria-invalid={deadLink || undefined}
            aria-describedby={deadLink ? `${id}-dead` : undefined}
            placeholder="dQw4w9WgXcQ"
            className={`${fieldCls} font-mono`}
            dir="ltr"
          />
          {deadLink && (
            <p id={`${id}-dead`} className="mt-1 text-[12px] text-[#f3a43a]">
              {tr(
                'No video found in this link. Paste the link to one YouTube video, or its ID.',
                'لم نجد فيديو في هذا الرابط. الصق رابط فيديو واحد من يوتيوب أو معرّفه.'
              )}
            </p>
          )}
        </div>
        {value.videoId && (
          <div>
            <label htmlFor={`${id}-minutes`} className={`${labelCls} mb-1.5`}>{tr('Video length in minutes', 'مدة الفيديو بالدقائق')}</label>
            <input
              id={`${id}-minutes`}
              type="number"
              min={1}
              max={180}
              step={1}
              value={value.videoMinutes ?? ''}
              onChange={(e) =>
                onChange({
                  videoMinutes: e.target.value
                    ? Math.min(180, Math.max(0, Math.round(Number(e.target.value)) || 0)) || undefined
                    : undefined,
                })
              }
              placeholder="12"
              className={fieldCls}
              dir="ltr"
            />
          </div>
        )}
      </div>
      {value.videoId && (
        <p className="-mt-2 text-[12px] text-[#8592ad]">
          {tr(
            'Students earn XP for the time they spend watching. Without a length, the video counts as 4 minutes.',
            'يكسب الطلاب نقاط الخبرة عن وقت المشاهدة. إن لم تُحدَّد المدة يُحتسب الفيديو 4 دقائق.'
          )}
        </p>
      )}
    </>
  );
};

export default VideoFields;
