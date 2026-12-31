import React from 'react';

/** The line above a lesson: the part of the course it belongs to, under the
 *  same number and name the contents beside it give that part. */
const LessonPlace: React.FC<{ label: string; title: string; className?: string }> = ({ label, title, className = '' }) => (
  <p className={`text-xs font-semibold text-[#00a859] ${className}`}>
    {label}
    <span className="mx-1.5 text-[#4d5a73]" aria-hidden>
      ·
    </span>
    <span dir="auto">{title}</span>
  </p>
);

export default LessonPlace;
