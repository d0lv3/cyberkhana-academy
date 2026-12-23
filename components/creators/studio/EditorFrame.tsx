import React, { useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Check as CheckIcon,
  ChevronDown,
  Columns2,
  Eye,
  EyeOff,
  Languages,
  Loader2,
  RotateCcw,
  Send,
  Undo2,
} from 'lucide-react';
import { confirmDialog } from '../../ui/ConfirmHost';
import { useLang } from '../../../contexts/LangContext';
import type { Lang } from '../../../services/contentLang';
import { STATUS_META, type ContentStatus } from '../../../services/creatorTypes';
import { STATUS_LOOK } from '../StatusBadge';
import CheckLines from './CheckLines';
import { blockers, type Check } from './checks';
import { timeAgo } from './format';
import type { StudioType } from './studioTypes';
import { btnPrimary, btnQuiet, btnSecond, Dialog, Menu, MoreMenu, useDismiss, type MenuAction } from './ui';
import type { SavePhase, StudioEditor } from './useStudioEditor';

/* ─── Every editor in the Studio ───
 *
 * Where the item sits, what it is called, how it stands, the language it is
 * being written in, what learners will see, and the way out to them: the same
 * things in the same places, whatever is being written. An editor brings its
 * fields, split over a few tabs, and nothing else.
 */

export interface EditorTab {
  id: string;
  label: string;
}

export interface EditorLanguage {
  lang: Lang;
  /** What the item is written in, the main one first. */
  languages: Lang[];
  onChange: (lang: Lang) => void;
  /** Show the other language's text under each field. */
  compare: boolean;
  onCompare: (compare: boolean) => void;
  /** Offered when it is written in one language only. */
  onAdd?: () => void;
}

export interface EditorPreview {
  lang: Lang;
  /** Nothing is written in that language, so this is the other one's text. */
  borrowed?: boolean;
  title?: string;
  body: React.ReactNode;
}

interface EditorFrameProps {
  editor: StudioEditor;
  type: StudioType;
  icon?: React.ElementType;
  /** Between the list and the item: the unit or the module it is in. */
  place?: { label: string; to?: string };
  title: string;
  /** Said until it has a title. */
  untitled: string;
  tabs?: EditorTab[];
  tab?: string;
  onTab?: (id: string) => void;
  checks: Check[];
  /** What the checklist offers beside a line, in place of "Fix". */
  checkActions?: Record<string, { label: string; busy?: boolean; /** It leads somewhere else on the page. */ closes?: boolean; run: () => void }>;
  language?: EditorLanguage;
  preview?: EditorPreview;
  /** Its form needs the width, so the preview is off until it is asked for. */
  roomy?: boolean;
  /** Whose item this is, or anything else to know before changing it. */
  notice?: React.ReactNode;
  /** Its page in the Academy, once there is one. */
  learnerHref?: string;
  /** Anything else that can be done with it. */
  menu?: MenuAction[];
  /** The button that makes an item which does not make itself. */
  createLabel?: string;
  /** False for something that is only ever live: a built-in language. */
  stages?: boolean;
  /** It is an edited copy of something that ships with the Academy, which is
   *  what learners go back to when the copy is taken down. */
  original?: boolean;
  children: React.ReactNode;
}

const WIDE = '(min-width: 1280px)';
const PREVIEW_KEY = 'studio-preview';

function useWide(): boolean {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches);
  useEffect(() => {
    const query = window.matchMedia(WIDE);
    const onChange = () => setWide(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return wide;
}

/** Beside the form where there is room for both, and remembered. In place of
 *  the form where there is not, and only for as long as it is being looked at. */
function usePreview(roomy: boolean): { wide: boolean; on: boolean; toggle: () => void; close: () => void } {
  const wide = useWide();
  const key = roomy ? `${PREVIEW_KEY}-roomy` : PREVIEW_KEY;
  const [beside, setBeside] = useState(() => {
    try {
      const chosen = localStorage.getItem(key);
      return chosen ? chosen === 'on' : !roomy;
    } catch {
      return !roomy;
    }
  });
  const [instead, setInstead] = useState(false);
  return {
    wide,
    on: wide ? beside : instead,
    toggle: () => {
      if (!wide) {
        setInstead(!instead);
        return;
      }
      setBeside(!beside);
      try {
        localStorage.setItem(key, beside ? 'off' : 'on');
      } catch {
        /* the choice lasts for this visit */
      }
    },
    close: () => setInstead(false),
  };
}

const SaveLine: React.FC<{ phase: SavePhase }> = ({ phase }) => {
  const { lang } = useLang();
  const t = (en: string, ar: string) => (lang === 'ar' ? ar : en);
  const words: Record<SavePhase, string> = {
    empty: t('Saves itself as a draft once you start', 'يُحفظ تلقائيًا كمسودة فور أن تبدأ'),
    uncreated: t('Not created yet', 'لم تُنشأ بعد'),
    saving: t('Saving', 'جارٍ الحفظ'),
    saved: t('Saved', 'محفوظ'),
    retrying: t('Saved on this device, waiting for the connection', 'محفوظ على هذا الجهاز بانتظار الاتصال'),
    failed: t('Not saved', 'لم يُحفظ'),
    live: t('Learners see this version', 'يرى المتعلمون هذه النسخة'),
    ahead: t('Changes not live yet', 'تغييرات لم تُنشر بعد'),
  };
  const color = phase === 'ahead' || phase === 'retrying' ? '#f3a43a' : phase === 'failed' ? '#ff9a9a' : '#9aa5bf';
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 text-[13px]" style={{ color }} data-save-phase={phase}>
      {phase === 'saving' && <Loader2 size={13} aria-hidden className="flex-shrink-0 animate-spin" />}
      {(phase === 'saved' || phase === 'live') && <CheckIcon size={14} aria-hidden className="flex-shrink-0 text-[#2fbf7d]" />}
      {words[phase]}
    </span>
  );
};

/** Where the item stands, and the ways it can go back or on from there. */
const StatusMenu: React.FC<{ status: ContentStatus; actions: MenuAction[] }> = ({ status, actions }) => {
  const { lang } = useLang();
  const look = STATUS_LOOK[status];
  const label = lang === 'ar' ? STATUS_META[status].labelAr : STATUS_META[status].label;
  return (
    <Menu
      actions={actions}
      align="start"
      width={244}
      trigger={({ open, ...props }) => (
        <button
          type="button"
          {...props}
          aria-label={lang === 'ar' ? `الحالة: ${label}` : `Status: ${label}`}
          className="group -my-2 flex min-h-[44px] items-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[#00a859]"
        >
          <span
            className="inline-flex min-h-[26px] items-center gap-1 rounded-full border pe-2 ps-3 text-xs font-semibold transition-[filter] group-hover:brightness-125"
            style={{ color: look.text, backgroundColor: look.ground, borderColor: look.border }}
          >
            {label}
            <ChevronDown size={13} aria-hidden className={`transition-transform ${open ? 'rotate-180' : ''}`} />
          </span>
        </button>
      )}
    />
  );
};

const LanguageSwitch: React.FC<{ language: EditorLanguage }> = ({ language }) => {
  const { lang: ui } = useLang();
  const t = (en: string, ar: string) => (ui === 'ar' ? ar : en);
  const { lang, languages, onChange, compare, onCompare, onAdd } = language;
  if (languages.length < 2) {
    if (!onAdd) return null;
    return (
      <button type="button" onClick={onAdd} className={btnSecond}>
        <Languages size={16} aria-hidden /> {languages[0] === 'ar' ? t('Add English', 'أضف الإنجليزية') : t('Add Arabic', 'أضف العربية')}
      </button>
    );
  }
  const other = languages.find((l) => l !== lang) ?? 'en';
  const beside =
    other === 'ar'
      ? t('Show the Arabic under each field', 'إظهار العربية تحت كل حقل')
      : t('Show the English under each field', 'إظهار الإنجليزية تحت كل حقل');
  return (
    <div className="flex items-center gap-1.5">
      <div
        role="group"
        aria-label={t('Language you are writing in', 'اللغة التي تكتب بها')}
        className="flex gap-1 rounded-xl border border-[#263248] bg-[#0b1019] p-[3px]"
      >
        {languages.map((l) => (
          <button
            key={l}
            type="button"
            lang={l}
            aria-pressed={lang === l}
            onClick={() => onChange(l)}
            className={`min-h-[36px] rounded-lg px-3 text-[13px] font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#00a859] touch:min-h-[42px] ${
              lang === l ? 'bg-[#1f2a3e] text-[#f3f6ff]' : 'text-[#9aa5bf] hover:text-[#d2d7e3]'
            }`}
          >
            {l === 'ar' ? 'العربية' : 'English'}
          </button>
        ))}
      </div>
      <button
        type="button"
        aria-pressed={compare}
        aria-label={beside}
        title={beside}
        onClick={() => onCompare(!compare)}
        className={`flex h-11 w-11 items-center justify-center rounded-[10px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#00a859] ${
          compare ? 'bg-[#10271f] text-[#74dfac]' : 'text-[#9aa5bf] hover:bg-[#182235] hover:text-[#f3f6ff]'
        }`}
      >
        <Columns2 size={17} aria-hidden />
      </button>
    </div>
  );
};

const EditorFrame: React.FC<EditorFrameProps> = ({
  editor,
  type,
  icon,
  place,
  title,
  untitled,
  tabs = [],
  tab,
  onTab,
  checks,
  checkActions = {},
  language,
  preview,
  roomy = false,
  notice,
  learnerHref,
  menu = [],
  createLabel,
  stages = true,
  original = false,
  children,
}) => {
  const { lang: ui } = useLang();
  const t = (en: string, ar: string) => (ui === 'ar' ? ar : en);
  const { status, phase, ready, busy, dirty, created } = editor;
  const live = status === 'published';
  const Icon = icon ?? type.icon;
  const panelId = useId();
  const view = usePreview(roomy);
  const stops = blockers(checks);

  /* ── Publishing ── */
  const [asking, setAsking] = useState(false);
  /** They have tried to publish, so what is in the way is worth pointing at. */
  const [tried, setTried] = useState(false);
  const askBox = useRef<HTMLDivElement>(null);
  const askButton = useRef<HTMLButtonElement>(null);
  useDismiss(asking, askBox, (byKeyboard) => {
    setAsking(false);
    if (byKeyboard) askButton.current?.focus();
  });

  /* Sent here from a list or from Home to publish it. */
  const [params, setParams] = useSearchParams();
  const sent = params.get('publish') === '1';
  useEffect(() => {
    if (!sent || !ready) return;
    setAsking(true);
    setTried(true);
    editor.pass(() =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete('publish');
          return next;
        },
        { replace: true, state: { samePage: true } }
      )
    );
  }, [sent, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  const goLive = async () => {
    if (await editor.save('published')) {
      setAsking(false);
      setTried(false);
    }
  };
  const onPublish = () => {
    if (!created && createLabel) {
      setTried(true);
      if (stops.length) setAsking(true);
      else void editor.save('draft').then((ok) => ok && setTried(false));
      return;
    }
    // An update with nothing in its way needs no second question.
    if (live && !stops.length) {
      void goLive();
      return;
    }
    setTried(true);
    setAsking((v) => !v);
  };

  /* An admin reads other people's work, not their drafts, so once it is one
     again there is no coming back to this page. Better to be taken off it. */
  const navigate = useNavigate();
  const toDraft = async () => {
    if ((await editor.save('draft')) && params.get('admin') === '1') editor.pass(() => navigate(`${type.route}?from=everyone`));
  };

  const unpublish = async () => {
    const ok = await confirmDialog({
      title: t(`Unpublish "${title || untitled}"?`, `إلغاء نشر «${title || untitled}»؟`),
      message: original
        ? t(
            'Learners go back to the original that came with the Academy, and your version becomes a draft. Nothing you wrote is lost.',
            'يعود المتعلمون إلى النسخة الأصلية المرفقة بالأكاديمية، وتصبح نسختك مسودة. لن يضيع شيء مما كتبته.'
          )
        : t(
            'Learners stop seeing it, and it goes back to being a draft. Nothing you wrote is lost.',
            'لن يراه المتعلمون بعد ذلك، ويعود مسودة. لن يضيع شيء مما كتبته.'
          ),
      confirmLabel: t('Unpublish', 'إلغاء النشر'),
      cancelLabel: t('Keep it live', 'إبقاؤه منشورًا'),
    });
    if (ok) await toDraft();
  };

  const statusActions: MenuAction[] = [];
  if (status === 'draft') {
    statusActions.push({
      id: 'review',
      label: t('Send for review', 'إرسال للمراجعة'),
      icon: Send,
      run: () => editor.save('in_review'),
    });
  }
  if (status === 'in_review') {
    statusActions.push({
      id: 'draft',
      label: t('Move back to draft', 'إعادته إلى المسودات'),
      icon: Undo2,
      run: toDraft,
    });
  }
  if (live) statusActions.push({ id: 'unpublish', label: t('Unpublish', 'إلغاء النشر'), icon: EyeOff, run: unpublish });

  const discard = async () => {
    const ok = await confirmDialog({
      title: t('Discard these changes?', 'تجاهل هذه التغييرات؟'),
      message: t('This goes back to the version learners see now.', 'سيعود كل شيء إلى النسخة التي يراها المتعلمون الآن.'),
      confirmLabel: t('Discard changes', 'تجاهل التغييرات'),
      cancelLabel: t('Keep editing', 'متابعة التعديل'),
    });
    if (ok) editor.discard();
  };

  const more: MenuAction[] = [
    ...menu,
    ...(live && learnerHref
      ? [
          {
            id: 'open',
            label: t('Open its page', 'فتح صفحته'),
            icon: Eye,
            run: () => {
              window.open(learnerHref, '_blank', 'noopener');
            },
          },
        ]
      : []),
    ...(live && dirty ? [{ id: 'discard', label: t('Discard changes', 'تجاهل التغييرات'), icon: RotateCcw, danger: true, run: discard }] : []),
  ];

  /* The habit of saving is respected, though a draft has usually beaten it. */
  const keys = useRef({ editor, onPublish });
  keys.current = { editor, onPublish };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 's') return;
      event.preventDefault();
      const { editor: at, onPublish: publish } = keys.current;
      if (!at.ready || !at.dirty || at.busy) return;
      if (at.status === 'published') publish();
      else if (at.created) void at.save(at.status);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /* ── Tabs ── */
  const pointing = tried || status !== 'draft';
  const toFix = (id: string) => checks.some((c) => c.tab === id && !c.ok && ((c.required && pointing) || c.failed));
  const onTabKey = (event: React.KeyboardEvent, index: number) => {
    const forward = ui === 'ar' ? 'ArrowLeft' : 'ArrowRight';
    const back = ui === 'ar' ? 'ArrowRight' : 'ArrowLeft';
    let next = index;
    if (event.key === forward) next = (index + 1) % tabs.length;
    else if (event.key === back) next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    else return;
    event.preventDefault();
    onTab?.(tabs[next].id);
    document.getElementById(`${panelId}-tab-${tabs[next].id}`)?.focus();
  };
  const openTab = (id: string) => {
    view.close();
    onTab?.(id);
  };

  const showPreview = !!preview && view.on;
  const publishLabel = !created && createLabel ? createLabel : live ? t('Update', 'تحديث') : t('Publish', 'نشر');

  return (
    <div className="studio-editor min-w-0" data-editor-ready={ready}>
      <nav aria-label={t('Where this is', 'مكان هذا العنصر')} className="mb-2 flex min-h-[28px] flex-wrap items-center gap-x-2 text-[13px] text-[#9aa5bf]">
        <Link to={type.route} className="rounded py-1 outline-none transition-colors hover:text-[#f3f6ff] focus-visible:ring-2 focus-visible:ring-[#00a859]">
          {type.title[ui]}
        </Link>
        {place?.label && (
          <>
            <span aria-hidden>/</span>
            {place.to ? (
              <Link to={place.to} className="rounded py-1 outline-none transition-colors hover:text-[#f3f6ff] focus-visible:ring-2 focus-visible:ring-[#00a859]">
                <bdi>{place.label}</bdi>
              </Link>
            ) : (
              <bdi>{place.label}</bdi>
            )}
          </>
        )}
      </nav>

      {/* Pinned to the very top: a sticky box stops at the padding of the page
          it scrolls in, and the 32px above it would show what passes behind. */}
      <div className="mb-6 bg-[#0d1117] md:sticky md:-top-8 md:z-20 md:pt-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 pb-3">
          <div className="flex min-w-0 flex-[1_1_320px] items-start gap-3.5">
            <Icon size={24} aria-hidden className="mt-1 flex-shrink-0" style={{ color: type.color }} />
            <div className="min-w-0">
              <h1 className="break-words text-xl font-bold leading-snug text-[#f3f6ff] sm:text-2xl md:line-clamp-1">
                {title.trim() ? <bdi>{title}</bdi> : <span className="text-[#8592ad]">{untitled}</span>}
              </h1>
              <div className="mt-1 flex min-h-[28px] flex-wrap items-center gap-x-3 gap-y-1">
                {stages && created && <StatusMenu status={status} actions={statusActions} />}
                <SaveLine phase={phase} />
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* A row of its own on a phone, so what is left fits on one line. */}
            {language && (
              <div className="max-sm:w-full">
                <LanguageSwitch language={language} />
              </div>
            )}
            {preview && (
              <button type="button" aria-pressed={view.on} onClick={view.toggle} className={`${btnSecond} ${view.on ? '!border-[#1c5a40] !bg-[#10271f] !text-[#74dfac]' : ''}`}>
                <Eye size={16} aria-hidden /> {t('Preview', 'معاينة')}
              </button>
            )}
            <div ref={askBox} className="relative">
              <button
                ref={askButton}
                type="button"
                onClick={onPublish}
                disabled={!ready || busy || (live && !dirty)}
                aria-haspopup="dialog"
                aria-expanded={asking}
                className={btnPrimary}
              >
                {busy && <Loader2 size={15} aria-hidden className="animate-spin" />}
                {publishLabel}
              </button>
              {asking && (
                <div
                  role="dialog"
                  aria-label={publishLabel}
                  className="custom-scrollbar z-40 max-h-[70vh] overflow-y-auto rounded-2xl border border-[#2f3d57] bg-[#0e1522] p-5 text-start shadow-[0_18px_40px_rgba(0,0,0,0.5)] max-sm:fixed max-sm:inset-x-3 max-sm:bottom-[calc(76px+env(safe-area-inset-bottom,0px))] sm:absolute sm:end-0 sm:top-[calc(100%+8px)] sm:w-[400px]"
                >
                  <h2 className="text-[17px] font-semibold text-[#f3f6ff]">
                    {stops.length
                      ? t('Almost ready', 'أوشكت على الانتهاء')
                      : live
                        ? t('Ready to update', 'جاهز للتحديث')
                        : t('Ready to publish', 'جاهز للنشر')}
                  </h2>
                  <CheckLines
                    className="mt-3"
                    checks={checks}
                    action={(check) => {
                      const own = checkActions[check.id];
                      if (!own && !(check.tab && onTab)) return null;
                      return (
                        <button
                          type="button"
                          disabled={own?.busy}
                          onClick={() => {
                            if (!own || own.closes) {
                              setAsking(false);
                              view.close();
                            }
                            if (own) own.run();
                            else openTab(check.tab!);
                          }}
                          className="-my-1 inline-flex min-h-[44px] flex-shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-semibold text-[#74dfac] outline-none transition-colors hover:bg-[#182235] focus-visible:ring-2 focus-visible:ring-[#00a859] disabled:opacity-60"
                        >
                          {own?.busy && <Loader2 size={13} aria-hidden className="animate-spin" />}
                          {own?.label ?? (check.required ? t('Fix', 'أصلحه') : t('Open', 'افتحه'))}
                        </button>
                      );
                    }}
                  />
                  {editor.error && (
                    <p role="alert" className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[13px] leading-relaxed text-[#ffb4b4]">
                      {editor.error}
                    </p>
                  )}
                  {(created || !createLabel) && (
                    <div className="mt-4 flex flex-wrap gap-2.5">
                      <button type="button" onClick={() => void goLive()} disabled={stops.length > 0 || busy} className={btnPrimary}>
                        {busy && <Loader2 size={15} aria-hidden className="animate-spin" />}
                        {live ? t('Update now', 'تحديث الآن') : t('Publish now', 'نشر الآن')}
                      </button>
                      {status === 'draft' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void editor.save('in_review').then((ok) => ok && setAsking(false))}
                          className={btnSecond}
                        >
                          {t('Send for review', 'إرسال للمراجعة')}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
            {more.length > 0 && <MoreMenu actions={more} of={title || untitled} />}
          </div>
        </div>

        {tabs.length > 0 && (
          <div role="tablist" aria-label={t('Parts of this item', 'أجزاء هذا العنصر')} className="scroll-x flex gap-1 overflow-x-auto border-b border-[#263248]">
            {tabs.map((item, i) => {
              const on = item.id === tab;
              const fix = toFix(item.id);
              return (
                <button
                  key={item.id}
                  id={`${panelId}-tab-${item.id}`}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  aria-controls={on ? `${panelId}-panel` : undefined}
                  tabIndex={on ? 0 : -1}
                  onClick={() => openTab(item.id)}
                  onKeyDown={(e) => onTabKey(e, i)}
                  className={`relative flex min-h-[46px] flex-shrink-0 items-center gap-2 whitespace-nowrap px-4 text-sm font-semibold outline-none transition-colors after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] focus-visible:rounded-t-lg focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#00a859] ${
                    on ? 'text-[#f3f6ff] after:bg-[#00a859]' : 'text-[#9aa5bf] after:bg-transparent hover:text-[#d2d7e3]'
                  }`}
                >
                  {item.label}
                  {fix && <span className="rounded-md bg-[#3a2c17] px-1.5 py-0.5 text-[12px] font-semibold text-[#f3a43a]">{t('To fix', 'يحتاج إصلاحًا')}</span>}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {editor.error && !asking && (
        <div role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-[#ffd0d0]">
          <span className="min-w-0 flex-1">
            {t("This didn't save.", 'لم يُحفظ هذا.')} {editor.error}
          </span>
          <button type="button" onClick={() => (live ? onPublish() : void editor.save(status))} className={btnSecond}>
            <RotateCcw size={15} aria-hidden /> {t('Try again', 'أعد المحاولة')}
          </button>
        </div>
      )}
      {notice}
      {editor.restoredAt && (
        <EditorNote>
          <span className="min-w-0 flex-1">
            {t(
              `These are the changes you made ${timeAgo(editor.restoredAt, ui)}. Learners don't see them until you update.`,
              `هذه تغييراتك من ${timeAgo(editor.restoredAt, ui)}. لن يراها المتعلمون قبل أن تحدّث.`
            )}
          </span>
          <button type="button" onClick={() => void discard()} className="min-h-[36px] flex-shrink-0 rounded-lg px-2.5 font-semibold text-[#d2d7e3] outline-none hover:bg-[#1f2a3e] focus-visible:ring-2 focus-visible:ring-[#00a859] touch:min-h-tap">
            {t('Discard them', 'تجاهلها')}
          </button>
        </EditorNote>
      )}

      {!ready ? (
        <p role="status" className="flex items-center justify-center gap-3 rounded-2xl border border-[#263248] bg-[#121a2a] px-6 py-16 text-sm text-[#9aa5bf]">
          <Loader2 size={17} aria-hidden className="animate-spin" /> {t('Opening', 'جارٍ الفتح')}
        </p>
      ) : (
        <div className={showPreview && view.wide ? 'grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start gap-6' : ''}>
          {/* Hidden, not removed, behind a preview that takes its place: what
              is half typed into a field stays in it. */}
          <div
            id={`${panelId}-panel`}
            role={tabs.length ? 'tabpanel' : undefined}
            aria-labelledby={tabs.length ? `${panelId}-tab-${tab}` : undefined}
            hidden={showPreview && !view.wide}
            className="min-w-0 space-y-5"
          >
            {children}
          </div>
          {showPreview && (
            <aside
              aria-label={t('What learners see', 'ما يراه المتعلمون')}
              className={`min-w-0 overflow-hidden rounded-2xl border border-[#263248] bg-[#0b1019] ${view.wide ? 'sticky top-[118px]' : ''}`}
            >
              <div className="flex items-center justify-between gap-3 border-b border-[#1f2a3e] px-5 py-3 text-[13px] font-semibold text-[#b4bcd0]">
                <span>{t('What learners see', 'ما يراه المتعلمون')}</span>
                <span className="font-medium text-[#9aa5bf]">{preview.lang === 'ar' ? 'العربية' : 'English'}</span>
              </div>
              {preview.borrowed && (
                <p className="border-b border-[#1f2a3e] px-5 py-3 text-[13px] leading-relaxed text-[#f3a43a]">
                  {preview.lang === 'ar'
                    ? t('Not written in Arabic yet, so learners see the English.', 'لم يُكتب بالعربية بعد، فيرى المتعلمون الإنجليزية.')
                    : t('Not written in English yet, so learners see the Arabic.', 'لم يُكتب بالإنجليزية بعد، فيرى المتعلمون العربية.')}
                </p>
              )}
              <div
                dir={(preview.lang === 'ar') !== !!preview.borrowed ? 'rtl' : 'ltr'}
                className={`custom-scrollbar overflow-y-auto px-6 py-6 ${view.wide ? 'max-h-[calc(100dvh-270px)]' : ''}`}
              >
                {preview.title && <p className="mb-4 break-words text-[22px] font-bold leading-snug text-[#f3f6ff]">{preview.title}</p>}
                {preview.body}
              </div>
            </aside>
          )}
        </div>
      )}

      {editor.leaving && (
        <LeaveDialog
          editor={editor}
          onSave={() => {
            // Nothing goes out this way that Publish would have stopped.
            if ((live || !created) && stops.length) {
              void editor.leave('stay');
              setTried(true);
              setAsking(true);
            } else {
              void editor.leave('save');
            }
          }}
        />
      )}
    </div>
  );
};

/** A line about the item as a whole, above its fields. */
export const EditorNote: React.FC<{ children: React.ReactNode; icon?: React.ElementType }> = ({ children, icon: Icon }) => (
  <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-[#263248] bg-[#121a2a] px-4 py-2.5 text-[13px] leading-relaxed text-[#b4bcd0]">
    {Icon && <Icon size={16} aria-hidden className="flex-shrink-0 text-[#9aa5bf]" />}
    {children}
  </div>
);

const LeaveDialog: React.FC<{ editor: StudioEditor; onSave: () => void }> = ({ editor, onSave }) => {
  const { lang } = useLang();
  const t = (en: string, ar: string) => (lang === 'ar' ? ar : en);
  const live = editor.status === 'published';
  const [title, text, go, drop] = !editor.created
    ? [
        t("This hasn't been created yet", 'لم يُنشأ هذا بعد'),
        t('Create it now, or leave and lose what you filled in.', 'أنشئه الآن، أو غادر واخسر ما كتبته.'),
        t('Create and leave', 'إنشاء ومغادرة'),
        t('Leave without it', 'مغادرة بدونه'),
      ]
    : live
      ? [
          t("Your changes aren't live yet", 'تغييراتك لم تُنشر بعد'),
          t(
            'Learners still see the version you published before. Update it now, or leave and lose these changes.',
            'ما زال المتعلمون يرون النسخة المنشورة سابقًا. حدّثها الآن، أو غادر واخسر هذه التغييرات.'
          ),
          t('Update and leave', 'تحديث ومغادرة'),
          t('Discard changes', 'تجاهل التغييرات'),
        ]
      : [
          t("Your last changes didn't save", 'لم تُحفظ آخر تغييراتك'),
          editor.error ?? t('Try once more, or leave and lose them.', 'حاول مرة أخرى، أو غادر واخسرها.'),
          t('Try again and leave', 'إعادة المحاولة والمغادرة'),
          t('Discard changes', 'تجاهل التغييرات'),
        ];
  return (
    <Dialog role="alertdialog" label={title} onClose={() => void editor.leave('stay')}>
      <h2 className="text-lg font-semibold text-[#f3f6ff]">{title}</h2>
      <p className="mt-2 text-sm leading-relaxed text-[#b4bcd0]">{text}</p>
      <div className="mt-6 flex flex-wrap gap-2.5">
        <button type="button" data-autofocus onClick={onSave} className={btnPrimary}>
          {go}
        </button>
        <button type="button" onClick={() => void editor.leave('stay')} className={btnSecond}>
          {t('Keep editing', 'متابعة التعديل')}
        </button>
        <button type="button" onClick={() => void editor.leave('discard')} className={`${btnQuiet} !text-[#ff9a9a]`}>
          {drop}
        </button>
      </div>
    </Dialog>
  );
};

export default EditorFrame;
