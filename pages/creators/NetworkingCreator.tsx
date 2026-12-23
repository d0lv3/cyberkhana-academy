import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ListOrdered } from 'lucide-react';
import ShareTab from '../../components/creators/ShareTab';
import StudioList, { type ListGroup, type ListRow, type ListScope } from '../../components/creators/studio/StudioList';
import { btnPrimary, btnSecond } from '../../components/creators/studio/ui';
import { studioType } from '../../components/creators/studio/studioTypes';
import { count, minutes } from '../../components/creators/studio/format';
import { checksOfLesson, checksOfUnit } from '../../components/creators/studio/checks';
import {
  byNewest,
  confirmDelete,
  deleteAction,
  leaveAction,
  leaveShare,
  loadShares,
  ownerName,
  pendingFirst,
  publishAction,
  sayFailed,
  switchAnyone,
  switchPublished,
  useRemote,
  withoutOwner,
  withStatus,
} from '../../components/creators/studio/listData';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';
import { hasPerm } from '../../services/permissions';
import { getNetworkingLessons, networkingLessons } from '../../data/networking';
import type { NetworkingLesson } from '../../components/network-sim/types';
import {
  deleteNetworkingLesson,
  deleteNetworkingUnit,
  fetchNetworkingForAdmin,
  getCreatorNetworkingLessons,
  getCreatorNetworkingUnits,
  saveItemAsAdmin,
  saveNetworkingLesson,
  saveNetworkingUnit,
  type AdminPublishedNetworkingLesson,
  type AdminPublishedNetworkingUnit,
} from '../../services/creatorDataService';
import { creditOf, statusOf, type CreatorNetworkingLesson, type NetworkingUnit } from '../../services/creatorTypes';
import { deleteSharedItem, saveSharedItem, BUCKET_LABEL } from '../../services/collabService';
import { stashSet } from '../../services/studioStash';
import { pickText } from '../../services/contentLang';
import { ADMIN_NETWORKING_STASH, type AdminNetworkingStash } from './networkingEditStash';
import { ADMIN_UNIT_STASH, type AdminUnitStash } from './networkingUnitStash';
import { ownerLabel } from './ownerLabel';

const BUCKET = 'networking-lessons' as const;
const type = studioType('networking');

/** Networking lessons, laid out by the units that hold them. */
const NetworkingCreator: React.FC = () => {
  const navigate = useNavigate();
  const { lang } = useLang();
  const { user } = useAuth();
  const t = (en: string, ar: string) => (lang === 'ar' ? ar : en);
  const canCreate = hasPerm(user, 'networking');
  const isAdmin = user?.role === 'admin';
  const [, redraw] = useState(0);
  const changed = () => redraw((n) => n + 1);

  const lessons = getCreatorNetworkingLessons();
  const units = getCreatorNetworkingUnits()
    .slice()
    .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));

  const shared = useRemote(loadShares<CreatorNetworkingLesson>(BUCKET), []);
  const everyone = useRemote<{ lessons: AdminPublishedNetworkingLesson[]; units: AdminPublishedNetworkingUnit[] }>(
    isAdmin ? fetchNetworkingForAdmin : null,
    { lessons: [], units: [] }
  );

  const untitled = t('Untitled lesson', 'درس بلا عنوان');
  const nameOf = (lesson: { title: { en: string; ar: string } }) => pickText(lesson.title, lang) || untitled;
  /** Found by either title, and by tag, whichever language this is read in. */
  const wordsOf = (lesson: { title: { en: string; ar: string }; tags?: string[] }) => `${lesson.title.en} ${lesson.title.ar} ${lesson.tags?.join(' ') ?? ''}`;
  const unitName = (unit: NetworkingUnit) => pickText(unit.title, lang) || t('Untitled unit', 'مرحلة بلا عنوان');

  /* ── Mine ── */

  const lessonRow = (lesson: CreatorNetworkingLesson): ListRow => {
    const status = statusOf(lesson);
    const to = `/creators/networking/edit/${lesson.id}`;
    return {
      key: lesson.id,
      title: nameOf(lesson),
      subtitle: pickText(lesson.description, lang),
      words: wordsOf(lesson),
      length: minutes(lesson.estimatedMinutes, lang),
      updatedAt: lesson.updatedAt,
      status,
      to,
      actions: [
        publishAction(status, lang, async () => {
          const done = await switchPublished({
            title: nameOf(lesson),
            original: networkingLessons.some((l) => l.id === lesson.id),
            status,
            checks: checksOfLesson(lesson, lang),
            save: (next) => saveNetworkingLesson(withStatus(lesson, next)),
            openEditor: () => navigate(`${to}?publish=1`),
            lang,
          });
          if (done) changed();
        }),
        deleteAction(lang, async () => {
            const ok = await confirmDelete({
              title: t(`Delete "${nameOf(lesson)}"?`, `حذف «${nameOf(lesson)}»؟`),
              message: networkingLessons.some((l) => l.id === lesson.id)
                ? t(
                    'Your edited copy is removed for good, and the built-in lesson comes back in its place.',
                    'ستُحذف نسختك المعدّلة نهائيًا، ويعود الدرس المدمج مكانها.'
                  )
                : t(
                    'This networking lesson and its simulation will be permanently removed.',
                    'سيُحذف درس الشبكات هذا ومحاكاته نهائيًا.'
                  ),
              lang,
            });
            if (!ok) return;
            deleteNetworkingLesson(lesson.id);
            changed();
          }),
      ],
    };
  };

  /** A lesson someone else wrote, standing in one of my units. */
  const guestRow = (lesson: NetworkingLesson): ListRow => ({
    key: lesson.id,
    title: nameOf(lesson),
    subtitle: t(`By ${creditOf(lesson).displayName}`, `بقلم ${creditOf(lesson).displayName}`),
    length: minutes(lesson.estimatedMinutes, lang),
    dateText: '',
    status: 'published',
    guest: true,
  });

  const mine = new Map(lessons.map((l) => [l.id, l]));
  const live = new Map(getNetworkingLessons().map((l) => [l.id, l]));
  const isLive = (id: string) => live.has(id);
  const placed = new Set<string>();

  const unitGroups: ListGroup[] = units.map((unit) => {
    const rows: ListRow[] = [];
    for (const id of unit.lessonIds) {
      if (placed.has(id)) continue;
      const own = mine.get(id);
      const other = own ? undefined : live.get(id);
      if (!own && !other) continue;
      placed.add(id);
      rows.push(own ? lessonRow(own) : guestRow(other!));
    }
    const status = statusOf(unit);
    const to = `/creators/networking/units/edit/${unit.id}`;
    return {
      key: unit.id,
      name: unitName(unit),
      meta: t(
        `Unit ${unit.order}, ${count(unit.lessonIds.length, 'lesson', 'en')}`,
        `المرحلة ${unit.order}، ${count(unit.lessonIds.length, 'lesson', 'ar')}`
      ),
      status,
      edit: { label: t('Edit unit', 'تعديل المرحلة'), to },
      actions: [
        publishAction(status, lang, async () => {
          const done = await switchPublished({
            title: unitName(unit),
            status,
            checks: checksOfUnit(unit, lang, isLive),
            save: (next) => saveNetworkingUnit(withStatus(unit, next)),
            openEditor: () => navigate(`${to}?publish=1`),
            lang,
          });
          if (done) changed();
        }),
        deleteAction(lang, async () => {
            const ok = await confirmDelete({
              title: t(`Delete the unit "${unitName(unit)}"?`, `حذف مرحلة «${unitName(unit)}»؟`),
              message: t(
                'Its lessons stay as they are, and learners find them under More lessons.',
                'تبقى دروسها كما هي ويجدها المتعلمون ضمن الدروس الأخرى.'
              ),
              lang,
            });
            if (!ok) return;
            deleteNetworkingUnit(unit.id);
            changed();
          }, t('Delete unit', 'حذف المرحلة')),
      ],
      rows,
      add: canCreate
        ? { label: t('Add a lesson to this unit', 'أضف درسًا إلى هذه المرحلة'), to: `/creators/networking/new?unit=${unit.id}` }
        : undefined,
      emptyText: t('No lessons in this unit yet.', 'لا دروس في هذه المرحلة بعد.'),
    };
  });

  const loose = lessons.filter((l) => !placed.has(l.id)).sort(byNewest);
  const looseGroup: ListGroup[] = loose.length
    ? [
        {
          key: 'loose',
          name: units.length ? t('Not in a unit', 'خارج المراحل') : undefined,
          meta: units.length ? t('Shown to learners after the units', 'تظهر للمتعلمين بعد المراحل') : undefined,
          rows: loose.map(lessonRow),
          add: !units.length && canCreate ? { label: t('Add a lesson', 'أضف درسًا'), to: type.newRoute } : undefined,
        },
      ]
    : [];

  /* ── Shared with me ── */

  const sharedGroups: ListGroup[] = shared.data.map((share) => {
    const who = ownerName(share.owner, lang);
    const ownerId = share.owner?.id ?? '';
    const open = (lesson: CreatorNetworkingLesson, publish = false) => {
      const stash: AdminNetworkingStash = { id: lesson.id, ownerId, ownerName: who, lesson };
      stashSet(ADMIN_NETWORKING_STASH, JSON.stringify(stash));
      navigate(`/creators/networking/edit/${lesson.id}?shared=1${publish ? '&publish=1' : ''}`);
    };
    return {
      key: share.grantId,
      name: t(`From ${who}`, `من ${who}`),
      meta: share.owner?.username ? `@${share.owner.username}` : undefined,
      actions: [
        leaveAction(lang, async () => {
            if (await leaveShare(share, BUCKET_LABEL[BUCKET][lang], lang)) shared.reload();
          }),
      ],
      rows: share.items
        .slice()
        .sort(byNewest)
        .map((lesson) => {
          const status = statusOf(lesson);
          return {
            key: lesson.id,
            title: nameOf(lesson),
            subtitle: pickText(lesson.description, lang),
            words: wordsOf(lesson),
            length: minutes(lesson.estimatedMinutes, lang),
            updatedAt: lesson.updatedAt,
            status,
            open: () => open(lesson),
            actions: [
              publishAction(status, lang, async () => {
                const done = await switchPublished({
                  title: nameOf(lesson),
                  status,
                  checks: checksOfLesson(lesson, lang),
                  save: (next) => saveSharedItem(ownerId, BUCKET, withStatus(lesson, next)),
                  openEditor: () => open(lesson, true),
                  lang,
                });
                if (done) shared.reload();
              }),
              deleteAction(lang, async () => {
                  const ok = await confirmDelete({
                    title: t(`Delete "${nameOf(lesson)}"?`, `حذف «${nameOf(lesson)}»؟`),
                    message: t(`It will be permanently removed from ${who}'s content.`, `سيُحذف نهائيًا من محتوى ${who}.`),
                    lang,
                  });
                  if (!ok) return;
                  try {
                    await deleteSharedItem(ownerId, BUCKET, lesson.id);
                    shared.reload();
                  } catch (err) {
                    await sayFailed(err, lang);
                  }
                }),
            ],
          };
        }),
      emptyText: t('Nothing in it yet.', 'لا يوجد شيء فيها بعد.'),
    };
  });

  /* ── Everyone (admins) ── */

  const openPublished = (lesson: AdminPublishedNetworkingLesson, publish = false) => {
    const tail = publish ? 'publish=1' : '';
    if (lesson._ownerId === user?._id) {
      navigate(`/creators/networking/edit/${lesson.id}${tail && `?${tail}`}`);
      return;
    }
    const stash: AdminNetworkingStash = { id: lesson.id, ownerId: lesson._ownerId, ownerName: lesson._ownerName, lesson: withoutOwner(lesson) };
    stashSet(ADMIN_NETWORKING_STASH, JSON.stringify(stash));
    navigate(`/creators/networking/edit/${lesson.id}?admin=1${tail && `&${tail}`}`);
  };

  const openUnit = (unit: AdminPublishedNetworkingUnit, publish = false) => {
    const tail = publish ? 'publish=1' : '';
    if (unit._ownerId === user?._id) {
      navigate(`/creators/networking/units/edit/${unit.id}${tail && `?${tail}`}`);
      return;
    }
    const stash: AdminUnitStash = { id: unit.id, ownerId: unit._ownerId, ownerName: unit._ownerName, unit: withoutOwner(unit) };
    stashSet(ADMIN_UNIT_STASH, JSON.stringify(stash));
    navigate(`/creators/networking/units/edit/${unit.id}?admin=1${tail && `&${tail}`}`);
  };

  const switchForeign = async (opts: Parameters<typeof switchAnyone>[0]) => {
    if (!(await switchAnyone(opts))) return;
    changed();
    everyone.reload();
  };

  const everyoneGroups: ListGroup[] = [];
  if (everyone.data.units.length) {
    everyoneGroups.push({
      key: 'units',
      name: t('Units', 'المراحل'),
      rows: everyone.data.units
        .map((unit) => ({ unit, status: statusOf(unit), updatedAt: unit.updatedAt }))
        .sort((a, b) => pendingFirst(a, b) || (Number(a.unit.order) || 0) - (Number(b.unit.order) || 0))
        .map(({ unit, status }) => {
          const own = unit._ownerId === user?._id;
          const by = ownerLabel(unit._ownerId, unit._ownerName, user?._id, lang);
          return {
            key: `${unit._ownerId}-${unit.id}`,
            title: unitName(unit),
            subtitle: t(
              `${own ? 'By you' : `By ${by}`}, ${count(unit.lessonIds.length, 'lesson', 'en')}`,
              `${own ? 'بقلمك' : `بقلم ${by}`}، ${count(unit.lessonIds.length, 'lesson', 'ar')}`
            ),
            icon: ListOrdered,
            updatedAt: unit.updatedAt,
            status,
            open: () => openUnit(unit),
            actions: [
              publishAction(status, lang, () =>
                switchForeign({
                  mine: own,
                  author: by,
                  title: unitName(unit),
                  status,
                  checks: checksOfUnit(unit, lang, isLive),
                  save: (next) => {
                    const saved = withStatus(withoutOwner(unit), next);
                    if (own) saveNetworkingUnit(saved);
                    else return saveItemAsAdmin(unit._ownerId, 'networking-units', saved);
                  },
                  openEditor: () => openUnit(unit, true),
                  lang,
                })
              ),
            ],
          };
        }),
    });
  }
  if (everyone.data.lessons.length) {
    everyoneGroups.push({
      key: 'lessons',
      name: everyone.data.units.length ? t('Lessons', 'الدروس') : undefined,
      rows: everyone.data.lessons
        .map((lesson) => ({ lesson, status: statusOf(lesson), updatedAt: lesson.updatedAt }))
        .sort((a, b) => pendingFirst(a, b) || byNewest(a, b))
        .map(({ lesson, status }) => {
          const own = lesson._ownerId === user?._id;
          return {
            key: `${lesson._ownerId}-${lesson.id}`,
            title: nameOf(lesson),
            subtitle: own ? t('By you', 'بقلمك') : t(`By ${lesson._ownerName}`, `بقلم ${lesson._ownerName}`),
            length: minutes(lesson.estimatedMinutes, lang),
            updatedAt: lesson.updatedAt,
            status,
            open: () => openPublished(lesson),
            actions: [
              publishAction(status, lang, () =>
                switchForeign({
                  mine: own,
                  author: lesson._ownerName,
                  title: nameOf(lesson),
                  status,
                  checks: checksOfLesson(lesson, lang),
                  save: (next) => {
                    const saved = withStatus(withoutOwner(lesson), next);
                    if (own) saveNetworkingLesson(saved);
                    else return saveItemAsAdmin(lesson._ownerId, BUCKET, saved);
                  },
                  openEditor: () => openPublished(lesson, true),
                  lang,
                })
              ),
            ],
          };
        }),
    });
  }

  /* ── Built-in ──
   * One that has been edited is listed as what it now is, an ordinary lesson. */
  const replaced = new Set([...lessons.map((l) => l.id), ...everyone.data.lessons.map((l) => l.id)]);
  const builtin = networkingLessons.filter((l) => !replaced.has(l.id));

  const scopes: ListScope[] = [
    {
      id: 'mine',
      groups: [...unitGroups, ...looseGroup],
      empty: {
        title: t("You haven't written a networking lesson yet", 'لم تكتب درس شبكات بعد'),
        text: t(
          'A lesson is a page of text, with a quiz and a simulation of packets on the move if you want them.',
          'الدرس صفحة نصية، ويمكن أن ترافقها أسئلة ومحاكاة لحركة الحزم.'
        ),
        action: canCreate ? (
          <Link to={type.newRoute} className={btnPrimary}>
            {t('Write the first one', 'اكتب أول درس')}
          </Link>
        ) : undefined,
      },
    },
    {
      id: 'shared',
      groups: sharedGroups,
      state: shared.state,
      retry: shared.reload,
      note: sharedGroups.length
        ? t(
            "You have the owner's rights here: edit, publish and delete. The original author stays on the content.",
            'لديك هنا صلاحيات المالك: التعديل والنشر والحذف. يبقى اسم المؤلف الأصلي على المحتوى.'
          )
        : undefined,
      empty: { title: t('Nobody has shared their lessons with you yet', 'لم يشارك أحد دروسه معك بعد') },
    },
    ...(networkingLessons.length
      ? [
          {
            id: 'builtin' as const,
            groups: builtin.length
              ? [
                  {
                    key: 'builtin',
                    rows: builtin.map((lesson) => ({
                      key: lesson.id,
                      title: nameOf(lesson),
                      subtitle: pickText(lesson.description, lang),
                      words: wordsOf(lesson),
                      length: minutes(lesson.estimatedMinutes, lang),
                      dateText: t('Built-in', 'مدمج'),
                      status: 'published' as const,
                      to: isAdmin ? `/creators/networking/edit/${lesson.id}?builtin=1` : undefined,
                    })),
                  },
                ]
              : [],
            note: isAdmin
              ? t(
                  'These came with the Academy. Updating one creates an editable copy that replaces the original for everyone.',
                  'هذه الدروس جاءت مع الأكاديمية. تحديث أحدها ينشئ نسخة قابلة للتعديل تحل محل الأصل للجميع.'
                )
              : t('These came with the Academy. Only an admin can change them.', 'هذه الدروس جاءت مع الأكاديمية، ولا يغيّرها إلا المشرف.'),
            empty: { title: t('Every built-in lesson has been edited, and is listed under its author', 'عُدّلت كل الدروس المدمجة وتظهر لدى أصحابها') },
          },
        ]
      : []),
    ...(isAdmin
      ? [
          {
            id: 'everyone' as const,
            groups: everyoneGroups,
            state: everyone.state,
            retry: everyone.reload,
            note: t(
              "Everything that is live or sent for review, whoever wrote it. Editing keeps the author's name on it. Drafts stay private to their author.",
              'كل ما هو منشور أو مُرسل للمراجعة، مهما كان مؤلفه. يبقى اسم المؤلف عند التعديل، وتبقى المسودات خاصة بأصحابها.'
            ),
            empty: { title: t('Nothing is published or in review yet', 'لا يوجد شيء منشور أو قيد المراجعة بعد') },
          },
        ]
      : []),
  ];

  return (
    <StudioList
      type={type}
      scopes={scopes}
      controls={
        canCreate && (
          <>
            <ShareTab bucket={BUCKET} label={BUCKET_LABEL[BUCKET][lang]} onChange={shared.reload} />
            <Link to="/creators/networking/units/new" className={btnSecond}>
              <ListOrdered size={16} aria-hidden /> {t('New unit', 'مرحلة جديدة')}
            </Link>
          </>
        )
      }
      primary={canCreate ? { label: type.create[lang], to: type.newRoute } : undefined}
    />
  );
};

export default NetworkingCreator;
