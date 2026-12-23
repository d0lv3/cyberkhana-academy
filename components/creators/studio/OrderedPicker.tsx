import React, { useEffect, useId, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Search, X } from 'lucide-react';
import { useTr } from '../module-editor/fields';
import { Section } from './form';
import { controlCls } from './ui';

/* ─── Putting things in order ───
 *
 * A unit is lessons in order, and a path is steps in order, so both are built
 * the same way: what is in it at the top, what could be added underneath.
 */

export interface PickerRow {
  key: string;
  title: string;
  /** Beside the title: how long it takes, or who wrote it. */
  detail?: string;
  /** Something to know before counting on it. */
  note?: string;
  icon: React.ElementType;
  color: string;
}

interface OrderedPickerProps {
  /** Over what has been picked. */
  title: string;
  hint: string;
  empty: string;
  picked: PickerRow[];
  /** The picked keys, in their new order. */
  onChange: (keys: string[]) => void;
  addTitle: string;
  searchLabel: string;
  /** What can still be added. Whatever is picked already is left out here. */
  groups: { label?: string; rows: PickerRow[] }[];
  /** Said when there is nothing to add from at all. */
  nothing: string;
}

const moveBtn =
  'flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg text-[#9aa5bf] outline-none transition-colors hover:bg-[#182235] hover:text-[#f3f6ff] focus-visible:ring-2 focus-visible:ring-[#00a859] disabled:opacity-25 disabled:hover:bg-transparent touch:h-11 touch:w-11';

const OrderedPicker: React.FC<OrderedPickerProps> = ({
  title,
  hint,
  empty,
  picked,
  onChange,
  addTitle,
  searchLabel,
  groups,
  nothing,
}) => {
  const tr = useTr();
  const id = useId();
  const [query, setQuery] = useState('');
  const [said, setSaid] = useState('');
  const list = useRef<HTMLOListElement>(null);
  /* Which button has the keyboard after the row under it has moved. */
  const follow = useRef<{ key: string; dir: 'up' | 'down' } | null>(null);

  useEffect(() => {
    const at = follow.current;
    follow.current = null;
    if (!at) return;
    const row = [...(list.current?.children ?? [])].find((el) => (el as HTMLElement).dataset.key === at.key);
    const button = (dir: string) => row?.querySelector<HTMLButtonElement>(`[data-move="${dir}"]`);
    // At either end one of the two is off, so the other one takes over.
    const wanted = button(at.dir);
    (wanted && !wanted.disabled ? wanted : button(at.dir === 'up' ? 'down' : 'up'))?.focus();
  }, [picked]);

  const keys = picked.map((row) => row.key);
  const move = (index: number, by: -1 | 1) => {
    const next = [...keys];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    follow.current = { key: keys[index], dir: by < 0 ? 'up' : 'down' };
    onChange(next);
    setSaid(tr(`${picked[index].title}, now number ${index + by + 1}`, `${picked[index].title}، ترتيبه الآن ${index + by + 1}`));
  };
  const remove = (index: number) => {
    onChange(keys.filter((_, i) => i !== index));
    setSaid(tr(`${picked[index].title} removed`, `أُزيل ${picked[index].title}`));
  };
  const add = (row: PickerRow) => {
    onChange([...keys, row.key]);
    setSaid(tr(`${row.title} added as number ${keys.length + 1}`, `أُضيف ${row.title} بترتيب ${keys.length + 1}`));
  };

  const has = new Set(keys);
  const wanted = query.trim().toLowerCase();
  const total = groups.reduce((n, group) => n + group.rows.length, 0);
  const left = groups
    .map((group) => ({ ...group, rows: group.rows.filter((row) => !has.has(row.key)) }))
    .filter((group) => group.rows.length > 0);
  const shown = left
    .map((group) => ({ ...group, rows: group.rows.filter((row) => !wanted || row.title.toLowerCase().includes(wanted)) }))
    .filter((group) => group.rows.length > 0);

  return (
    <>
      <Section title={title} hint={hint}>
        {picked.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[#2f3d57] px-5 py-8 text-center text-sm text-[#9aa5bf]">{empty}</p>
        ) : (
          <ol ref={list} className="space-y-2">
            {picked.map((row, index) => (
              <li
                key={row.key}
                data-key={row.key}
                className="flex min-h-[60px] items-center gap-3 rounded-xl border border-[#263248] bg-[#0d1420] py-1.5 pe-1.5 ps-3.5"
              >
                <span aria-hidden className="w-5 flex-shrink-0 text-center text-sm font-semibold text-[#9aa5bf]">
                  {index + 1}
                </span>
                <row.icon size={18} aria-hidden className="flex-shrink-0" style={{ color: row.color }} />
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-sm font-semibold leading-snug text-[#f3f6ff]">
                    <bdi>{row.title}</bdi>
                  </span>
                  {row.note ? (
                    <span className="mt-0.5 block text-[13px] leading-snug text-[#f3a43a]">{row.note}</span>
                  ) : (
                    row.detail && (
                      <span className="mt-0.5 block text-[13px] leading-snug text-[#8592ad]">
                        <bdi>{row.detail}</bdi>
                      </span>
                    )
                  )}
                </span>
                <span className="flex flex-shrink-0">
                  <button type="button" data-move="up" disabled={index === 0} onClick={() => move(index, -1)} aria-label={tr(`Move ${row.title} up`, `نقل ${row.title} للأعلى`)} className={moveBtn}>
                    <ArrowUp size={16} aria-hidden />
                  </button>
                  <button type="button" data-move="down" disabled={index === picked.length - 1} onClick={() => move(index, 1)} aria-label={tr(`Move ${row.title} down`, `نقل ${row.title} للأسفل`)} className={moveBtn}>
                    <ArrowDown size={16} aria-hidden />
                  </button>
                  <button type="button" onClick={() => remove(index)} aria-label={tr(`Remove ${row.title}`, `إزالة ${row.title}`)} className={`${moveBtn} hover:!text-[#ff9a9a]`}>
                    <X size={16} aria-hidden />
                  </button>
                </span>
              </li>
            ))}
          </ol>
        )}
        <p aria-live="polite" className="sr-only">
          {said}
        </p>
      </Section>

      <Section title={addTitle}>
        {total === 0 ? (
          <p className="text-sm text-[#9aa5bf]">{nothing}</p>
        ) : left.length === 0 ? (
          <p className="text-sm text-[#9aa5bf]">{tr('Everything there is has been added.', 'أُضيف كل ما هو متاح.')}</p>
        ) : (
          <>
            <div className="relative">
              <Search size={16} aria-hidden className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-[#7c8aa6]" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchLabel}
                aria-label={searchLabel}
                className={`${controlCls} w-full !ps-10`}
              />
            </div>
            {shown.length === 0 ? (
              <p className="py-4 text-center text-sm text-[#9aa5bf]">{tr('Nothing matches that.', 'لا شيء يطابق بحثك.')}</p>
            ) : (
              <div className="custom-scrollbar -me-2 max-h-[460px] space-y-5 overflow-y-auto pe-2">
                {shown.map((group, g) => (
                  <div key={group.label ?? g} role="group" aria-labelledby={group.label ? `${id}-g${g}` : undefined}>
                    {group.label && (
                      <h3 id={`${id}-g${g}`} className="mb-2 text-[13px] font-semibold text-[#9aa5bf]">
                        {group.label}
                      </h3>
                    )}
                    <ul className="space-y-1.5">
                      {group.rows.map((row) => (
                        <li key={row.key}>
                          <button
                            type="button"
                            onClick={() => add(row)}
                            className="group/add flex min-h-[48px] w-full items-center gap-3.5 rounded-[10px] border border-[#263248] px-3.5 py-2 text-start outline-none transition-colors hover:border-[#354562] hover:bg-[#162034] focus-visible:ring-2 focus-visible:ring-[#00a859]"
                          >
                            <row.icon size={17} aria-hidden className="flex-shrink-0" style={{ color: row.color }} />
                            <span className="min-w-0 flex-1">
                              <span className="block break-words text-sm leading-snug text-[#d2d7e3]">
                                <bdi>{row.title}</bdi>
                              </span>
                              {(row.note || row.detail) && (
                                <span className={`mt-0.5 block text-[13px] leading-snug ${row.note ? 'text-[#f3a43a]' : 'text-[#8592ad]'}`}>
                                  <bdi>{row.note || row.detail}</bdi>
                                </span>
                              )}
                            </span>
                            <Plus size={17} aria-hidden className="flex-shrink-0 text-[#9aa5bf] transition-colors group-hover/add:text-[#74dfac]" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </Section>
    </>
  );
};

export default OrderedPicker;
