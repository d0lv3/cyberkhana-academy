import type { Lang } from '../../../services/contentLang';

/* The Studio's own wording for numbers and dates. Arabic keeps the digits the
   rest of the Academy uses (1, 2, 3), and gets its real plural forms. */

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
];

const FORMATTERS: Record<Lang, Intl.RelativeTimeFormat> = {
  en: new Intl.RelativeTimeFormat('en', { numeric: 'auto' }),
  ar: new Intl.RelativeTimeFormat('ar-u-nu-latn', { numeric: 'auto' }),
};

/** "12 minutes ago". Empty when the item has never been dated. */
export function timeAgo(iso: string | undefined, lang: Lang): string {
  const at = iso ? new Date(iso).getTime() : NaN;
  if (Number.isNaN(at)) return '';
  const seconds = Math.max(0, (Date.now() - at) / 1000);
  if (seconds < 60) return lang === 'ar' ? 'الآن' : 'just now';
  const [unit, size] = UNITS.find(([, s]) => seconds >= s)!;
  return FORMATTERS[lang].format(-Math.floor(seconds / size), unit);
}

export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** The forms an Arabic noun takes beside a number: one, two, a few (3 to 10),
 *  many (11 and up). The first two say the number themselves. */
export interface ArabicCount {
  one: string;
  two: string;
  few: string;
  many: string;
}

export function countAr(n: number, forms: ArabicCount): string {
  if (n === 1) return forms.one;
  if (n === 2) return forms.two;
  const rest = n % 100;
  return `${n} ${n === 0 || (rest >= 3 && rest <= 10) ? forms.few : forms.many}`;
}

export const countEn = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

const NOUNS = {
  lesson: { en: 'lesson', ar: { one: 'درس واحد', two: 'درسان', few: 'دروس', many: 'درسًا' } },
  lab: { en: 'lab', ar: { one: 'مختبر واحد', two: 'مختبران', few: 'مختبرات', many: 'مختبرًا' } },
  step: { en: 'step', ar: { one: 'خطوة واحدة', two: 'خطوتان', few: 'خطوات', many: 'خطوة' } },
  test: { en: 'test', ar: { one: 'اختبار واحد', two: 'اختباران', few: 'اختبارات', many: 'اختبارًا' } },
  concept: { en: 'concept', ar: { one: 'مفهوم واحد', two: 'مفهومان', few: 'مفاهيم', many: 'مفهومًا' } },
  module: { en: 'module', ar: { one: 'وحدة واحدة', two: 'وحدتان', few: 'وحدات', many: 'وحدة' } },
} satisfies Record<string, { en: string; ar: ArabicCount }>;

/** "3 lessons", in the reader's language. */
export const count = (n: number, noun: keyof typeof NOUNS, lang: Lang): string =>
  lang === 'ar' ? countAr(n, NOUNS[noun].ar) : countEn(n, NOUNS[noun].en);

export const minutes = (n: number, lang: Lang): string => (lang === 'ar' ? `${n} د` : `${n} min`);
export const hours = (n: number, lang: Lang): string => (lang === 'ar' ? `${n} س` : `${n} h`);

/** Why something didn't go through. The server words its own refusals. A
 *  browser that never reached it says "Failed to fetch", which helps nobody. */
export function whyFailed(err: unknown, lang: Lang): string {
  const said = err instanceof Error ? err.message : '';
  if (!said || err instanceof TypeError || /failed to fetch|networkerror|load failed/i.test(said)) {
    return lang === 'ar'
      ? 'تعذّر الوصول إلى الأكاديمية. تحقق من اتصالك ثم حاول مجددًا.'
      : "The Academy couldn't be reached. Check your connection and try again.";
  }
  return said;
}

/** The address made from an English title. */
export const slugFrom = (title: string): string =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 60)
    .replace(/^-|-$/g, '');
