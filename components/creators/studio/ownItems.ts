import type React from 'react';
import { BookOpen, Code, ListOrdered, Trophy } from 'lucide-react';
import { buildCatalogIndex } from '../../../data/pathCatalog';
import { getNetworkingLessons } from '../../../data/networking';
import { getAllProgrammingLanguagesForAdmin, isBuiltinLanguage } from '../../../data/programming';
import { pickText, type Lang } from '../../../services/contentLang';
import {
  getCreatorNetworkingLessons,
  getCreatorNetworkingUnits,
  getCreatorOSModules,
  getCreatorPaths,
  getCreatorProgrammingPatches,
  getCreatorStandaloneModules,
} from '../../../services/creatorDataService';
import {
  statusOf,
  type ContentStatus,
  type CreatorFundamentalModule,
  type CreatorMeta,
  type StudioContentKind,
} from '../../../services/creatorTypes';
import {
  checksOfConcept,
  checksOfLanguage,
  checksOfLesson,
  checksOfModule,
  checksOfPath,
  checksOfProgrammingModule,
  checksOfUnit,
  type Check,
} from './checks';
import { count } from './format';
import { studioType, TYPE_OF_KIND, type StudioTypeId } from './studioTypes';

/* ─── Everything of mine, whatever kind it is ───
 * Home reads across all of the lists at once. Each item comes with where it is
 * edited and what it still needs, so Home does not have to know the kinds apart.
 */

export type OwnKind = StudioContentKind | 'programming-language';

export interface OwnItem {
  /** The same key the editors keep unpublished changes under. */
  key: string;
  type: StudioTypeId;
  /** What it is called in the Type column. */
  kindName: string;
  icon: React.ElementType;
  color: string;
  title: string;
  /** Under the title: where it sits, or failing that what it is about. */
  about: string;
  /** Where it sits, when it sits somewhere. */
  place?: string;
  status: ContentStatus;
  updatedAt: string;
  /** What changes to it are measured from (services/heldEdits.ts). */
  base: string;
  to: string;
  words: string;
  checks: () => Check[];
}

export const heldKeyOf = (kind: OwnKind, id: string): string => `${kind}:${id}`;

export function ownItems(lang: Lang): OwnItem[] {
  const t = (en: string, ar: string) => (lang === 'ar' ? ar : en);
  const comma = t(', ', '، ');
  const items: OwnItem[] = [];

  const put = (
    kind: OwnKind,
    item: { id: string; title: { en: string; ar: string } } & Partial<CreatorMeta>,
    rest: Pick<OwnItem, 'about' | 'to' | 'checks'> & Partial<Pick<OwnItem, 'kindName' | 'icon' | 'color' | 'place'>>,
    untitled: string
  ) => {
    const type = kind === 'programming-language' ? 'programming' : TYPE_OF_KIND[kind];
    const look = studioType(type);
    items.push({
      key: heldKeyOf(kind, item.id),
      type,
      kindName: look.one[lang],
      icon: look.icon,
      color: look.color,
      title: pickText(item.title, lang) || untitled,
      status: statusOf(item),
      updatedAt: item.updatedAt || item.createdAt || '',
      base: item.updatedAt ?? '',
      words: `${item.title.en} ${item.title.ar}`,
      ...rest,
    });
  };

  /* Networking */
  const units = getCreatorNetworkingUnits();
  const live = new Set(getNetworkingLessons().map((l) => l.id));
  for (const lesson of getCreatorNetworkingLessons()) {
    const unit = units.find((u) => u.lessonIds.includes(lesson.id));
    put(
      'networking',
      lesson,
      {
        about: (unit && pickText(unit.title, lang)) || pickText(lesson.description, lang),
        place: unit && pickText(unit.title, lang),
        to: `/creators/networking/edit/${lesson.id}`,
        checks: () => checksOfLesson(lesson, lang),
      },
      t('Untitled lesson', 'درس بلا عنوان')
    );
  }
  for (const unit of units) {
    put(
      'networking-unit',
      unit,
      {
        kindName: t('Networking Unit', 'مرحلة شبكات'),
        icon: ListOrdered,
        about: count(unit.lessonIds.length, 'lesson', lang),
        to: `/creators/networking/units/edit/${unit.id}`,
        checks: () => checksOfUnit(unit, lang, (id) => live.has(id)),
      },
      t('Untitled unit', 'مرحلة بلا عنوان')
    );
  }

  /* Programming */
  const languages = getAllProgrammingLanguagesForAdmin();
  for (const patch of getCreatorProgrammingPatches()) {
    const { languageSlug, newLanguage } = patch;
    const language = languages.find((l) => l.slug === languageSlug);
    const languageName = newLanguage?.name || language?.name || languageSlug;
    if (newLanguage && !isBuiltinLanguage(languageSlug)) {
      put(
        'programming-language',
        { ...newLanguage, id: languageSlug, title: { en: newLanguage.name, ar: newLanguage.name } },
        {
          kindName: t('Programming Language', 'لغة برمجة'),
          icon: Code,
          color: newLanguage.color || studioType('programming').color,
          about: pickText(newLanguage.description, lang),
          to: `/creators/programming/edit-language/${languageSlug}`,
          checks: () => checksOfLanguage(newLanguage, lang),
        },
        languageSlug
      );
    }
    for (const mod of patch.newModules) {
      put(
        'programming-module',
        mod,
        {
          kindName: t('Programming Module', 'وحدة برمجية'),
          about: [languageName, count((patch.newConcepts[mod.slug] ?? []).length, 'concept', lang)].join(comma),
          to: `/creators/programming/edit-module/${languageSlug}/${mod.id}`,
          checks: () => checksOfProgrammingModule(mod, lang),
        },
        t('Untitled module', 'وحدة بلا عنوان')
      );
    }
    for (const [moduleSlug, concepts] of Object.entries(patch.newConcepts)) {
      const holder =
        patch.newModules.find((m) => m.slug === moduleSlug) ?? language?.modules.find((m) => m.slug === moduleSlug);
      const holderName = holder ? pickText(holder.title, lang) : moduleSlug;
      for (const concept of concepts) {
        put(
          'programming-concept',
          concept,
          {
            icon: concept.type === 'challenge' ? Trophy : BookOpen,
            about: [languageName, holderName].filter(Boolean).join(comma),
            place: [languageName, holderName].filter(Boolean).join(comma),
            to: `/creators/programming/${languageSlug}/${moduleSlug}/${concept.slug}`,
            checks: () => checksOfConcept(concept, languageSlug, lang),
          },
          t('Untitled concept', 'مفهوم بلا عنوان')
        );
      }
    }
  }

  /* Modules, in each of their two catalogs */
  const putModules = (kind: 'module' | 'os-module', list: CreatorFundamentalModule[]) => {
    for (const mod of list) {
      const labs = mod.totalLabs ?? 0;
      const lessons = Math.max(0, mod.totalLessons - labs);
      put(
        kind,
        mod,
        {
          about: [count(lessons, 'lesson', lang), ...(labs ? [count(labs, 'lab', lang)] : [])].join(comma),
          to: `${studioType(TYPE_OF_KIND[kind]).route}/edit/${mod.id}`,
          checks: () => checksOfModule(mod, lang),
        },
        t('Untitled module', 'وحدة بلا عنوان')
      );
    }
  };
  putModules('module', getCreatorStandaloneModules());
  putModules('os-module', getCreatorOSModules());

  /* Paths */
  const paths = getCreatorPaths();
  const catalog = paths.length ? buildCatalogIndex() : null;
  for (const path of paths) {
    put(
      'path',
      path,
      {
        about: count(path.steps.length, 'step', lang),
        to: `/creators/paths/edit/${path.id}`,
        checks: () => checksOfPath(path, lang, (key) => !!catalog?.has(key)),
      },
      t('Untitled path', 'مسار بلا عنوان')
    );
  }

  return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
