import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import ShareTab from '../../components/creators/ShareTab';
import StudioList, { type ListGroup, type ListRow, type ListScope } from '../../components/creators/studio/StudioList';
import { btnPrimary } from '../../components/creators/studio/ui';
import { studioType, type StudioTypeId } from '../../components/creators/studio/studioTypes';
import { count, hours } from '../../components/creators/studio/format';
import { checksOfModule } from '../../components/creators/studio/checks';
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
import { confirmDialog } from '../../components/ui/ConfirmHost';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';
import { hasPerm } from '../../services/permissions';
import { fundamentalModules, type FundamentalModule } from '../../data/fundamentalsData';
import { builtinToEditableModule, type BuiltinAnswers } from '../../data/builtinCourse';
import { api } from '../../services/api';
import { fetchAllModeratableModulesForAdmin, saveModuleAsAdmin, type AdminPublishedModule } from '../../services/creatorDataService';
import { statusOf, type CreatorFundamentalModule } from '../../services/creatorTypes';
import { deleteSharedItem, saveSharedItem, BUCKET_LABEL } from '../../services/collabService';
import { stashSet } from '../../services/studioStash';
import { pickText } from '../../services/contentLang';
import { MODULE_STUDIOS, type ModuleKind } from './moduleKinds';

const TYPE_OF: Record<ModuleKind, StudioTypeId> = { os: 'os', standalone: 'module' };

/** OS Modules and Modules: one list, two catalogs. */
const ModuleListPage: React.FC<{ kind: ModuleKind }> = ({ kind }) => {
  const studio = MODULE_STUDIOS[kind];
  const type = studioType(TYPE_OF[kind]);
  const { bucket, route } = studio;
  const navigate = useNavigate();
  const { lang } = useLang();
  const { user } = useAuth();
  const t = (en: string, ar: string) => (lang === 'ar' ? ar : en);
  const canCreate = hasPerm(user, studio.permission);
  const isAdmin = user?.role === 'admin';
  const [, redraw] = useState(0);
  const changed = () => redraw((n) => n + 1);

  const modules = studio.getAll();
  const shared = useRemote(loadShares<CreatorFundamentalModule>(bucket), []);
  const everyone = useRemote<AdminPublishedModule[]>(
    isAdmin ? async () => (await fetchAllModeratableModulesForAdmin()).filter((m) => m._bucket === bucket) : null,
    []
  );

  const nameOf = (mod: { title: { en: string; ar: string } }) => pickText(mod.title, lang) || t('Untitled module', 'وحدة بلا عنوان');
  const sizeOf = (mod: CreatorFundamentalModule | FundamentalModule) => {
    const labs = mod.totalLabs ?? 0;
    // A lab counts as a stop in totalLessons, and is named on its own here.
    const lessons = Math.max(0, mod.totalLessons - labs);
    return [count(lessons, 'lesson', lang), ...(labs ? [count(labs, 'lab', lang)] : [])].join(t(', ', '، '));
  };

  /** Someone else's module goes to the editor by way of a stash, since it is
   *  not in this account's own content. */
  const openForeign = (mod: CreatorFundamentalModule, ownerId: string, who: string, how: 'admin' | 'shared', publish = false) => {
    stashSet('academy-admin-module-edit', JSON.stringify({ id: mod.id, ownerId, ownerName: who, bucket, module: mod }));
    navigate(`${route}/edit/${mod.id}?${how}=1${publish ? '&publish=1' : ''}`);
  };

  /* ── Mine ── */
  const mine: ListRow[] = modules
    .slice()
    .sort(byNewest)
    .map((mod) => {
      const status = statusOf(mod);
      const to = `${route}/edit/${mod.id}`;
      return {
        key: mod.id,
        title: nameOf(mod),
        subtitle: sizeOf(mod),
        words: `${mod.title.en} ${mod.title.ar} ${mod.tags?.join(' ') ?? ''}`,
        length: hours(mod.estimatedHours, lang),
        updatedAt: mod.updatedAt,
        status,
        to,
        actions: [
          publishAction(status, lang, async () => {
            const done = await switchPublished({
              title: nameOf(mod),
              original: fundamentalModules.some((m) => m.id === mod.id),
              status,
              checks: checksOfModule(mod, lang),
              save: (next) => studio.save(withStatus(mod, next)),
              openEditor: () => navigate(`${to}?publish=1`),
              lang,
            });
            if (done) changed();
          }),
          deleteAction(lang, async () => {
            const ok = await confirmDelete({
              title: t(`Delete "${nameOf(mod)}"?`, `حذف «${nameOf(mod)}»؟`),
              message: fundamentalModules.some((m) => m.id === mod.id)
                ? t(
                    'Your edited copy is removed for good, and the built-in module comes back in its place.',
                    'ستُحذف نسختك المعدّلة نهائيًا، وتعود الوحدة المدمجة مكانها.'
                  )
                : t('This module, its lessons and its labs will be permanently removed.', 'ستُحذف هذه الوحدة ودروسها ومختبراتها نهائيًا.'),
              lang,
            });
            if (!ok) return;
            studio.remove(mod.id);
            changed();
          }),
        ],
      };
    });

  /* ── Shared with me ── */
  const sharedGroups: ListGroup[] = shared.data.map((share) => {
    const who = ownerName(share.owner, lang);
    const ownerId = share.owner?.id ?? '';
    return {
      key: share.grantId,
      name: t(`From ${who}`, `من ${who}`),
      meta: share.owner?.username ? `@${share.owner.username}` : undefined,
      actions: [
        leaveAction(lang, async () => {
          if (await leaveShare(share, BUCKET_LABEL[bucket][lang], lang)) shared.reload();
        }),
      ],
      emptyText: t('Nothing in it yet.', 'لا يوجد شيء فيها بعد.'),
      rows: share.items
        .slice()
        .sort(byNewest)
        .map((mod) => {
          const status = statusOf(mod);
          return {
            key: mod.id,
            title: nameOf(mod),
            subtitle: sizeOf(mod),
            length: hours(mod.estimatedHours, lang),
            updatedAt: mod.updatedAt,
            status,
            open: () => openForeign(mod, ownerId, who, 'shared'),
            actions: [
              publishAction(status, lang, async () => {
                const done = await switchPublished({
                  title: nameOf(mod),
                  status,
                  checks: checksOfModule(mod, lang),
                  save: (next) => saveSharedItem(ownerId, bucket, withStatus(mod, next)),
                  openEditor: () => openForeign(mod, ownerId, who, 'shared', true),
                  lang,
                });
                if (done) shared.reload();
              }),
              deleteAction(lang, async () => {
                const ok = await confirmDelete({
                  title: t(`Delete "${nameOf(mod)}"?`, `حذف «${nameOf(mod)}»؟`),
                  message: t(`It will be permanently removed from ${who}'s content.`, `ستُحذف نهائيًا من محتوى ${who}.`),
                  lang,
                });
                if (!ok) return;
                try {
                  await deleteSharedItem(ownerId, bucket, mod.id);
                  shared.reload();
                } catch (err) {
                  await sayFailed(err, lang);
                }
              }),
            ],
          };
        }),
    };
  });

  /* ── Everyone (admins) ── */
  const openPublished = (mod: AdminPublishedModule, publish = false) => {
    if (mod._ownerId === user?._id) navigate(`${route}/edit/${mod.id}${publish ? '?publish=1' : ''}`);
    else openForeign(withoutOwner(mod), mod._ownerId, mod._ownerName, 'admin', publish);
  };
  const everyoneRows: ListRow[] = everyone.data
    .map((mod) => ({ mod, status: statusOf(mod), updatedAt: mod.updatedAt }))
    .sort((a, b) => pendingFirst(a, b) || byNewest(a, b))
    .map(({ mod, status }) => {
      const own = mod._ownerId === user?._id;
      return {
        key: `${mod._ownerId}-${mod.id}`,
        title: nameOf(mod),
        subtitle: own ? t('By you', 'بقلمك') : t(`By ${mod._ownerName}`, `بقلم ${mod._ownerName}`),
        length: hours(mod.estimatedHours, lang),
        updatedAt: mod.updatedAt,
        status,
        open: () => openPublished(mod),
        actions: [
          publishAction(status, lang, async () => {
            const done = await switchAnyone({
              mine: own,
              author: mod._ownerName,
              title: nameOf(mod),
              status,
              checks: checksOfModule(mod, lang),
              save: (next) => {
                const saved = withStatus(withoutOwner(mod), next);
                if (own) studio.save(saved);
                else return saveModuleAsAdmin(mod._ownerId, bucket, saved);
              },
              openEditor: () => openPublished(mod, true),
              lang,
            });
            if (!done) return;
            changed();
            everyone.reload();
          }),
        ],
      };
    });

  /* ── Built-in ── */
  const ships = fundamentalModules.filter((m) => m.category === studio.category && kind !== 'standalone');
  const replaced = new Set([...modules.map((m) => m.id), ...everyone.data.map((m) => m.id)]);

  /** A built-in course opens as an editable copy, with the quiz answers the
   *  bundle leaves out fetched from the server. */
  const openBuiltin = async (mod: FundamentalModule) => {
    let answers: BuiltinAnswers;
    try {
      const { quizzes } = await api.get<{ quizzes: Record<string, BuiltinAnswers> }>('/content/admin/builtin-answers');
      answers = quizzes[mod.id] ?? {};
    } catch {
      await confirmDialog({
        title: t("This module couldn't be opened", 'تعذّر فتح الوحدة'),
        message: t(
          "Its quiz answers didn't load from the server, and it can't be edited without them. Try again.",
          'تعذّر تحميل إجابات الاختبارات من الخادم، ولا يمكن تعديل الوحدة بدونها. حاول مجددًا.'
        ),
        confirmLabel: t('OK', 'حسنًا'),
        cancelLabel: t('Close', 'إغلاق'),
        tone: 'default',
      });
      return;
    }
    stashSet('academy-builtin-module-edit', JSON.stringify({ id: mod.id, module: builtinToEditableModule(mod, answers) }));
    navigate(`${route}/edit/${mod.id}?builtin=1`);
  };
  const builtinRows: ListRow[] = ships
    .filter((m) => !replaced.has(m.id))
    .map((mod) => ({
      key: mod.id,
      title: nameOf(mod),
      subtitle: pickText(mod.description, lang),
      length: hours(mod.estimatedHours, lang),
      dateText: t('Built-in', 'مدمج'),
      status: 'published',
      open: isAdmin ? () => openBuiltin(mod) : undefined,
    }));

  const one = (rows: ListRow[], add?: ListGroup['add']): ListGroup[] => (rows.length ? [{ key: 'all', rows, add }] : []);

  const scopes: ListScope[] = [
    {
      id: 'mine',
      groups: one(mine, canCreate ? { label: t('Add a module', 'أضف وحدة'), to: type.newRoute } : undefined),
      empty: {
        title: t("You haven't made a module here yet", 'لم تنشئ وحدة هنا بعد'),
        text: t(
          'A module is chapters of lessons, with quizzes, videos and hands-on labs where you want them.',
          'الوحدة فصول من الدروس، ومعها اختبارات وفيديوهات ومختبرات عملية حيث تريد.'
        ),
        action: canCreate ? (
          <Link to={type.newRoute} className={btnPrimary}>
            {t('Start one', 'ابدأ وحدة')}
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
      empty: { title: t('Nobody has shared their modules with you yet', 'لم يشارك أحد وحداته معك بعد') },
    },
    ...(ships.length
      ? [
          {
            id: 'builtin' as const,
            groups: one(builtinRows),
            note: isAdmin
              ? t(
                  'These came with the Academy. Updating one creates an editable copy that replaces the original for everyone.',
                  'هذه الوحدات جاءت مع الأكاديمية. تحديث إحداها ينشئ نسخة قابلة للتعديل تحل محل الأصل للجميع.'
                )
              : t('These came with the Academy. Only an admin can change them.', 'هذه الوحدات جاءت مع الأكاديمية، ولا يغيّرها إلا المشرف.'),
            empty: { title: t('Every built-in module has been edited, and is listed under its author', 'عُدّلت كل الوحدات المدمجة وتظهر لدى أصحابها') },
          },
        ]
      : []),
    ...(isAdmin
      ? [
          {
            id: 'everyone' as const,
            groups: one(everyoneRows),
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
      controls={canCreate && <ShareTab bucket={bucket} label={BUCKET_LABEL[bucket][lang]} onChange={shared.reload} />}
      primary={canCreate ? { label: type.create[lang], to: type.newRoute } : undefined}
    />
  );
};

export default ModuleListPage;
