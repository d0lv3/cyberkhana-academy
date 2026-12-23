import React, { useEffect, useRef } from 'react';
import { CheckCircle2, ChevronRight, Clock, X, XCircle } from 'lucide-react';
import { tFor, type NetworkNode } from './types';
import type { Flight, FlightState } from './timeline';

interface PacketDetailsProps {
  flight: Flight;
  state: FlightState;
  nodes: NetworkNode[];
  lang: 'en' | 'ar';
  onClose: () => void;
  className?: string;
}

/** What is inside one packet, and what became of it. */
const PacketDetails: React.FC<PacketDetailsProps> = ({
  flight,
  state,
  nodes,
  lang,
  onClose,
  className = '',
}) => {
  const ar = lang === 'ar';
  const { packet } = flight;
  const closeRef = useRef<HTMLButtonElement>(null);
  const node = (id: string) => nodes.find((n) => n.id === id);
  const name = (id: string) => tFor(node(id)?.label, lang) || node(id)?.ip || '?';

  /* Opening it by keyboard has to land somewhere you can close it from. */
  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
  }, [flight.index]);

  const end = (id: string) => (
    <span className="flex flex-wrap items-baseline gap-x-2">
      <bdi>{name(id)}</bdi>
      {node(id)?.ip && (
        <span className="font-mono text-[11px] text-[#9aa5bf]" dir="ltr">
          {node(id)!.ip}
        </span>
      )}
    </span>
  );

  const rows: { key: string; name: string; value: React.ReactNode }[] = [
    { key: 'from', name: ar ? 'من' : 'From', value: end(packet.from) },
    { key: 'to', name: ar ? 'إلى' : 'To', value: end(packet.to) },
  ];
  if (flight.path.length > 2) {
    rows.push({
      key: 'path',
      name: ar ? 'المسار' : 'Path',
      value: (
        <span className="flex flex-wrap items-center gap-x-1 gap-y-0.5">
          {flight.path.map((id, i) => (
            <React.Fragment key={id}>
              {i > 0 && <ChevronRight size={11} className="rtl-flip flex-shrink-0 text-[#7c8aa6]" aria-hidden />}
              <bdi>{name(id)}</bdi>
            </React.Fragment>
          ))}
        </span>
      ),
    });
  }
  (packet.details ?? []).forEach((field, i) => {
    const value = tFor(field.value, lang);
    if (value) rows.push({ key: `d${i}`, name: tFor(field.name, lang), value: <bdi>{value}</bdi> });
  });

  const landed = state.phase === 'done' || state.phase === 'dropping';
  const outcome = !landed
    ? { Icon: Clock, tone: 'text-[#f3a43a]', text: ar ? 'لم تصل بعد' : 'Not there yet' }
    : flight.droppedAt
      ? {
          Icon: XCircle,
          tone: 'text-[#f87171]',
          text: ar ? `أُسقطت عند ${name(flight.droppedAt)}` : `Dropped at ${name(flight.droppedAt)}`,
        }
      : { Icon: CheckCircle2, tone: 'text-[#34d399]', text: ar ? 'وصلت' : 'Delivered' };

  return (
    <div
      role="dialog"
      aria-label={ar ? 'تفاصيل الحزمة' : 'Packet details'}
      className={`flex flex-col rounded-xl border border-[#354562] bg-[#0d1420]/95 shadow-2xl backdrop-blur-sm ${className}`}
    >
      {/* `dir` sits inside: on the positioned box it would flip its own insets. */}
      <div dir={ar ? 'rtl' : 'ltr'} className="flex min-h-0 flex-col">
        <div className="flex flex-shrink-0 items-center gap-2 border-b border-[#263248] px-3 py-2">
          <span className="h-2.5 w-2.5 flex-shrink-0 rounded-full" style={{ background: packet.color || '#9fef00' }} />
          <h5 className="min-w-0 flex-1 truncate text-[13px] font-bold text-[#f3f6ff]">
            <bdi>{tFor(packet.label, lang) || (ar ? 'حزمة' : 'Packet')}</bdi>
          </h5>
          {/* Up here, so what became of it is never below the fold. */}
          <span className={`flex min-w-0 items-center gap-1 text-[11px] font-semibold ${outcome.tone}`}>
            <outcome.Icon size={12} className="flex-shrink-0" aria-hidden />
            <span className="truncate">{outcome.text}</span>
          </span>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label={ar ? 'إغلاق التفاصيل' : 'Close details'}
            className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md text-[#9aa5bf] transition-colors hover:bg-[#1a2332] hover:text-[#f3f6ff] touch:min-h-tap touch:min-w-tap"
          >
            <X size={14} />
          </button>
        </div>
        <div className="custom-scrollbar min-h-0 overflow-y-auto px-3 py-2.5">
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-xs leading-relaxed">
            {rows.map((row) => (
              <React.Fragment key={row.key}>
                <dt className="max-w-[9rem] text-[#8592ad]">{row.name}</dt>
                <dd className="min-w-0 break-words font-medium text-[#d2d7e3]">{row.value}</dd>
              </React.Fragment>
            ))}
          </dl>
          {tFor(packet.sublabel, lang) && (
            <p className="mt-2 text-[11px] text-[#9aa5bf]">
              <bdi>{tFor(packet.sublabel, lang)}</bdi>
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

export default PacketDetails;
