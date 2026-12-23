import { Box, Code, ListOrdered, Monitor, Route, Wifi } from 'lucide-react';
import type React from 'react';
import type { CreatorPermission } from '../../../services/permissions';
import type { StudioContentKind } from '../../../services/creatorTypes';

/* ─── What the Content Studio is made of ───
 *
 * One entry per kind of content, and the only place that says what a kind is
 * called, how it looks and where it lives. The sidebar, Home, the lists, the
 * editors and their breadcrumbs all read it from here, so a kind is never named
 * or coloured two ways, and a new one is a single entry.
 */

export type StudioTypeId = 'networking' | 'programming' | 'module' | 'os' | 'path';

interface Words {
  en: string;
  ar: string;
}

export interface StudioType {
  id: StudioTypeId;
  /** Who may write it. Reading the list takes no permission: an admin's list
   *  has everyone's, and a creator's says what was shared with them. */
  permission: CreatorPermission;
  icon: React.ElementType;
  color: string;
  /** The list, and where a new one is started. */
  route: string;
  newRoute: string;
  /** In the sidebar. */
  nav: Words;
  /** At the top of its list, and in breadcrumbs. */
  title: Words;
  description: Words;
  /** One of them, as the Create menu and the Type column call it. */
  one: Words;
  /** The button that starts one. */
  create: Words;
  search: Words;
}

export const STUDIO_TYPES: StudioType[] = [
  {
    id: 'networking',
    permission: 'networking',
    icon: Wifi,
    color: '#60a5fa',
    route: '/creators/networking',
    newRoute: '/creators/networking/new',
    nav: { en: 'Networking', ar: 'الشبكات' },
    title: { en: 'Networking Lessons', ar: 'دروس الشبكات' },
    description: {
      en: 'Units group lessons into the path students see on the Networking page.',
      ar: 'تجمع المراحل الدروس في المسار الذي يراه الطلاب في صفحة الشبكات.',
    },
    one: { en: 'Networking Lesson', ar: 'درس شبكات' },
    create: { en: 'New lesson', ar: 'درس جديد' },
    search: { en: 'Search lessons', ar: 'ابحث في الدروس' },
  },
  {
    id: 'programming',
    permission: 'programming',
    icon: Code,
    color: '#9fef00',
    route: '/creators/programming',
    newRoute: '/creators/programming?new=1',
    nav: { en: 'Programming', ar: 'البرمجة' },
    title: { en: 'Programming Content', ar: 'محتوى برمجي' },
    description: {
      en: 'Lessons and challenges sit inside a module, and modules sit inside a language.',
      ar: 'الدروس والتحديات داخل وحدة، والوحدات داخل لغة برمجة.',
    },
    one: { en: 'Programming Content', ar: 'محتوى برمجي' },
    create: { en: 'New concept', ar: 'مفهوم جديد' },
    search: { en: 'Search concepts', ar: 'ابحث في المفاهيم' },
  },
  {
    id: 'module',
    permission: 'modules',
    icon: Box,
    color: '#34d399',
    route: '/creators/modules',
    newRoute: '/creators/modules/new',
    nav: { en: 'Modules', ar: 'الوحدات' },
    title: { en: 'Modules', ar: 'الوحدات' },
    description: {
      en: 'Chapters, lessons and labs, published to the Modules hub.',
      ar: 'فصول ودروس ومختبرات تُنشر في مركز الوحدات.',
    },
    one: { en: 'Module', ar: 'وحدة' },
    create: { en: 'New module', ar: 'وحدة جديدة' },
    search: { en: 'Search modules', ar: 'ابحث في الوحدات' },
  },
  {
    id: 'os',
    permission: 'os-modules',
    icon: Monitor,
    color: '#f3a43a',
    route: '/creators/os-modules',
    newRoute: '/creators/os-modules/new',
    nav: { en: 'OS Modules', ar: 'أنظمة التشغيل' },
    title: { en: 'OS & Modules', ar: 'أنظمة التشغيل والوحدات' },
    description: {
      en: 'Published in Operating Systems, and in the Modules hub too if you choose.',
      ar: 'تُنشر في أنظمة التشغيل، وفي مركز الوحدات أيضًا إن اخترت ذلك.',
    },
    one: { en: 'OS Module', ar: 'وحدة نظام تشغيل' },
    create: { en: 'New module', ar: 'وحدة جديدة' },
    search: { en: 'Search modules', ar: 'ابحث في الوحدات' },
  },
  {
    id: 'path',
    permission: 'paths',
    icon: Route,
    color: '#a78bfa',
    route: '/creators/paths',
    newRoute: '/creators/paths/new',
    nav: { en: 'Learning Paths', ar: 'مسارات التعلم' },
    title: { en: 'Learning Paths', ar: 'المسارات التعليمية' },
    description: {
      en: 'Published modules, lessons and challenges put in order, with an optional final exam.',
      ar: 'وحدات ودروس وتحديات منشورة بترتيب واحد، مع اختبار نهائي اختياري.',
    },
    one: { en: 'Learning Path', ar: 'مسار تعليمي' },
    create: { en: 'New path', ar: 'مسار جديد' },
    search: { en: 'Search paths', ar: 'ابحث في المسارات' },
  },
];

const BY_ID = new Map(STUDIO_TYPES.map((type) => [type.id, type]));
export const studioType = (id: StudioTypeId): StudioType => BY_ID.get(id)!;

/** Which list an item belongs to. Some lists hold more than one kind. */
export const TYPE_OF_KIND: Record<StudioContentKind, StudioTypeId> = {
  networking: 'networking',
  'networking-unit': 'networking',
  'programming-concept': 'programming',
  'programming-module': 'programming',
  'os-module': 'os',
  module: 'module',
  path: 'path',
};

/** A unit is not a lesson, so it does not wear a lesson's icon. */
export const iconOfKind = (kind: StudioContentKind): React.ElementType =>
  kind === 'networking-unit' ? ListOrdered : studioType(TYPE_OF_KIND[kind]).icon;

/** Is this page part of the Studio? The Academy's own menu steps aside for the
 *  Studio's on every one of them. */
export const isStudioPath = (pathname: string): boolean =>
  pathname === '/creators' || pathname.startsWith('/creators/');
