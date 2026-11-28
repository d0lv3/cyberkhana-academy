import React, { useEffect, useMemo, useState } from 'react';
import { Check, Trash2 } from 'lucide-react';
import EnhancedCard from '../../ui/EnhancedCard';
import { confirmDialog } from '../../ui/ConfirmHost';
import SpotlightCard from '../../dashboard/SpotlightCard';
import { resolveSpotlightTarget, spotlightChoices } from '../../dashboard/spotlightTarget';
import { api } from '../../../services/api';
import {
  SPOTLIGHT_MAX_DAYS,
  SPOTLIGHT_MESSAGE_MAX,
  type AdminSpotlight,
  type SpotlightKind,
  type SpotlightLabel,
} from '../../../backend/src/shared/spotlight';
import { dateLocale } from './chartKit';
import { useAdminFetch } from './useAdminFetch';
import { CardHead, TabError, TabLoading } from './TabStates';

const DAY_MS = 24 * 60 * 60 * 1000;
/** A <select> value for a course, or for Fundamentals. */
const refValue = (kind: SpotlightKind, id: string) => `${kind}:${id}`;
const parseRef = (v: string): { kind: SpotlightKind; id: string } | null => {
  const at = v.indexOf(':');
  const kind = v.slice(0, at);
  return (kind === 'path' || kind === 'module') && at > 0 ? { kind, id: v.slice(at + 1) } : null;
};
/** 'YYYY-MM-DD' in the admin's own calendar. */
const localDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const field =
  'w-full rounded-lg border border-[#263248] bg-[#0a0f18] px-3 py-2 text-sm text-[#d2d7e3] placeholder:text-[#7c8aa6] focus:border-[#00a859]/50 focus:outline-none';

/**
 * Where an admin chooses the Spotlight and the course new members start
 * with. The preview is the card members will see, drawn from this browser's
 * own content, in the language the admin is using.
 */
const SpotlightEditor: React.FC<{ ar: boolean; refreshKey?: number }> = ({ ar, refreshKey = 0 }) => {
  const lang = ar ? 'ar' : 'en';
  const { data, error, reload } = useAdminFetch<AdminSpotlight>('/admin/spotlight', refreshKey);
  const choices = useMemo(() => spotlightChoices(), [data]);

  const [course, setCourse] = useState('');
  const [label, setLabel] = useState<SpotlightLabel>('new');
  const [messageEn, setMessageEn] = useState('');
  const [messageAr, setMessageAr] = useState('');
  const [endDay, setEndDay] = useState('');
  const [startHere, setStartHere] = useState('fundamentals');
  const [saving, setSaving] = useState<'spot' | 'clear' | 'start' | null>(null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  // Fill the form from what is saved, each time it is loaded again.
  useEffect(() => {
    if (!data) return;
    const s = data.spotlight;
    setCourse(s ? refValue(s.kind, s.id) : '');
    setLabel(s?.label ?? 'new');
    setMessageEn(s?.message.en ?? '');
    setMessageAr(s?.message.ar ?? '');
    setEndDay(s?.endsAt && !data.ended ? localDay(new Date(s.endsAt)) : '');
    setStartHere(data.startHere.kind === 'fundamentals' ? 'fundamentals' : refValue(data.startHere.kind, data.startHere.id));
  }, [data]);

  if (!data) return error ? <TabError ar={ar} error={error} onRetry={() => void reload()} /> : <TabLoading ar={ar} />;

  const chosen = parseRef(course);
  const target = chosen ? resolveSpotlightTarget(chosen) : null;
  const today = new Date();
  const minDay = localDay(new Date(today.getTime() + DAY_MS));
  const maxDay = localDay(new Date(today.getTime() + (SPOTLIGHT_MAX_DAYS - 1) * DAY_MS));
  const fmt = (iso: string) => new Date(iso).toLocaleDateString(dateLocale(ar), { day: 'numeric', month: 'short', year: 'numeric' });
  const titleOf = (t: { en: string; ar: string }) => (ar ? t.ar || t.en : t.en || t.ar);
  const savedTitle = data.spotlight
    ? (() => {
        const found = choices.find((c) => c.kind === data.spotlight!.kind && c.id === data.spotlight!.id);
        return found ? titleOf(found.title) : data.spotlight.title || data.spotlight.id;
      })()
    : null;

  const fail = (err: unknown) =>
    setNotice({ tone: 'error', text: err instanceof Error ? err.message : String(err) });

  const publish = async () => {
    if (!chosen) {
      setNotice({ tone: 'error', text: ar ? 'اختر مسارًا أو وحدة أولًا.' : 'Choose a path or module first.' });
      return;
    }
    setSaving('spot');
    setNotice(null);
    try {
      await api.put('/admin/spotlight', {
        spotlight: {
          kind: chosen.kind,
          id: chosen.id,
          label,
          message: { en: messageEn, ar: messageAr },
          // The end of the chosen day, in the admin's own time.
          endsAt: endDay ? new Date(`${endDay}T23:59:59`).toISOString() : null,
        },
      });
      setNotice({ tone: 'ok', text: ar ? 'نُشر. سيراه الأعضاء خلال دقيقة.' : 'Published. Members will see it within a minute.' });
      await reload();
    } catch (err) {
      fail(err);
    } finally {
      setSaving(null);
    }
  };

  const clear = async () => {
    const ok = await confirmDialog({
      title: ar ? 'إزالة المختار؟' : 'Remove the spotlight?',
      message: ar ? 'لن يظهر لأي عضو بعد الآن.' : 'No member will see it any more.',
      confirmLabel: ar ? 'إزالة' : 'Remove',
      tone: 'danger',
    });
    if (!ok) return;
    setSaving('clear');
    setNotice(null);
    try {
      await api.put('/admin/spotlight', { spotlight: null });
      setNotice({ tone: 'ok', text: ar ? 'أُزيل.' : 'Removed.' });
      await reload();
    } catch (err) {
      fail(err);
    } finally {
      setSaving(null);
    }
  };

  const saveStartHere = async () => {
    const ref = parseRef(startHere);
    setSaving('start');
    setNotice(null);
    try {
      await api.put('/admin/spotlight/start-here', { startHere: ref ?? { kind: 'fundamentals' } });
      setNotice({ tone: 'ok', text: ar ? 'حُفظت نقطة البداية.' : 'Starting point saved.' });
      await reload();
    } catch (err) {
      fail(err);
    } finally {
      setSaving(null);
    }
  };

  const status = !data.spotlight
    ? ar ? 'لا يوجد مختار الآن.' : 'Nothing in the spotlight.'
    : data.ended
      ? ar ? `انتهى ظهور «${savedTitle}» في ${fmt(data.spotlight.endsAt!)}.` : `"${savedTitle}" stopped showing on ${fmt(data.spotlight.endsAt!)}.`
      : data.spotlight.endsAt
        ? ar ? `«${savedTitle}» ظاهر حتى ${fmt(data.spotlight.endsAt)}.` : `"${savedTitle}" is showing until ${fmt(data.spotlight.endsAt)}.`
        : ar ? `«${savedTitle}» ظاهر حتى تزيله.` : `"${savedTitle}" is showing until you remove it.`;

  const options = (
    <>
      <optgroup label={ar ? 'المسارات' : 'Paths'}>
        {choices.filter((c) => c.kind === 'path').map((c) => (
          <option key={refValue(c.kind, c.id)} value={refValue(c.kind, c.id)}>{titleOf(c.title)}</option>
        ))}
      </optgroup>
      <optgroup label={ar ? 'الوحدات' : 'Modules'}>
        {choices.filter((c) => c.kind === 'module').map((c) => (
          <option key={refValue(c.kind, c.id)} value={refValue(c.kind, c.id)}>{titleOf(c.title)}</option>
        ))}
      </optgroup>
    </>
  );

  return (
    <EnhancedCard padding="lg">
      <CardHead
        title={ar ? 'المختار للأعضاء' : 'Spotlight'}
        sub={
          ar
            ? 'مسار أو وحدة تضعها أمام كل الأعضاء في لوحتهم، تحت «تابع من حيث توقفت».'
            : 'One path or module put in front of every member on their dashboard, under "Continue where you left off".'
        }
      />
      <p className="mb-4 text-xs text-[#d2d7e3]" role="status">{status}</p>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-4">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#9aa5bf]">{ar ? 'المسار أو الوحدة' : 'Path or module'}</span>
            <select className={field} value={course} onChange={(e) => setCourse(e.target.value)}>
              <option value="">{ar ? 'اختر...' : 'Choose...'}</option>
              {options}
            </select>
          </label>

          <div>
            <span className="mb-1 block text-xs font-semibold text-[#9aa5bf]">{ar ? 'الوسم' : 'Label'}</span>
            <div role="group" aria-label={ar ? 'الوسم' : 'Label'} className="inline-flex rounded-lg border border-[#263248] bg-[#0d1421] p-1">
              {(['new', 'recommended'] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  aria-pressed={label === l}
                  onClick={() => setLabel(l)}
                  className={`min-h-9 rounded-md px-3 text-xs font-semibold transition-colors touch:min-h-tap ${
                    label === l ? 'bg-[#1a2332] text-[#f3f6ff]' : 'text-[#8592ad] hover:text-[#d2d7e3]'
                  }`}
                >
                  {l === 'new' ? (ar ? 'جديد' : 'New') : ar ? 'مقترح' : 'Recommended'}
                </button>
              ))}
            </div>
          </div>

          {(
            [
              { key: 'en', value: messageEn, set: setMessageEn, dir: 'ltr', label: ar ? 'الرسالة بالإنجليزية' : 'Message in English' },
              { key: 'ar', value: messageAr, set: setMessageAr, dir: 'rtl', label: ar ? 'الرسالة بالعربية' : 'Message in Arabic' },
            ] as const
          ).map((m) => (
            <label key={m.key} className="block">
              <span className="mb-1 flex items-baseline justify-between text-xs font-semibold text-[#9aa5bf]">
                {m.label}
                <span className="font-normal text-[#7c8aa6]" dir="ltr">
                  {m.value.length}/{SPOTLIGHT_MESSAGE_MAX}
                </span>
              </span>
              <input
                className={field}
                dir={m.dir}
                value={m.value}
                maxLength={SPOTLIGHT_MESSAGE_MAX}
                onChange={(e) => m.set(e.target.value)}
                placeholder={m.key === 'en' ? 'Our new module on web attacks is live' : 'وحدتنا الجديدة عن هجمات الويب متاحة الآن'}
              />
            </label>
          ))}
          <p className="text-[11px] text-[#7c8aa6]">
            {ar ? 'اختيارية. نص فقط، بلا روابط. إن تركتها فارغة يظهر وصف المسار أو الوحدة.' : 'Optional. Plain text, no links. Left empty, the course description shows instead.'}
          </p>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#9aa5bf]">{ar ? 'يظهر حتى' : 'Show until'}</span>
            <input type="date" className={field} value={endDay} min={minDay} max={maxDay} onChange={(e) => setEndDay(e.target.value)} />
            <span className="mt-1 block text-[11px] text-[#7c8aa6]">
              {ar ? 'اتركه فارغًا ليبقى حتى تزيله.' : 'Leave empty to keep it until you remove it.'}
            </span>
          </label>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void publish()}
              disabled={saving !== null}
              className="inline-flex min-h-tap items-center gap-2 rounded-lg bg-[#00a859] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#00924d] disabled:opacity-60"
            >
              <Check size={15} aria-hidden />
              {saving === 'spot' ? (ar ? 'جارٍ النشر...' : 'Publishing...') : ar ? 'انشر' : 'Publish'}
            </button>
            {data.spotlight && (
              <button
                type="button"
                onClick={() => void clear()}
                disabled={saving !== null}
                className="inline-flex min-h-tap items-center gap-2 rounded-lg border border-[#263248] px-4 text-sm font-semibold text-[#d2d7e3] transition-colors hover:border-red-500/40 hover:text-red-300 disabled:opacity-60"
              >
                <Trash2 size={15} aria-hidden />
                {ar ? 'إزالة' : 'Remove'}
              </button>
            )}
          </div>
        </div>

        <div>
          <span className="mb-2 block text-xs font-semibold text-[#9aa5bf]">{ar ? 'كما سيراه الأعضاء' : 'What members will see'}</span>
          {target ? (
            <SpotlightCard spotlight={{ label, message: { en: messageEn, ar: messageAr } }} target={target} lang={lang} preview />
          ) : (
            <p className="rounded-2xl border border-dashed border-[#263248] px-4 py-6 text-center text-xs text-[#7c8aa6]">
              {chosen
                ? ar ? 'هذا المحتوى غير منشور الآن، فلن يراه الأعضاء.' : "This content isn't published now, so members wouldn't see it."
                : ar ? 'اختر مسارًا أو وحدة لترى المعاينة.' : 'Choose a path or module to see the preview.'}
            </p>
          )}
        </div>
      </div>

      <div className="mt-6 border-t border-[#263248]/60 pt-5">
        <span className="block text-xs font-semibold text-[#d2d7e3]">{ar ? 'نقطة البداية للأعضاء الجدد' : 'Where new members start'}</span>
        <p className="mb-2 mt-0.5 text-[11px] text-[#7c8aa6]">
          {ar ? 'ما تقترحه بطاقة «ابدأ من هنا» الكبيرة على من لم يبدأ بعد.' : 'What the big "Start here" card offers members who have not started anything yet.'}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <select className={`${field} sm:w-auto sm:min-w-[16rem]`} value={startHere} onChange={(e) => setStartHere(e.target.value)} aria-label={ar ? 'نقطة البداية' : 'Starting point'}>
            <option value="fundamentals">{ar ? 'الأساسيات (الافتراضي)' : 'Fundamentals (default)'}</option>
            {options}
          </select>
          <button
            type="button"
            onClick={() => void saveStartHere()}
            disabled={saving !== null}
            className="inline-flex min-h-tap items-center gap-2 rounded-lg border border-[#263248] px-4 text-sm font-semibold text-[#d2d7e3] transition-colors hover:border-[#00a859]/40 disabled:opacity-60"
          >
            {saving === 'start' ? (ar ? 'جارٍ الحفظ...' : 'Saving...') : ar ? 'احفظ' : 'Save'}
          </button>
        </div>
      </div>

      {notice && (
        <p
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={`mt-4 text-xs ${notice.tone === 'error' ? 'text-red-300' : 'text-[#2fbf5b]'}`}
        >
          <span dir="auto">{notice.text}</span>
        </p>
      )}
    </EnhancedCard>
  );
};

export default SpotlightEditor;
