import type { ProgrammingLanguage } from '../types';

const rust: ProgrammingLanguage = {
  id: 'rust',
  slug: 'rust',
  name: 'Rust',
  color: '#dea584',
  available: true,
  description: {
    en: 'Write fast, low-level programs whose memory mistakes are caught before they run. Rust is used in operating systems, network tools and modern security software.',
    ar: 'اكتب برامج سريعة قريبة من العتاد، تُكتشف أخطاء الذاكرة فيها قبل تشغيلها. تُستخدم Rust في أنظمة التشغيل وأدوات الشبكات وبرامج الأمن الحديثة.',
  },
  /* No built-in modules: Rust content is authored through the creator tools
     and merged in by getProgrammingLanguages(). */
  modules: [],
};

export default rust;
