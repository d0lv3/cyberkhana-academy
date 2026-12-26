/** "12 lessons", agreeing with Arabic's number rules: one, two, a few (3 to 10)
 *  and eleven upward each take a different form. */
export function lessonCount(lang: 'en' | 'ar', n: number): string {
  if (lang === 'en') return `${n} ${n === 1 ? 'lesson' : 'lessons'}`;
  if (n === 1) return 'درس واحد';
  if (n === 2) return 'درسان';
  return n <= 10 ? `${n} دروس` : `${n} درسا`;
}

/** "3 of 6 lessons". */
export function lessonsDone(lang: 'en' | 'ar', done: number, total: number): string {
  if (lang === 'en') return `${done} of ${lessonCount('en', total)}`;
  return total <= 2 ? `${done} من ${total}` : `${done} من ${lessonCount('ar', total)}`;
}

/** "12 days". The Arabic form follows the last two digits, so 7, 30, 100 and
 *  365 days each end differently. */
export function dayCount(lang: 'en' | 'ar', n: number): string {
  if (lang === 'en') return `${n} ${n === 1 ? 'day' : 'days'}`;
  if (n === 1) return 'يوم واحد';
  if (n === 2) return 'يومان';
  const last = n % 100;
  return `${n} ${last >= 3 && last <= 10 ? 'أيام' : last >= 11 ? 'يوما' : 'يوم'}`;
}
