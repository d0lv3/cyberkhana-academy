import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Check, CheckCircle2, Copy, FileDown, FileUp, Info, Sparkles } from 'lucide-react';
import Modal from '../ui/Modal';
import { copyText } from '../ui/copyText';
import type { NetworkSimulation } from '../network-sim/types';
import { MAX_FILE_CHARS, readSimulationFile, writeSimulationFile } from '../network-sim/simulationFile';
import { EXAMPLE_FILE, buildPrompt } from './simulationPrompt';

/** Hand the author a text file. */
export function downloadText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Some browsers read the blob a moment after the click.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

const button =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#263248] px-3 py-2 text-xs font-semibold text-[#aab4c8] transition-colors hover:border-[#4d5a73] hover:text-[#f3f6ff] disabled:cursor-not-allowed disabled:opacity-40';
const field =
  'w-full rounded-lg border border-[#263248] bg-[#0d1117] px-3 py-2 text-[13px] text-[#d2d7e3] placeholder:text-[#7c8aa6] transition-colors focus:border-[#00a859]/50 focus:outline-none';

/** Copies on click, and says so only when it worked. */
const CopyButton: React.FC<{ text: () => string; children: React.ReactNode; primary?: boolean }> = ({
  text,
  children,
  primary,
}) => {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  return (
    <button
      type="button"
      onClick={async () => {
        setState((await copyText(text())) ? 'copied' : 'failed');
        setTimeout(() => setState('idle'), 2500);
      }}
      className={primary ? `${button} border-[#00a859]/40 bg-[#00a859]/10 text-[#34d399] hover:border-[#00a859] hover:text-[#6ee7b7]` : button}
    >
      {state === 'copied' ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />}
      <span aria-live="polite">
        {state === 'copied' ? 'Copied' : state === 'failed' ? 'Could not copy' : children}
      </span>
    </button>
  );
};

interface SimulationImportProps {
  /** What the builder holds now. Its id is kept, everything else is replaced. */
  current: NetworkSimulation;
  onClose: () => void;
  onImport: (simulation: NetworkSimulation) => void;
}

/**
 * Bring a simulation in from a file.
 *
 * Laid out as the round trip it is: take the instructions to an AI agent, bring
 * its file back, and if something is wrong take the list of problems back to it.
 * Nothing reaches the builder until the whole file reads cleanly.
 */
const SimulationImport: React.FC<SimulationImportProps> = ({ current, onClose, onImport }) => {
  const [topic, setTopic] = useState('');
  const [withCurrent, setWithCurrent] = useState(false);
  const [source, setSource] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileError, setFileError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [arrange, setArrange] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const hasCurrent = current.nodes.length > 0 || current.steps.length > 0;
  const result = useMemo(
    () => (source.trim() ? readSimulationFile(source, { id: current.id, arrange }) : null),
    [source, arrange, current.id]
  );

  const take = async (file: File | undefined) => {
    if (!file) return;
    setFileError('');
    if (file.size > MAX_FILE_CHARS * 2) {
      setFileError('That file is far too big to be a simulation.');
      return;
    }
    try {
      setSource(await file.text());
      setFileName(file.name);
      setArrange(false);
    } catch {
      setFileError('Could not read that file.');
    }
  };

  const replaced = [plural(current.nodes.length, 'device'), plural(current.steps.length, 'step')].join(' and ');

  /* Out of the builder's own box: an ancestor there may be transformed or
     clipped, and a fixed dialog inside it would be too. */
  return createPortal(
    <Modal isOpen onClose={onClose} title="Import a simulation" dir="ltr" className="max-w-2xl">
      <div className="custom-scrollbar -mx-1 max-h-[calc(100dvh-9rem)] space-y-5 overflow-y-auto px-1" dir="ltr">
        {/* ── Out to the agent ── */}
        <section aria-labelledby="sim-import-ask">
          <h3 id="sim-import-ask" className="flex items-center gap-2 text-sm font-bold text-[#f3f6ff]">
            <Sparkles size={14} className="text-[#9fef00]" aria-hidden /> 1. Ask your AI agent
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[#9aa5bf]">
            Say what you want, then paste the instructions into any AI agent. They describe the whole file format.
          </p>
          <textarea
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            aria-label={withCurrent ? 'What to change' : 'What the simulation should show'}
            placeholder={
              withCurrent
                ? 'For example: add a step where the attacker tries SSH and is dropped'
                : 'For example: how ARP finds a MAC address, and how ARP spoofing abuses it'
            }
            dir="auto"
            rows={2}
            className={`${field} mt-2 resize-y`}
          />
          {hasCurrent && (
            <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs text-[#aab4c8]">
              <input
                type="checkbox"
                checked={withCurrent}
                onChange={(e) => setWithCurrent(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#00a859]"
              />
              Start from the simulation I have now
            </label>
          )}
          <div className="mt-2.5 flex flex-wrap gap-2">
            <CopyButton primary text={() => buildPrompt(topic, withCurrent ? writeSimulationFile(current) : undefined)}>
              Copy instructions
            </CopyButton>
            <button type="button" className={button} onClick={() => downloadText('example-simulation.json', `${EXAMPLE_FILE}\n`)}>
              <FileDown size={13} aria-hidden /> Example file
            </button>
          </div>
        </section>

        {/* ── And back again ── */}
        <section aria-labelledby="sim-import-back" className="border-t border-[#263248] pt-4">
          <h3 id="sim-import-back" className="flex items-center gap-2 text-sm font-bold text-[#f3f6ff]">
            <FileUp size={14} className="text-[#60a5fa]" aria-hidden /> 2. Bring the file back
          </h3>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              void take(e.dataTransfer.files[0]);
            }}
            className={`mt-2 rounded-xl border border-dashed p-3 transition-colors ${
              dragging ? 'border-[#60a5fa] bg-[#60a5fa]/10' : 'border-[#354562] bg-[#0b1019]'
            }`}
          >
            <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-[#9aa5bf]">
              <button type="button" className={button} onClick={() => fileRef.current?.click()}>
                <FileUp size={13} aria-hidden /> Choose a file
              </button>
              <span>{fileName ? <bdi className="font-semibold text-[#d2d7e3]">{fileName}</bdi> : 'or drop it here, or paste the answer below'}</span>
              <input
                ref={fileRef}
                type="file"
                accept=".json,.txt,.md,application/json,text/plain"
                className="hidden"
                aria-label="Simulation file"
                onChange={(e) => {
                  void take(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>
            <textarea
              value={source}
              onChange={(e) => {
                setSource(e.target.value);
                setFileName('');
                setFileError('');
              }}
              aria-label="Simulation file contents"
              placeholder='{ "format": "cyberkhana-simulation", ... }'
              spellCheck={false}
              rows={5}
              className={`${field} resize-y font-mono text-[12px] leading-relaxed`}
            />
          </div>
          {fileError && (
            <p role="alert" className="mt-2 text-xs font-semibold text-[#f87171]">
              {fileError}
            </p>
          )}
        </section>

        {/* ── What the file turned out to be ── */}
        <div aria-live="polite">
          {result && !result.ok && (
            <section className="rounded-xl border border-[#ef4444]/40 bg-[#2a0f14]/60 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-[13px] font-bold text-[#fca5a5]">
                  <AlertTriangle size={14} aria-hidden /> {plural(result.problems.length, 'problem')} to fix
                </h3>
                <CopyButton
                  text={() =>
                    `The Studio could not read your file. Fix these problems and reply with the whole file again:\n\n${result.problems
                      .map((p) => `- ${p}`)
                      .join('\n')}`
                  }
                >
                  Copy for your AI agent
                </CopyButton>
              </div>
              <ul className="custom-scrollbar mt-2.5 max-h-44 list-disc space-y-1 overflow-y-auto ps-4 text-xs leading-relaxed text-[#e5b8b8]">
                {result.problems.map((p, i) => (
                  <li key={i} className="break-words">
                    <bdi>{p}</bdi>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {result?.ok && (
            <section className="rounded-xl border border-[#00a859]/35 bg-[#0f1f15] p-3.5">
              <h3 className="flex items-center gap-2 text-[13px] font-bold text-[#6ee7b7]">
                <CheckCircle2 size={14} aria-hidden /> Ready to import
              </h3>
              <p className="mt-1 text-xs text-[#aab4c8]">
                {[
                  plural(result.summary.devices, 'device'),
                  plural(result.summary.connections, 'connection'),
                  plural(result.summary.zones, 'zone'),
                  plural(result.summary.steps, 'step'),
                  plural(result.summary.packets, 'packet'),
                ].join(', ')}
              </p>
              {result.notes.length > 0 && (
                <ul className="custom-scrollbar mt-2 max-h-32 space-y-1 overflow-y-auto text-xs leading-relaxed text-[#9aa5bf]">
                  {result.notes.map((n, i) => (
                    <li key={i} className="flex gap-1.5">
                      <Info size={12} className="mt-0.5 flex-shrink-0 text-[#f3a43a]" aria-hidden />
                      <bdi className="min-w-0 break-words">{n}</bdi>
                    </li>
                  ))}
                </ul>
              )}
              {result.hadPositions && (
                <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-xs text-[#aab4c8]">
                  <input
                    type="checkbox"
                    checked={arrange}
                    onChange={(e) => setArrange(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#00a859]"
                  />
                  Place devices for me instead of using the positions in the file
                </label>
              )}
            </section>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#263248] pt-4">
          {hasCurrent && (
            <p className="me-auto text-xs text-[#f3a43a]">This replaces the {replaced} here now. You can undo it.</p>
          )}
          <button type="button" className={button} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            disabled={!result?.ok}
            onClick={() => result?.ok && onImport(result.simulation)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#00a859] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#009950] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <FileUp size={13} aria-hidden /> {hasCurrent ? 'Replace and import' : 'Import'}
          </button>
        </div>
      </div>
    </Modal>,
    document.body
  );
};

export default SimulationImport;
