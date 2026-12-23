import React, { useId, useRef } from 'react';
import { fieldCls, labelCls, useTr } from '../module-editor/fields';
import { slugFrom } from './format';
import { cardCls } from './ui';
import type { Difficulty } from '../../../types';

const DIFFICULTIES: [Difficulty, string][] = [
  ['Beginner', 'مبتدئ'],
  ['Easy', 'سهل'],
  ['Medium', 'متوسط'],
  ['Hard', 'صعب'],
  ['Expert', 'خبير'],
];

/* The parts of an editor's form that are not written in two languages. Those
   that are come from module-editor/fields. */

/** One card of an editor: a heading, and the fields that go together. */
export const Section: React.FC<{
  title?: string;
  hint?: React.ReactNode;
  /** Beside the heading. */
  action?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}> = ({ title, hint, action, children, className = '' }) => (
  <section className={`${cardCls} min-w-0 p-4 sm:p-[22px] ${className}`}>
    {(title || action) && (
      <div className={`flex items-start justify-between gap-4 max-sm:flex-wrap ${children ? 'mb-[18px]' : ''}`}>
        <div className="min-w-0">
          {title && <h2 className="text-base font-semibold text-[#f3f6ff]">{title}</h2>}
          {hint && <p className="mt-0.5 text-[13px] leading-relaxed text-[#9aa5bf]">{hint}</p>}
        </div>
        {action && <div className="flex-shrink-0">{action}</div>}
      </div>
    )}
    {children && <div className="space-y-[18px]">{children}</div>}
  </section>
);

/** Short fields, side by side where they fit. */
export const FieldRow: React.FC<{ children: React.ReactNode; min?: number }> = ({ children, min = 190 }) => (
  <div className="grid items-start gap-4" style={{ gridTemplateColumns: `repeat(auto-fit, minmax(min(${min}px, 100%), 1fr))` }}>
    {children}
  </div>
);

interface FieldProps {
  label: string;
  hint?: React.ReactNode;
  required?: boolean;
  problem?: string;
}

const Field: React.FC<FieldProps & { id: string; children: React.ReactNode }> = ({ id, label, hint, required, problem, children }) => (
  <div className="min-w-0">
    <label htmlFor={id} className={`${labelCls} mb-1.5`}>
      {label}
      {required && <span className="ms-1 text-[#00a859]">*</span>}
    </label>
    {children}
    {problem ? (
      <p id={`${id}-hint`} className="mt-1.5 text-[13px] leading-relaxed text-[#f3a43a]">
        {problem}
      </p>
    ) : (
      hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-[13px] leading-relaxed text-[#8592ad]">
          {hint}
        </p>
      )
    )}
  </div>
);

export const TextField: React.FC<
  FieldProps & {
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    disabled?: boolean;
    mono?: boolean;
    dir?: 'ltr' | 'rtl' | 'auto';
  }
> = ({ value, onChange, placeholder, disabled, mono, dir = 'auto', ...field }) => {
  const id = useId();
  return (
    <Field id={id} {...field}>
      <input
        id={id}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        dir={mono ? 'ltr' : dir}
        aria-describedby={field.hint || field.problem ? `${id}-hint` : undefined}
        className={`${fieldCls} ${mono ? 'font-mono' : ''} disabled:cursor-not-allowed disabled:opacity-60`}
      />
    </Field>
  );
};

export const NumberField: React.FC<FieldProps & { value: number; onChange: (value: number) => void; min?: number; max?: number; step?: number }> = ({
  value,
  onChange,
  min = 0,
  max,
  step,
  ...field
}) => {
  const id = useId();
  /* What is being typed is held apart from the number, so clearing the box to
     type another one does not leave a 0 in the way. */
  const [text, setText] = React.useState<string | null>(null);
  return (
    <Field id={id} {...field}>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        value={text ?? String(value)}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          setText(e.target.value);
          const n = Number(e.target.value);
          if (e.target.value !== '' && Number.isFinite(n)) onChange(Math.max(min, max === undefined ? n : Math.min(max, n)));
        }}
        onBlur={() => setText(null)}
        dir="ltr"
        aria-describedby={field.hint || field.problem ? `${id}-hint` : undefined}
        className={`${fieldCls} rtl:text-right`}
      />
    </Field>
  );
};

export const SelectField: React.FC<
  FieldProps & { value: string; onChange: (value: string) => void; options: { value: string; label: string }[]; disabled?: boolean }
> = ({ value, onChange, options, disabled, ...field }) => {
  const id = useId();
  return (
    <Field id={id} {...field}>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        aria-describedby={field.hint || field.problem ? `${id}-hint` : undefined}
        className={`${fieldCls} disabled:cursor-not-allowed disabled:opacity-60`}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </Field>
  );
};

/** The last part of an item's address. */
export const LinkField: React.FC<{
  value: string;
  onChange: (value: string) => void;
  /** What comes before it. */
  prefix?: string;
  hint?: React.ReactNode;
  problem?: string;
  disabled?: boolean;
}> = ({ value, onChange, prefix, hint, problem, disabled }) => {
  const tr = useTr();
  const id = useId();
  /* An older address with something else in it still works, so looking at one
     must not change it. */
  const typed = useRef(false);
  return (
    <Field id={id} label={tr('Link', 'الرابط')} hint={hint} problem={problem}>
      <div dir="ltr" className={`flex min-w-0 overflow-hidden rounded-[10px] border border-[#263248] bg-[#0a0f18] focus-within:border-[#00a859]/60 ${disabled ? 'opacity-60' : ''}`}>
        {prefix && (
          <span title={prefix} className="hidden max-w-[55%] flex-shrink-0 items-center border-e border-[#1f2a3e] bg-[#0e1522] px-3 font-mono text-[13px] text-[#8592ad] sm:flex">
            <span className="truncate">{prefix}</span>
          </span>
        )}
        <input
          id={id}
          type="text"
          value={value}
          onChange={(e) => {
            typed.current = true;
            onChange(e.target.value);
          }}
          // Whatever was typed becomes an address that works.
          onBlur={() => {
            if (!typed.current) return;
            const clean = slugFrom(value);
            if (clean !== value) onChange(clean);
          }}
          disabled={disabled}
          spellCheck={false}
          autoCapitalize="off"
          aria-describedby={hint || problem ? `${id}-hint` : undefined}
          className="min-h-[44px] w-full min-w-0 bg-transparent px-3.5 font-mono text-[13px] text-[#f3f6ff] outline-none disabled:cursor-not-allowed"
        />
      </div>
    </Field>
  );
};

/** The colour an item wears on its card. */
export const ColorField: React.FC<{ label: string; value: string; onChange: (value: string) => void }> = ({ label, value, onChange }) => {
  const tr = useTr();
  const id = useId();
  return (
    <Field id={id} label={label}>
      <div dir="ltr" className="flex min-w-0 items-center gap-2 rounded-[10px] border border-[#263248] bg-[#0a0f18] ps-1.5 focus-within:border-[#00a859]/60">
        <input
          type="color"
          value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#00a859'}
          onChange={(e) => onChange(e.target.value)}
          aria-label={tr(`Choose the ${label.toLowerCase()}`, `اختيار ${label}`)}
          className="h-8 w-9 flex-shrink-0 cursor-pointer rounded-md border-0 bg-transparent p-0"
        />
        <input
          id={id}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          spellCheck={false}
          maxLength={7}
          className="min-h-[44px] w-full min-w-0 bg-transparent pe-3 font-mono text-[13px] text-[#f3f6ff] outline-none"
        />
      </div>
    </Field>
  );
};

/** How hard it is, in the words learners see. */
export const DifficultyField: React.FC<{ value: Difficulty; onChange: (value: Difficulty) => void }> = ({ value, onChange }) => {
  const tr = useTr();
  return (
    <SelectField
      label={tr('Difficulty', 'الصعوبة')}
      value={value}
      onChange={(v) => onChange(v as Difficulty)}
      options={DIFFICULTIES.map(([id, ar]) => ({ value: id, label: tr(id, ar) }))}
    />
  );
};

/** On or off. */
export const Toggle: React.FC<{ on: boolean; onChange: (on: boolean) => void; disabled?: boolean; label?: string; labelledBy?: string }> = ({
  on,
  onChange,
  disabled,
  label,
  labelledBy,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    aria-label={label}
    aria-labelledby={labelledBy}
    disabled={disabled}
    onClick={() => onChange(!on)}
    className="flex min-h-[44px] min-w-[52px] flex-shrink-0 items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#00a859] disabled:opacity-50"
  >
    <span className={`flex h-[30px] w-[52px] items-center rounded-full p-[3px] transition-colors ${on ? 'justify-end bg-[#007a42]' : 'justify-start bg-[#2b3a54]'}`}>
      <span className="h-6 w-6 rounded-full bg-white" />
    </span>
  </button>
);

/** A setting that is on or off. */
export const SwitchRow: React.FC<{ label: string; hint?: string; on: boolean; onChange: (on: boolean) => void; disabled?: boolean }> = ({
  label,
  hint,
  on,
  onChange,
  disabled,
}) => {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-[#263248] bg-[#0d1420] px-4 py-3">
      <div className="min-w-0">
        <p id={id} className="text-sm font-semibold text-[#f3f6ff]">
          {label}
        </p>
        {hint && <p className="mt-0.5 text-[13px] leading-relaxed text-[#9aa5bf]">{hint}</p>}
      </div>
      <Toggle on={on} onChange={onChange} disabled={disabled} labelledBy={id} />
    </div>
  );
};
