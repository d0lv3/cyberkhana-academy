import { useMemo, useState } from 'react';
import type { Lang } from '../../../services/contentLang';
import type { EditingLanguage } from '../module-editor/fields';
import type { EditorLanguage } from './EditorFrame';

const BOTH: Lang[] = ['en', 'ar'];

/**
 * The language an item is being written in, chosen once for the whole editor.
 *
 * While the second language is being written, each field says what the first
 * one has, since that is what is being translated. It can be turned off, or on
 * for the first, and the choice holds for that language until the page closes.
 */
export function useWritingLanguage(languages: Lang[] = BOTH): { editing: EditingLanguage; language: EditorLanguage } {
  const [chosen, setChosen] = useState<Lang>(languages[0] ?? 'en');
  const [compareIn, setCompareIn] = useState<Partial<Record<Lang, boolean>>>({});
  const lang = languages.includes(chosen) ? chosen : languages[0] ?? 'en';
  const compare = languages.length === 2 && (compareIn[lang] ?? lang !== languages[0]);
  return useMemo(
    () => ({
      editing: { lang, languages, compare },
      language: {
        lang,
        languages,
        compare,
        onChange: setChosen,
        onCompare: (on) => setCompareIn((prev) => ({ ...prev, [lang]: on })),
      },
    }),
    [lang, languages, compare]
  );
}
