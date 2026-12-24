import React, { useState } from 'react';
import CyberAvatar, { presetFor } from './CyberAvatar';

interface AvatarProps {
  /** An uploaded picture or Google photo by URL, `avatar:<id>`, or nothing. */
  avatarUrl?: string | null;
  /** Falls back to this name's first letter when there is no picture. */
  name?: string | null;
  /** Tailwind sizing/rounding for the frame, e.g. "w-10 h-10 rounded-lg". */
  className?: string;
  /** Font size for the initial fallback, e.g. "text-3xl". */
  initialClassName?: string;
  /** Leave the border off, for a place that draws its own frame. */
  bare?: boolean;
}

/**
 * The one place that decides what a member's picture is. Three sources, in
 * order: a built-in preset, a photo URL, then the first letter of their name.
 *
 * A remote photo that fails to load falls through to the initial rather than
 * leaving a broken-image frame — Google photo URLs do rot once an account is
 * closed, and a leaderboard full of broken icons is worse than plain letters.
 */
const Avatar: React.FC<AvatarProps> = ({
  avatarUrl,
  name,
  className = 'w-10 h-10 rounded-lg',
  initialClassName = 'text-base',
  bare = false,
}) => {
  /* Remembered by address, so a new picture is tried even where the one before
     it had failed. */
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const preset = presetFor(avatarUrl);
  const frame = `${className} overflow-hidden ${bare ? '' : 'border border-[#263248] '}flex-shrink-0`;

  if (preset) {
    return (
      <div className={frame}>
        <CyberAvatar preset={preset} className="w-full h-full" title={name ?? undefined} />
      </div>
    );
  }

  if (avatarUrl && avatarUrl !== failedUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name ?? ''}
        onError={() => setFailedUrl(avatarUrl)}
        className={`${frame} object-cover`}
      />
    );
  }

  return (
    <div className={`${frame} bg-[#0e1522] flex items-center justify-center`}>
      <span className={`${initialClassName} font-black text-[#9fef00]`}>
        {(name || 'U').charAt(0).toUpperCase()}
      </span>
    </div>
  );
};

export default Avatar;
