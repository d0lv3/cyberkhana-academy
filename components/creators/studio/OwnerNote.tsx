import React from 'react';
import { BookOpen, Users } from 'lucide-react';
import { useLang } from '../../../contexts/LangContext';
import { EditorNote } from './EditorFrame';

/** Whose item this is, when it is not mine to begin with. */
const OwnerNote: React.FC<{
  owner?: { ownerName: string } | null;
  builtin?: boolean;
  /** "lesson", as part of a sentence. */
  what: { en: string; ar: string };
}> = ({ owner, builtin, what }) => {
  const { lang } = useLang();
  if (owner) {
    return (
      <EditorNote icon={Users}>
        <span className="min-w-0 flex-1">
          {lang === 'ar' ? (
            <>
              أنت تعدّل {what.ar} من محتوى <bdi className="font-semibold text-[#f3f6ff]">{owner.ownerName}</bdi>. يبقى اسم المؤلف عليه.
            </>
          ) : (
            <>
              You are editing <bdi className="font-semibold text-[#f3f6ff]">{owner.ownerName}</bdi>'s {what.en}. Their name stays on it.
            </>
          )}
        </span>
      </EditorNote>
    );
  }
  if (!builtin) return null;
  return (
    <EditorNote icon={BookOpen}>
      <span className="min-w-0 flex-1">
        {lang === 'ar'
          ? 'هذا المحتوى جاء مع الأكاديمية. تحديثه ينشئ نسخة تحل محل الأصل للجميع، ويحتفظ المتعلمون بتقدمهم.'
          : `This ${what.en} came with the Academy. Updating it makes a copy that replaces the original for everyone, and learners keep their progress.`}
      </span>
    </EditorNote>
  );
};

export default OwnerNote;
