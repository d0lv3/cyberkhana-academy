import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import ShareTab from '../../components/creators/ShareTab';
import StudioList, { type ListGroup, type ListRow, type ListScope } from '../../components/creators/studio/StudioList';
import { btnPrimary } from '../../components/creators/studio/ui';
import { studioType } from '../../components/creators/studio/studioTypes';
import { count, hours } from '../../components/creators/studio/format';
import { checksOfPath } from '../../components/creators/studio/checks';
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
import { buildCatalogIndex } from '../../data/pathCatalog';
import {
  deletePath,
  fetchAllModeratablePathsForAdmin,
  getCreatorPaths,
  saveItemAsAdmin,
  savePath,
  type AdminPublishedPath,
} from '../../services/creatorDataService';
import { statusOf, type CreatorPath } from '../../services/creatorTypes';
import { deleteSharedItem, saveSharedItem, BUCKET_LABEL } from '../../services/collabService';
import { stashSet } from '../../services/studioStash';
import { pickText } from '../../services/contentLang';
import { SHARED_PATH_STASH, type SharedPathStash } from './sharedPathStash';

const type = studioType('path');

const PathsCreator: React.FC = () => {
  const navigate = useNavigate();
  const { lang } = useLang();
  const { user } = useAuth();
  const t = (en: string, ar: string) => (lang === 'ar' ? ar : en);
  const canCreate = hasPerm(user, 'paths');
  const isAdmin = user?.role === 'admin';
  const [, redraw] = useState(0);
  const changed = () => redraw((n) => n + 1);

  const paths = getCreatorPaths();
  const catalog = useMemo(() => buildCatalogIndex(), []);
  const live = (key: string) => catalog.has(key);

  const shared = useRemote(loadShares<CreatorPath>('paths'), []);
  const everyone = useRemote<AdminPublishedPath[]>(isAdmin ? fetchAllModeratablePathsForAdmin : null, []);

  const nameOf = (path: CreatorPath) => pickText(path.title, lang) || t('Untitled path', 'مسار بلا عنوان');
  const about = (path: CreatorPath) => {
    const steps = count(path.steps.length, 'step', lang);
    if (!path.exam?.enabled) return steps;
    return path.certificate?.enabled
      ? t(`${steps}, final exam and certificate`, `${steps}، واختبار نهائي وشهادة`)
      : t(`${steps}, final exam`, `${steps}، واختبار نهائي`);
  };

  const openForeign = (path: CreatorPath, ownerId: string, who: string, how: 'admin' | 'shared', publish = false) => {
    const stash: SharedPathStash = { id: path.id, ownerId, ownerName: who, path };
    stashSet(SHARED_PATH_STASH, JSON.stringify(stash));
    navigate(`/creators/paths/edit/${path.id}?${how}=1${publish ? '&publish=1' : ''}`);
  };

  /* ── Mine ── */
  const mine: ListRow[] = paths
    .slice()
    .sort(byNewest)
    .map((path) => {
      const status = statusOf(path);
      const to = `/creators/paths/edit/${path.id}`;
      return {
        key: path.id,
        title: nameOf(path),
        subtitle: about(path),
        words: `${path.title.en} ${path.title.ar} ${path.tags?.join(' ') ?? ''}`,
        length: hours(path.estimatedHours, lang),
        updatedAt: path.updatedAt,
        status,
        to,
        actions: [
          publishAction(status, lang, async () => {
            const done = await switchPublished({
              title: nameOf(path),
              status,
              checks: checksOfPath(path, lang, live),
              save: (next) => savePath(withStatus(path, next)),
              openEditor: () => navigate(`${to}?publish=1`),
              lang,
            });
            if (done) changed();
          }),
          deleteAction(lang, async () => {
            const ok = await confirmDelete({
              title: t(`Delete "${nameOf(path)}"?`, `حذف «${nameOf(path)}»؟`),
              message: t(
                'This path will be permanently removed. The content in it stays where it is.',
                'سيُحذف هذا المسار نهائيًا، ويبقى المحتوى الذي فيه كما هو.'
              ),
              lang,
            });
            if (!ok) return;
            deletePath(path.id);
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
          if (await leaveShare(share, BUCKET_LABEL.paths[lang], lang)) shared.reload();
        }),
      ],
      emptyText: t('Nothing in it yet.', 'لا يوجد شيء فيها بعد.'),
      rows: share.items
        .slice()
        .sort(byNewest)
        .map((path) => {
          const status = statusOf(path);
          return {
            key: path.id,
            title: nameOf(path),
            subtitle: about(path),
            length: hours(path.estimatedHours, lang),
            updatedAt: path.updatedAt,
            status,
            open: () => openForeign(path, ownerId, who, 'shared'),
            actions: [
              publishAction(status, lang, async () => {
                const done = await switchPublished({
                  title: nameOf(path),
                  status,
                  checks: checksOfPath(path, lang, live),
                  save: (next) => saveSharedItem(ownerId, 'paths', withStatus(path, next)),
                  openEditor: () => openForeign(path, ownerId, who, 'shared', true),
                  lang,
                });
                if (done) shared.reload();
              }),
              deleteAction(lang, async () => {
                const ok = await confirmDelete({
                  title: t(`Delete "${nameOf(path)}"?`, `حذف «${nameOf(path)}»؟`),
                  message: t(`It will be permanently removed from ${who}'s content.`, `سيُحذف نهائيًا من محتوى ${who}.`),
                  lang,
                });
                if (!ok) return;
                try {
                  await deleteSharedItem(ownerId, 'paths', path.id);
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
  const openPublished = (path: AdminPublishedPath, publish = false) => {
    if (path._ownerId === user?._id) navigate(`/creators/paths/edit/${path.id}${publish ? '?publish=1' : ''}`);
    else openForeign(withoutOwner(path), path._ownerId, path._ownerName, 'admin', publish);
  };
  const everyoneRows: ListRow[] = everyone.data
    .map((path) => ({ path, status: statusOf(path), updatedAt: path.updatedAt }))
    .sort((a, b) => pendingFirst(a, b) || byNewest(a, b))
    .map(({ path, status }) => {
      const own = path._ownerId === user?._id;
      return {
        key: `${path._ownerId}-${path.id}`,
        title: nameOf(path),
        subtitle: own ? t('By you', 'بقلمك') : t(`By ${path._ownerName}`, `بقلم ${path._ownerName}`),
        length: hours(path.estimatedHours, lang),
        updatedAt: path.updatedAt,
        status,
        open: () => openPublished(path),
        actions: [
          publishAction(status, lang, async () => {
            const done = await switchAnyone({
              mine: own,
              author: path._ownerName,
              title: nameOf(path),
              status,
              checks: checksOfPath(path, lang, live),
              save: (next) => {
                const saved = withStatus(withoutOwner(path), next);
                if (own) savePath(saved);
                else return saveItemAsAdmin(path._ownerId, 'paths', saved);
              },
              openEditor: () => openPublished(path, true),
              lang,
            });
            if (!done) return;
            changed();
            everyone.reload();
          }),
        ],
      };
    });

  const scopes: ListScope[] = [
    {
      id: 'mine',
      groups: mine.length
        ? [{ key: 'all', rows: mine, add: canCreate ? { label: t('Add a path', 'أضف مسارًا'), to: type.newRoute } : undefined }]
        : [],
      empty: {
        title: t("You haven't made a path yet", 'لم تنشئ مسارًا بعد'),
        text: t(
          'A path puts published content in the order it should be learned. It can end in an exam and a certificate.',
          'يرتّب المسار المحتوى المنشور بالترتيب الذي ينبغي تعلمه، ويمكن أن ينتهي باختبار وشهادة.'
        ),
        action: canCreate ? (
          <Link to={type.newRoute} className={btnPrimary}>
            {t('Plan one', 'ابدأ مسارًا')}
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
      empty: { title: t('Nobody has shared their paths with you yet', 'لم يشارك أحد مساراته معك بعد') },
    },
    ...(isAdmin
      ? [
          {
            id: 'everyone' as const,
            groups: everyoneRows.length ? [{ key: 'all', rows: everyoneRows }] : [],
            state: everyone.state,
            retry: everyone.reload,
            note: t(
              "Everything that is live or sent for review, whoever made it. Editing keeps the author's name on it. Drafts stay private to their author.",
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
      controls={canCreate && <ShareTab bucket="paths" label={BUCKET_LABEL.paths[lang]} onChange={shared.reload} />}
      primary={canCreate ? { label: type.create[lang], to: type.newRoute } : undefined}
    />
  );
};

export default PathsCreator;
