import type { Lang } from '../../../services/contentLang';
import { exactText, hasText, moduleLanguages, pairOf } from '../../../services/contentLang';
import { translationReport, type TranslationReport } from '../../../services/moduleLocalize';
import { cleanLabs, type ModuleLab } from '../../../services/labTypes';
import { cleanQuiz } from '../QuizEditor';
import { toYouTubeId } from '../../../services/youtube';
import {
  mdFor,
  toLocalizedMarkdown,
  type CreatorFundamentalModule,
  type CreatorModuleChapter,
  type CreatorNetworkingLesson,
  type CreatorPath,
  type CreatorProgrammingConcept,
  type CreatorProgrammingLanguage,
  type CreatorProgrammingModule,
  type NetworkingUnit,
} from '../../../services/creatorTypes';
import { publishProblem, type PathCertificate, type PathExam } from '../../../services/examService';
import { hasSimulation, toLocalizedText } from '../../network-sim/types';
import { count, countAr } from './format';
import { fingerprint, lastRun, type SolutionRun } from './solutionRuns';

/* ─── What stands between an item and its learners ───
 *
 * One list for each kind of content, asked by the editor as it is being
 * written, by Home for what still needs doing, and by a list before it
 * publishes something from its menu. So "ready" means the same everywhere, and
 * nothing can be published by one route that another would have refused.
 *
 * A required line has to be met before the item goes out. The rest say what
 * learners will meet if it goes out as it is, and never stop anyone.
 */

export interface Check {
  id: string;
  ok: boolean;
  required: boolean;
  /** Said in the reader's language, true either way round. */
  text: string;
  /** The editor's tab where it is put right. */
  tab?: string;
  /** Not merely undone: it was tried, and it did not work. */
  failed?: boolean;
}

const say = (lang: Lang) => (en: string, ar: string) => (lang === 'ar' ? ar : en);

export const blockers = (checks: Check[]): Check[] => checks.filter((c) => c.required && !c.ok);

const titleCheck = (en: string, lang: Lang, tab?: string): Check => {
  const t = say(lang);
  const ok = hasText(en);
  return {
    id: 'title',
    ok,
    required: true,
    tab,
    text: ok ? t('It has a title in English', 'له عنوان بالإنجليزية') : t('Add a title in English', 'أضف عنوانًا بالإنجليزية'),
  };
};

const arabicCheck = (ok: boolean, lang: Lang, tab?: string): Check => {
  const t = say(lang);
  return {
    id: 'arabic',
    ok,
    required: false,
    tab,
    text: ok
      ? t('The Arabic is written', 'النص العربي مكتوب')
      : t('No Arabic yet. Learners reading in Arabic will see the English.', 'لا يوجد نص عربي بعد. من يقرأ بالعربية سيرى الإنجليزية.'),
  };
};

/* ── Networking ── */

export interface LessonFacts {
  titleEn: string;
  titleAr: string;
  body: { en: string; ar: string };
  withSimulation: boolean;
  simulationSteps: number;
}

export function lessonChecks(lesson: LessonFacts, lang: Lang): Check[] {
  const t = say(lang);
  const en = hasText(lesson.body.en);
  const ar = hasText(lesson.body.ar);
  const simulationAlone = !en && !ar && lesson.withSimulation && lesson.simulationSteps > 0;
  return [
    titleCheck(lesson.titleEn, lang, 'details'),
    {
      id: 'body',
      ok: en || simulationAlone,
      required: true,
      tab: 'lesson',
      text: en
        ? t('The lesson is written in English', 'الدرس مكتوب بالإنجليزية')
        : simulationAlone
          ? t('No text, so learners see the simulation alone', 'لا يوجد نص، فيرى المتعلمون المحاكاة وحدها')
          : t('Write the lesson text in English', 'اكتب نص الدرس بالإنجليزية'),
    },
    ...(lesson.withSimulation
      ? [
          {
            id: 'simulation',
            ok: lesson.simulationSteps > 0,
            required: true,
            tab: 'simulation',
            text:
              lesson.simulationSteps > 0
                ? t(
                    `The simulation has ${count(lesson.simulationSteps, 'step', 'en')}`,
                    `خطوات المحاكاة: ${count(lesson.simulationSteps, 'step', 'ar')}`
                  )
                : t('Add a step to the simulation, or turn it off', 'أضف خطوة إلى المحاكاة أو أزلها'),
          },
        ]
      : []),
    arabicCheck(hasText(lesson.titleAr) && (ar || simulationAlone), lang, hasText(lesson.titleAr) ? 'lesson' : 'details'),
  ];
}

export const checksOfLesson = (lesson: CreatorNetworkingLesson, lang: Lang): Check[] =>
  lessonChecks(
    {
      titleEn: lesson.title.en,
      titleAr: lesson.title.ar,
      body: toLocalizedText(lesson.markdownContent),
      withSimulation: hasSimulation(lesson.simulation),
      simulationSteps: lesson.simulation?.steps?.length ?? 0,
    },
    lang
  );

/** `live` answers whether learners can see a lesson yet. */
export function checksOfUnit(unit: Pick<NetworkingUnit, 'title' | 'lessonIds'>, lang: Lang, live: (lessonId: string) => boolean): Check[] {
  const t = say(lang);
  const n = unit.lessonIds.length;
  const waiting = unit.lessonIds.filter((id) => !live(id)).length;
  return [
    titleCheck(unit.title.en, lang),
    {
      id: 'lessons',
      ok: n > 0,
      required: true,
      text: n > 0 ? t(`${count(n, 'lesson', 'en')} in order`, `الدروس بالترتيب: ${count(n, 'lesson', 'ar')}`) : t('Add at least one lesson', 'أضف درسًا واحدًا على الأقل'),
    },
    ...(n > 0
      ? [
          {
            id: 'waiting',
            ok: waiting === 0,
            required: false,
            text:
              waiting === 0
                ? t('Every lesson in it is published', 'كل دروسها منشورة')
                : t(
                    `${count(waiting, 'lesson', 'en')} ${waiting === 1 ? "isn't" : "aren't"} published yet. Learners won't see ${waiting === 1 ? 'it' : 'them'} until then.`,
                    `دروس لم تُنشر بعد: ${waiting}. لن يراها المتعلمون قبل نشرها.`
                  ),
          },
        ]
      : []),
    arabicCheck(hasText(unit.title.ar), lang),
  ];
}

/* ── Programming ── */

export interface ConceptFacts {
  titleEn: string;
  titleAr: string;
  type: 'lesson' | 'challenge';
  body: { en: string; ar: string };
  hasVideo: boolean;
  starterCode: string;
  solution: string;
  tests: number;
  /** The last run of exactly this solution against exactly these tests. */
  run: SolutionRun | null;
  /** The code and tests are as learners have them now, so an old, unproven
   *  solution does not hold up a corrected spelling mistake. */
  codeIsLive: boolean;
  /** This device could not run it at all, which says nothing about the code. */
  cannotRun?: boolean;
}

export function conceptChecks(c: ConceptFacts, lang: Lang): Check[] {
  const t = say(lang);
  const challenge = c.type === 'challenge';
  const en = hasText(c.body.en);
  const videoAlone = !en && !challenge && c.hasVideo;
  const checks: Check[] = [
    titleCheck(c.titleEn, lang, 'details'),
    {
      id: 'body',
      ok: en || videoAlone,
      required: true,
      tab: 'lesson',
      text: en
        ? challenge
          ? t('The task is written in English', 'المهمة مكتوبة بالإنجليزية')
          : t('The lesson is written in English', 'الدرس مكتوب بالإنجليزية')
        : videoAlone
          ? t('No text, so learners get the video alone', 'لا يوجد نص، فيرى المتعلمون الفيديو وحده')
          : challenge
            ? t('Write what the learner has to do, in English', 'اكتب المطلوب من المتعلم بالإنجليزية')
            : t('Write the lesson text in English, or add a video', 'اكتب نص الدرس بالإنجليزية أو أضف فيديو'),
    },
    {
      id: 'starter',
      ok: hasText(c.starterCode),
      required: true,
      tab: 'code',
      text: hasText(c.starterCode) ? t('It has starter code', 'له شيفرة بداية') : t('Add starter code', 'أضف شيفرة البداية'),
    },
  ];
  if (challenge) {
    checks.push({
      id: 'tests',
      ok: c.tests > 0,
      required: true,
      tab: 'code',
      text:
        c.tests > 0
          ? t(`It is marked on ${count(c.tests, 'test', 'en')}`, `يُصحَّح على ${count(c.tests, 'test', 'ar')}`)
          : t('Add at least one test', 'أضف اختبارًا واحدًا على الأقل'),
    });
    if (!hasText(c.solution)) {
      checks.push({
        id: 'solution',
        ok: false,
        required: false,
        tab: 'code',
        text: t('No solution yet, so a learner who is stuck has nothing to reveal', 'لا يوجد حل بعد، فلن يجد المتعلم العالق ما يكشفه'),
      });
    } else if (c.tests > 0) {
      const passed = !!c.run && c.run.failed === 0;
      checks.push({
        id: 'solution',
        ok: passed,
        failed: !!c.run && !passed,
        required: !c.codeIsLive && !(c.cannotRun && !c.run),
        tab: 'code',
        text: passed
          ? t('The solution passes every test', 'الحل يجتاز كل الاختبارات')
          : c.run
            ? t(
                `The solution fails ${c.run.failed} of its own ${c.run.total === 1 ? 'test' : `${c.run.total} tests`}`,
                `الحل لا يجتاز ${c.run.failed} من أصل ${countAr(c.run.total, { one: 'اختبار واحد', two: 'اختبارين', few: 'اختبارات', many: 'اختبارًا' })}`
              )
            : c.cannotRun
              ? t("The solution couldn't be run on this device, so it is untested", 'تعذّر تشغيل الحل على هذا الجهاز، فهو غير مجرَّب')
              : t('Run the solution against its tests', 'شغّل الحل على اختباراته'),
      });
    }
  }
  checks.push(arabicCheck(hasText(c.titleAr) && (hasText(c.body.ar) || videoAlone), lang, hasText(c.titleAr) ? 'lesson' : 'details'));
  return checks;
}

export function checksOfConcept(concept: CreatorProgrammingConcept, languageSlug: string, lang: Lang): Check[] {
  const tests = concept.testCases ?? [];
  const solution = concept.solution ?? '';
  return conceptChecks(
    {
      titleEn: concept.title.en,
      titleAr: concept.title.ar,
      type: concept.type,
      body: toLocalizedMarkdown(concept.markdownContent),
      hasVideo: hasText(concept.videoId),
      starterCode: concept.starterCode,
      solution,
      tests: tests.length,
      run: lastRun(concept.id, fingerprint(languageSlug, solution, tests)),
      codeIsLive: false,
    },
    lang
  );
}

export const checksOfProgrammingModule = (mod: Pick<CreatorProgrammingModule, 'title'>, lang: Lang): Check[] => [
  titleCheck(mod.title.en, lang),
  arabicCheck(hasText(mod.title.ar), lang),
];

export function checksOfLanguage(def: Pick<CreatorProgrammingLanguage, 'name' | 'description'>, lang: Lang): Check[] {
  const t = say(lang);
  const named = hasText(def.name);
  const described = hasText(def.description?.en) && hasText(def.description?.ar);
  return [
    { id: 'title', ok: named, required: true, text: named ? t('It has a name', 'لها اسم') : t('Give it a name', 'أعطها اسمًا') },
    {
      id: 'description',
      ok: described,
      required: false,
      text: described
        ? t('It is described in English and Arabic', 'موصوفة بالإنجليزية والعربية')
        : t('The description is not written in both languages yet', 'الوصف غير مكتوب باللغتين بعد'),
    },
  ];
}

/* ── Modules ── */

/** Is there anything in this lesson for someone to read, watch or answer? */
export const lessonHasContent = (section: CreatorModuleChapter['sections'][number]): boolean =>
  hasText(mdFor(section.markdownContent, 'en')) ||
  hasText(mdFor(section.markdownContent, 'ar')) ||
  toYouTubeId(section.videoId ?? '') !== '' ||
  cleanQuiz(section.quiz).length > 0;

export interface ModuleFacts {
  title: { en: string; ar: string };
  languages: Lang[];
  slug: string;
  chapters: CreatorModuleChapter[];
  labs: ModuleLab[];
  report: TranslationReport | null;
}

export function moduleChecks(m: ModuleFacts, lang: Lang): Check[] {
  const t = say(lang);
  const main = m.languages[0] ?? 'en';
  const titled = !!exactText(m.title, main);
  const lessons = m.chapters.flatMap((c) => c.sections);
  const empty = lessons.filter((s) => !lessonHasContent(s)).length;
  const unfinishedLabs = m.labs.length - cleanLabs(m.labs).length;
  const checks: Check[] = [
    {
      id: 'title',
      ok: titled,
      required: true,
      tab: 'details',
      text: titled
        ? main === 'ar'
          ? t('It has a title in Arabic', 'لها عنوان بالعربية')
          : t('It has a title in English', 'لها عنوان بالإنجليزية')
        : main === 'ar'
          ? t('Add a title in Arabic', 'أضف عنوانًا بالعربية')
          : t('Add a title in English', 'أضف عنوانًا بالإنجليزية'),
    },
    {
      id: 'lessons',
      ok: lessons.length > 0 && empty === 0,
      required: true,
      tab: 'content',
      text:
        lessons.length === 0
          ? t('Add at least one lesson', 'أضف درسًا واحدًا على الأقل')
          : empty === 0
            ? lessons.length === 1
              ? t('Its lesson has something in it', 'درسها فيه محتوى')
              : t(`All ${lessons.length} lessons have something in them`, `كل الدروس فيها محتوى (${lessons.length})`)
            : t(
                `${count(empty, 'lesson', 'en')} ${empty === 1 ? 'is' : 'are'} empty. Write ${empty === 1 ? 'it' : 'them'}, or remove ${empty === 1 ? 'it' : 'them'}.`,
                `دروس فارغة: ${empty}. اكتبها أو احذفها.`
              ),
    },
  ];
  if (m.labs.length > 0) {
    checks.push({
      id: 'labs',
      ok: unfinishedLabs === 0,
      required: false,
      tab: 'lab',
      text:
        unfinishedLabs === 0
          ? t(m.labs.length === 1 ? 'The lab is ready' : `All ${m.labs.length} labs are ready`, `المختبرات جاهزة (${m.labs.length})`)
          : t(
              `${count(unfinishedLabs, 'lab', 'en')} ${unfinishedLabs === 1 ? 'is' : 'are'} not finished. Learners won't see ${unfinishedLabs === 1 ? 'it' : 'them'} yet.`,
              `مختبرات غير مكتملة: ${unfinishedLabs}. لن يراها المتعلمون بعد.`
            ),
    });
  }
  if (m.report) {
    const gaps = m.report.gaps.length;
    const missing = m.report.lessons.total - m.report.lessons.done;
    const arabic = m.report.language === 'ar';
    checks.push({
      id: 'translation',
      ok: gaps === 0,
      required: false,
      tab: m.report.gaps[0]?.target.tab ?? 'content',
      text:
        gaps === 0
          ? arabic
            ? t('The Arabic is complete', 'العربية مكتملة')
            : t('The English is complete', 'الإنجليزية مكتملة')
          : missing > 0
            ? arabic
              ? t(
                  `${count(missing, 'lesson', 'en')} ${missing === 1 ? 'has' : 'have'} parts with no Arabic yet. Learners reading in Arabic will see the English there.`,
                  `دروس لم تكتمل عربيتها بعد: ${missing}. من يقرأ بالعربية سيرى الإنجليزية فيها.`
                )
              : t(
                  `${count(missing, 'lesson', 'en')} ${missing === 1 ? 'has' : 'have'} parts with no English yet. Learners reading in English will see the Arabic there.`,
                  `دروس لم تكتمل إنجليزيتها بعد: ${missing}. من يقرأ بالإنجليزية سيرى العربية فيها.`
                )
            : arabic
              ? t('Some names or labs have no Arabic yet', 'بعض الأسماء أو المختبرات بلا عربية بعد')
              : t('Some names or labs have no English yet', 'بعض الأسماء أو المختبرات بلا إنجليزية بعد'),
    });
  }
  return checks;
}

export function checksOfModule(mod: CreatorFundamentalModule, lang: Lang): Check[] {
  const languages = moduleLanguages(mod);
  const chapters: CreatorModuleChapter[] = (mod.chapters ?? []).map((c) => ({
    ...c,
    sections: c.sections.map((s) => ({ ...s, markdownContent: toLocalizedMarkdown(s.markdownContent) })),
  }));
  // Written before chapters existed: one body, and nothing here can judge it.
  if (!chapters.length && mod.markdownContent) {
    return moduleChecks(
      { title: mod.title, languages, slug: mod.slug, labs: mod.labs ?? [], report: null, chapters: [{ id: 'all', title: '', sections: [{ id: 'all', title: '', markdownContent: toLocalizedMarkdown(mod.markdownContent) }] }] },
      lang
    );
  }
  const labs = mod.labs ?? [];
  return moduleChecks(
    {
      title: mod.title,
      languages,
      slug: mod.slug,
      chapters,
      labs,
      report:
        languages.length === 2
          ? translationReport({ title: pairOf(mod.title.en, mod.title.ar), description: pairOf(mod.description.en, mod.description.ar), chapters, labs }, languages[1])
          : null,
    },
    lang
  );
}

/* ── Paths ── */

export interface PathFacts {
  titleEn: string;
  titleAr: string;
  steps: number;
  /** Steps whose content learners cannot see. */
  hiddenSteps: number;
  exam: PathExam | undefined;
  certificate: PathCertificate | undefined;
}

export function pathChecks(p: PathFacts, lang: Lang): Check[] {
  const t = say(lang);
  const problem = publishProblem(p.exam, p.certificate);
  return [
    titleCheck(p.titleEn, lang, 'details'),
    {
      id: 'steps',
      ok: p.steps > 0,
      required: true,
      tab: 'steps',
      text:
        p.steps > 0
          ? t(`${count(p.steps, 'step', 'en')} in order`, `الخطوات بالترتيب: ${count(p.steps, 'step', 'ar')}`)
          : t('Add at least one step', 'أضف خطوة واحدة على الأقل'),
    },
    ...(problem
      ? [
          {
            id: 'exam',
            ok: false,
            required: true,
            tab: 'exam',
            // The server's own check words this, and only in English.
            text: t(problem, 'الاختبار النهائي غير جاهز بعد. افتحه لترى السبب.'),
          },
        ]
      : p.exam?.enabled
        ? [
            {
              id: 'exam',
              ok: true,
              required: true,
              tab: 'exam',
              text: p.certificate?.enabled
                ? t('The final exam and certificate are ready', 'الاختبار النهائي والشهادة جاهزان')
                : t('The final exam is ready', 'الاختبار النهائي جاهز'),
            },
          ]
        : []),
    ...(p.steps > 0
      ? [
          {
            id: 'hidden',
            ok: p.hiddenSteps === 0,
            required: false,
            tab: 'steps',
            text:
              p.hiddenSteps === 0
                ? t('Every step is published', 'كل الخطوات منشورة')
                : t(
                    `${count(p.hiddenSteps, 'step', 'en')} ${p.hiddenSteps === 1 ? "isn't" : "aren't"} published. Learners won't see ${p.hiddenSteps === 1 ? 'it' : 'them'} until then.`,
                    `خطوات غير منشورة: ${p.hiddenSteps}. لن يراها المتعلمون قبل نشرها.`
                  ),
          },
        ]
      : []),
    arabicCheck(hasText(p.titleAr), lang, 'details'),
  ];
}

export const checksOfPath = (path: CreatorPath, lang: Lang, live: (stepKey: string) => boolean): Check[] =>
  pathChecks(
    {
      titleEn: path.title.en,
      titleAr: path.title.ar,
      steps: path.steps.length,
      hiddenSteps: path.steps.filter((s) => !live(`${s.kind}:${s.refId}`)).length,
      exam: path.exam,
      certificate: path.certificate,
    },
    lang
  );
