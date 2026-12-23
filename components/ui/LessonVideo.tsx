import React from 'react';
import { toYouTubeId, youtubeEmbedUrl } from '../../services/youtube';

interface LessonVideoProps {
  /** The YouTube video id. A full link plays too, in case one was saved before
   *  the Studio took the id out of it. */
  videoId: string;
  /** Read out in place of the player, so it names the lesson. */
  title: string;
  /** The rounded card a learner sees. Off where the Studio already frames it. */
  framed?: boolean;
  className?: string;
}

/**
 * A lesson's YouTube video, wherever a lesson can carry one: a module lesson,
 * a programming concept, and the Studio's previews of both.
 */
const LessonVideo: React.FC<LessonVideoProps> = ({ videoId, title, framed = true, className = '' }) => {
  const id = toYouTubeId(videoId);
  return (
    <div className={`${framed ? 'overflow-hidden rounded-xl border border-[#263248] bg-[#0e1522]' : ''} ${className}`}>
      <div className="aspect-video w-full">
        {/* Keyed, so another video gets a player of its own: pointing this one at
            it would add a step to the browser's back button. */}
        <iframe
          key={id}
          className="h-full w-full"
          src={youtubeEmbedUrl(id)}
          title={title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      </div>
    </div>
  );
};

export default LessonVideo;
