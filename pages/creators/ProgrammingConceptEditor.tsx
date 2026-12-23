import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import {
  BookOpen,
  Trophy,
  Eye,
  Check,
  CheckCircle2,
  XCircle,
  Play,
  Loader2,
  Edit3,
  MonitorPlay,
  Wand2,
  ShieldCheck,
} from 'lucide-react';
import CreatorLayout from '../../components/creators/CreatorLayout';
import BilingualInput from '../../components/creators/BilingualInput';
import BilingualMarkdown from '../../components/creators/BilingualMarkdown';
import MarkdownPreview from '../../components/creators/MarkdownPreview';
import VideoFields, { type LessonVideoValue } from '../../components/creators/module-editor/VideoFields';
import LessonVideo from '../../components/ui/LessonVideo';
import DynamicList from '../../components/creators/DynamicList';
import EnhancedCard from '../../components/ui/EnhancedCard';
import CodeEditor from '../../components/code-editor/CodeEditor';
import { CodingEnvironment } from '../../components/code-editor';
import {
  isCancellable,
  runCode,
  runnerFor,
  type LoadProgress,
  type RunnerLanguage,
} from '../../components/code-editor/runners';
import { confirmDialog } from '../../components/ui/ConfirmHost';
import { useToast } from '../../hooks/useToast';
import { useAuth } from '../../contexts/AuthContext';
import {
  getCreatorProgrammingPatches,
  saveProgrammingConcept,
  saveProgrammingAsAdmin,
} from '../../services/creatorDataService';
import {
  makeCreatorMeta,
  statusOf,
  mdFor,
  toLocalizedMarkdown,
  type ContentStatus,
  type CreatorProgrammingConcept,
} from '../../services/creatorTypes';
import { programmingLanguages } from '../../data/programming';
import { builtinToEditableConcept } from '../../data/builtinCourse';
import { ADMIN_PROGRAMMING_STASH, type AdminProgrammingStash } from './programmingEditStash';
import { blankStarter, markdownTemplate, starterTemplate } from './conceptTemplates';
import type { TestCase } from '../../data/programming/types';
import { stashGet, stashSet } from '../../services/studioStash';
import { toYouTubeId } from '../../services/youtube';

function generateId(): string {
  return `prog-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function generateSlug(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 60);
}

/* Shared with the lesson viewer so a preview runs exactly what a student will. */
const langToEditor = runnerFor;

type VerifyResult = { id: string; passed: boolean; expected: string; actual: string; description: string };

/** The part of a failure worth showing in a small box. Python gives its reason
 *  last; a compiler gives it first, after any warnings. */
function failureText(language: RunnerLanguage, error: string): string {
  const lines = error.trim().split('\n');
  if (language === 'python') return lines[lines.length - 1];
  const start = Math.max(0, lines.findIndex((line) => /\berror\b|panicked at/i.test(line)));
  return lines.slice(start, start + 8).join('\n');
}

function verifyLabel({ phase, fraction }: LoadProgress): string {
  if (phase === 'downloading') {
    return `Downloading the compiler${fraction === undefined ? '' : ` ${Math.round(fraction * 100)}%`}...`;
  }
  if (phase === 'starting') return 'Starting the compiler...';
  return phase === 'compiling' ? 'Compiling...' : 'Running...';
}

const ProgrammingConceptEditor: React.FC = () => {
  const { langSlug, moduleSlug, conceptSlug } = useParams<{
    langSlug: string;
    moduleSlug: string;
    conceptSlug: string;
  }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { toast, ToastContainer } = useToast();
  const { user } = useAuth();
  const isEditing = !!conceptSlug && conceptSlug !== 'new';
  /* Editing someone else's lesson in place, ownership kept. Two ways here:
   * platform moderation (?admin=1) or a share the owner gave you (?shared=1).
   * The client only checks the stash; the server authorises the write itself,
   * by role or by grant. */
  const isAdminEdit =
    searchParams.get('admin') === '1' || searchParams.get('shared') === '1';
  const viaShare = searchParams.get('shared') === '1';
  // Admin editing a built-in lesson: the first save writes an override.
  const isBuiltinEdit = searchParams.get('builtin') === '1' && user?.role === 'admin';

  const [titleEn, setTitleEn] = useState('');
  const [titleAr, setTitleAr] = useState('');
  const [slug, setSlug] = useState('');
  const [order, setOrder] = useState(100);
  const [type, setType] = useState<'lesson' | 'challenge'>('lesson');
  const [markdownContent, setMarkdownContent] = useState<{ en: string; ar: string }>({ en: '', ar: '' });
  /** Which language tab the body editor and its preview are showing. */
  const [mdLang, setMdLang] = useState<'en' | 'ar'>('en');
  const [video, setVideo] = useState<LessonVideoValue>({ videoId: '' });
  const [starterCode, setStarterCode] = useState(() => blankStarter(langToEditor(langSlug)));
  const [solution, setSolution] = useState('');
  const [testCases, setTestCases] = useState<TestCase[]>([]);
  const [hints, setHints] = useState<string[]>([]);
  const [status, setStatus] = useState<ContentStatus>('draft');
  const [isSaving, setIsSaving] = useState(false);
  const [createdAt, setCreatedAt] = useState<string | null>(null);
  const [authorName, setAuthorName] = useState<string | null>(null);
  /** Id of the concept being edited — preserved so an override shadows its original. */
  const [existingId, setExistingId] = useState<string | null>(null);
  const [adminCtx, setAdminCtx] = useState<{ ownerId: string; ownerName: string } | null>(null);

  const [verifying, setVerifying] = useState(false);
  const [verifyStep, setVerifyStep] = useState('Running...');
  const verifyRun = useRef<AbortController | null>(null);
  const [verifyResults, setVerifyResults] = useState<VerifyResult[] | null>(null);

  const [view, setView] = useState<'edit' | 'preview'>('edit');
  const [previewNonce, setPreviewNonce] = useState(0);

  const editorLang = langToEditor(langSlug);
  const videoId = toYouTubeId(video.videoId ?? '');

  // Load existing concept for editing
  useEffect(() => {
    if (!isEditing || !langSlug || !moduleSlug || !conceptSlug) return;

    let concept: CreatorProgrammingConcept | undefined;

    if (isBuiltinEdit) {
      const patch = getCreatorProgrammingPatches().find((p) => p.languageSlug === langSlug);
      concept = patch?.newConcepts[moduleSlug]?.find((c) => c.slug === conceptSlug);
      const builtin = programmingLanguages
        .find((l) => l.slug === langSlug)
        ?.modules.find((m) => m.slug === moduleSlug)
        ?.concepts.find((c) => c.slug === conceptSlug);
      if (!concept && builtin) concept = builtinToEditableConcept(builtin);
    } else if (isAdminEdit) {
      try {
        const raw = stashGet(ADMIN_PROGRAMMING_STASH);
        const stash: AdminProgrammingStash | null = raw ? JSON.parse(raw) : null;
        if (stash && stash.kind === 'concept' && stash.item.slug === conceptSlug) {
          concept = stash.item;
          setAdminCtx({ ownerId: stash.ownerId, ownerName: stash.ownerName });
        }
      } catch {
        /* fall through to the error below */
      }
    } else {
      const patch = getCreatorProgrammingPatches().find((p) => p.languageSlug === langSlug);
      concept = patch?.newConcepts[moduleSlug]?.find((c) => c.slug === conceptSlug);
    }

    if (!concept) {
      if (isBuiltinEdit || isAdminEdit) {
        toast('error', 'Could not open this lesson for editing. Open it again from the list.');
        navigate('/creators/programming');
      }
      return;
    }

    setExistingId(concept.id);
    setTitleEn(concept.title.en);
    setTitleAr(concept.title.ar);
    setSlug(concept.slug);
    setOrder(concept.order);
    setType(concept.type);
    setMarkdownContent(toLocalizedMarkdown(concept.markdownContent));
    setVideo({ videoId: concept.videoId || '', videoMinutes: concept.videoMinutes });
    setStarterCode(concept.starterCode);
    setSolution(concept.solution || '');
    setTestCases(concept.testCases || []);
    setHints(concept.hints || []);
    setStatus(statusOf(concept));
    setCreatedAt(concept.createdAt);
    setAuthorName(concept.authorName);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditing, langSlug, moduleSlug, conceptSlug, isBuiltinEdit, isAdminEdit]);

  // Auto-generate slug
  useEffect(() => {
    if (!isEditing) setSlug(generateSlug(titleEn));
  }, [titleEn, isEditing]);

  const cancelVerify = useCallback(() => {
    verifyRun.current?.abort();
    verifyRun.current = null;
    setVerifying(false);
  }, []);
  useEffect(() => () => verifyRun.current?.abort(), []);

  // Verification goes stale the moment the solution or tests change, and so
  // does one still running
  useEffect(() => {
    cancelVerify();
    setVerifyResults(null);
  }, [solution, testCases, cancelVerify]);

  const switchView = (v: 'edit' | 'preview') => {
    if (v === 'preview') setPreviewNonce((n) => n + 1); // remount the env fresh
    setView(v);
  };

  /* ── Templates ── */
  const insertMarkdownTemplate = async () => {
    if (
      markdownContent[mdLang].trim() &&
      !(await confirmDialog({
        title: 'Replace content?',
        message: `Your current ${mdLang === 'ar' ? 'Arabic' : 'English'} markdown will be replaced with the template.`,
        confirmLabel: 'Replace',
        tone: 'default',
      }))
    ) {
      return;
    }
    setMarkdownContent((prev) => ({
      ...prev,
      [mdLang]: markdownTemplate(editorLang, type),
    }));
  };

  const insertStarterTemplate = async () => {
    if (
      starterCode.trim() &&
      !(await confirmDialog({
        title: 'Replace starter code?',
        message: 'Your current starter code will be replaced with the scaffold.',
        confirmLabel: 'Replace',
        tone: 'default',
      }))
    ) {
      return;
    }
    setStarterCode(starterTemplate(editorLang, type));
  };

  /* ── Verify solution against tests ──
     Through the same runner as a student's Submit, in whichever language. */
  const verifySolution = useCallback(async () => {
    if (!solution.trim()) {
      toast('error', 'Add solution code to verify against your tests.');
      return;
    }
    if (testCases.length === 0) {
      toast('error', 'Add at least one test case first.');
      return;
    }
    const controller = new AbortController();
    verifyRun.current = controller;
    setVerifying(true);
    setVerifyStep('Running...');
    setVerifyResults(null);
    const results: VerifyResult[] = [];
    try {
      for (const tc of testCases) {
        const r = await runCode(editorLang, solution, tc.input, {
          signal: controller.signal,
          onProgress: (progress) => {
            if (verifyRun.current === controller) setVerifyStep(verifyLabel(progress));
          },
        });
        if (controller.signal.aborted) return;
        const actual = (r.output || '').trimEnd();
        const expected = tc.expectedOutput.trimEnd();
        results.push({
          id: tc.id,
          passed: !r.error && actual === expected,
          expected,
          actual: r.error ? failureText(editorLang, r.error) : actual,
          description: tc.description || '(no description)',
        });
      }
      setVerifyResults(results);
      const allPass = results.every((r) => r.passed);
      toast(allPass ? 'success' : 'error', allPass ? 'Solution passes all tests.' : 'Solution failed some tests.');
    } catch (err: any) {
      if (!controller.signal.aborted) toast('error', err?.message || 'Verification failed.');
    } finally {
      if (verifyRun.current === controller) {
        verifyRun.current = null;
        setVerifying(false);
      }
    }
  }, [editorLang, solution, testCases, toast]);

  /* ── Save with publish guardrails ── */
  const handleSave = async (silent = false) => {
    if (isSaving) return;
    if (!titleEn.trim()) {
      if (!silent) toast('error', 'An English title is required.');
      return;
    }
    if (!langSlug || !moduleSlug) {
      if (!silent) toast('error', 'Missing language or module context.');
      return;
    }

    if (status === 'published') {
      // A lesson can be its video alone, as in a module. A challenge is marked
      // on exact output, so its instructions have to be written down.
      if (!markdownContent.en.trim() && !(type === 'lesson' && videoId)) {
        if (!silent) {
          toast(
            'error',
            type === 'lesson'
              ? 'Add English lesson content (markdown) or a video before publishing.'
              : 'Add English lesson content (markdown) before publishing.'
          );
        }
        return;
      }
      if (!starterCode.trim()) {
        if (!silent) toast('error', 'Add starter code before publishing.');
        return;
      }
      if (type === 'challenge' && testCases.length === 0) {
        if (!silent) toast('error', 'A published challenge needs at least one test case.');
        return;
      }
      // Soft warnings — publish proceeds, but the creator is told
      if (type === 'challenge' && !silent) {
        if (!solution.trim()) {
          toast('warning', 'Publishing without a solution, students will have nothing to reveal when stuck.');
        } else if (!verifyResults) {
          toast('warning', 'Solution was not verified against the tests. Consider running "Verify against tests".');
        } else if (!verifyResults.every((r) => r.passed)) {
          toast('warning', 'Heads up: your solution currently fails some of its own tests.');
        }
      }
    }

    setIsSaving(true);
    const author = authorName || user?.displayName || 'CyberKhana';

    const concept: CreatorProgrammingConcept = {
      // Reusing the loaded id is what makes an edit an edit — and, for built-in
      // content, what makes the saved copy shadow the original.
      id: existingId || generateId(),
      slug: slug || generateSlug(titleEn),
      title: { en: titleEn, ar: titleAr },
      order,
      type,
      markdownContent,
      // Only with a video; XP times the video from its length (shared/xp.ts).
      ...(videoId ? { videoId, ...(video.videoMinutes ? { videoMinutes: video.videoMinutes } : {}) } : {}),
      starterCode,
      ...(type === 'challenge' ? { testCases, hints, solution: solution || undefined } : {}),
      ...(createdAt
        ? {
            isCreatorContent: true as const,
            isPublished: status === 'published',
            status,
            authorName: author,
            createdAt,
            updatedAt: new Date().toISOString(),
          }
        : makeCreatorMeta(status, author)),
    };

    // Admin edit: write back into the original author's patch via the server.
    if (adminCtx) {
      try {
        await saveProgrammingAsAdmin({
          ownerId: adminCtx.ownerId,
          languageSlug: langSlug,
          kind: 'concept',
          moduleSlug,
          item: concept,
        });
        stashSet(ADMIN_PROGRAMMING_STASH, JSON.stringify({ kind: 'concept', ownerId: adminCtx.ownerId, ownerName: adminCtx.ownerName, languageSlug: langSlug, moduleSlug, item: concept }));
      } catch (err) {
        setIsSaving(false);
        toast('error', err instanceof Error ? err.message : 'Could not save this lesson.');
        return;
      }
    } else {
      // Normal own-patch save. Copy-on-write of a built-in lesson lands here
      // too: it writes a concept under the built-in's id, which overrides it.
      saveProgrammingConcept(langSlug, moduleSlug, concept);
    }

    setExistingId(concept.id);
    setCreatedAt(concept.createdAt);
    setAuthorName(concept.authorName);
    setIsSaving(false);
    if (!silent) toast('success', status === 'published' ? 'Concept published.' : 'Concept saved.');
    if (conceptSlug !== concept.slug) {
      navigate(`/creators/programming/${langSlug}/${moduleSlug}/${concept.slug}${searchParams.size ? `?${searchParams}` : ''}`, { replace: true });
    }
  };

  const tabCls = (active: boolean) =>
    `flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
      active ? 'bg-[#1a2332] text-[#f3f6ff] border border-[#263248]' : 'text-[#8592ad] hover:text-[#d2d7e3]'
    }`;

  return (
    <CreatorLayout
      title={isEditing ? 'Edit Concept' : 'New Concept'}
      subtitle={langSlug && moduleSlug ? `${langSlug} · ${moduleSlug}` : undefined}
      backTo="/creators/programming"
      backLabel="Programming"
      onSave={handleSave}
      autoSaveSnapshot={JSON.stringify([titleEn, titleAr, slug, order, type, markdownContent, video, starterCode, solution, testCases, hints, status])}
      isSaving={isSaving}
      status={status}
      onStatusChange={setStatus}
    >
      <ToastContainer />

      {/* ── Built-in copy-on-write banner ── */}
      {isBuiltinEdit && !adminCtx && (
        <div className="flex items-start gap-3 rounded-lg border border-[#9fef00]/30 bg-[#9fef00]/10 px-4 py-3">
          <BookOpen size={16} className="text-[#9fef00] mt-0.5 flex-shrink-0" />
          <div className="text-xs text-[#d2d7e3]">
            <span className="font-bold text-[#9fef00]">Editing a built-in lesson</span>, saving
            creates an editable copy that replaces the original everywhere. Existing student
            progress is preserved.
          </div>
        </div>
      )}

      {/* ── Editing on someone else's behalf ── */}
      {adminCtx && (
        <div
          className={`flex items-start gap-3 rounded-lg border px-4 py-3 ${
            viaShare ? 'border-[#60a5fa]/30 bg-[#60a5fa]/10' : 'border-[#f3a43a]/30 bg-[#f3a43a]/10'
          }`}
        >
          <ShieldCheck
            size={16}
            className={`mt-0.5 flex-shrink-0 ${viaShare ? 'text-[#60a5fa]' : 'text-[#f3a43a]'}`}
          />
          <div className="text-xs text-[#d2d7e3]">
            <span className={`font-bold ${viaShare ? 'text-[#60a5fa]' : 'text-[#f3a43a]'}`}>
              {viaShare ? 'Shared with you' : 'Admin edit'}
            </span>{' '}
            you're editing{' '}
            <span className="font-semibold text-[#f3f6ff]">{adminCtx.ownerName}</span>'s lesson.
            Authorship is kept; saving updates it for everyone who can see it.
          </div>
        </div>
      )}

      {/* ── View tabs ── */}
      <div className="flex items-center gap-1 bg-[#0b1019] border border-[#263248] rounded-xl p-1 w-fit" dir="ltr">
        <button type="button" onClick={() => switchView('edit')} className={tabCls(view === 'edit')}>
          <Edit3 size={13} /> Editor
        </button>
        <button type="button" onClick={() => switchView('preview')} className={tabCls(view === 'preview')}>
          <MonitorPlay size={13} /> Student Preview
        </button>
      </div>

      {view === 'preview' ? (
        /* ═══ STUDENT PREVIEW — the real lesson experience ═══ */
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Left: rendered markdown */}
          <EnhancedCard padding="none" className="overflow-hidden">
            <div className="px-5 py-3 border-b border-[#263248] bg-[#0b1019] flex items-center gap-2">
              {type === 'challenge' ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-[#f3a43a]/10 border border-[#f3a43a]/20 text-[#f3a43a]">
                  <Trophy size={10} /> Challenge
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-[#1a2332] border border-[#263248] text-[#9aa5bf]">
                  <BookOpen size={10} /> Lesson
                </span>
              )}
              <span className="text-xs font-bold text-[#f3f6ff] truncate">{titleEn || 'Untitled concept'}</span>
            </div>
            <div className="h-[600px] overflow-y-auto custom-scrollbar p-6 md:p-8">
              {videoId && (
                <LessonVideo videoId={videoId} title={titleEn || titleAr || 'Lesson video'} className="mb-6" />
              )}
              {mdFor(markdownContent, mdLang).trim() ? (
                <MarkdownPreview content={mdFor(markdownContent, mdLang)} />
              ) : videoId ? null : (
                <p className="text-sm text-[#8592ad] italic">No markdown content yet, switch to the Editor tab to add some.</p>
              )}
            </div>
          </EnhancedCard>

          {/* Right: the real coding environment */}
          <div className="h-[640px] overflow-y-auto custom-scrollbar">
            <CodingEnvironment
              key={`preview-${previewNonce}`}
              starterCode={starterCode}
              language={editorLang}
              testCases={type === 'challenge' && testCases.length > 0 ? testCases : undefined}
              hints={type === 'challenge' && hints.length > 0 ? hints : undefined}
              solution={type === 'challenge' && solution.trim() ? solution : undefined}
            />
          </div>
        </div>
      ) : (
        /* ═══ EDITOR ═══ */
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* LEFT: Form */}
          <div className="space-y-6">
            {/* Metadata */}
            <EnhancedCard padding="lg">
              <h3 className="text-sm font-bold text-[#f3f6ff] mb-4">Concept Details</h3>
              <div className="space-y-4">
                <BilingualInput
                  labelEn="Title (English)"
                  labelAr="العنوان (العربية)"
                  valueEn={titleEn}
                  valueAr={titleAr}
                  onChangeEn={setTitleEn}
                  onChangeAr={setTitleAr}
                  placeholder="e.g. Variables & Data Types"
                  required
                />

                {/* Type — the core choice; it reshapes the whole editor, so
                    it's a pair of prominent option cards rather than a toggle. */}
                <div>
                  <label className="block text-xs font-semibold text-[#9aa5bf] mb-2">Type</label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setType('lesson')}
                      aria-pressed={type === 'lesson'}
                      className={`relative flex items-start gap-3 rounded-xl border p-3.5 text-start transition-all ${
                        type === 'lesson'
                          ? 'border-[#00a859]/50 bg-[#00a859]/10 ring-1 ring-[#00a859]/30'
                          : 'border-[#263248] bg-[#0a0f18] hover:border-[#354562] hover:bg-[#0e1626]'
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg transition-colors ${
                          type === 'lesson' ? 'bg-[#00a859]/15 text-[#00a859]' : 'bg-[#121a2a] text-[#8592ad]'
                        }`}
                      >
                        <BookOpen size={18} />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-bold text-[#f3f6ff]">Lesson</span>
                        <span className="mt-0.5 block text-[11px] leading-snug text-[#9aa5bf]">
                          Reading material with an interactive sandbox to try code.
                        </span>
                      </span>
                      {type === 'lesson' && <Check size={15} className="absolute top-3 end-3 text-[#00a859]" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => setType('challenge')}
                      aria-pressed={type === 'challenge'}
                      className={`relative flex items-start gap-3 rounded-xl border p-3.5 text-start transition-all ${
                        type === 'challenge'
                          ? 'border-[#f3a43a]/55 bg-[#f3a43a]/10 ring-1 ring-[#f3a43a]/30'
                          : 'border-[#263248] bg-[#0a0f18] hover:border-[#354562] hover:bg-[#0e1626]'
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg transition-colors ${
                          type === 'challenge' ? 'bg-[#f3a43a]/15 text-[#f3a43a]' : 'bg-[#121a2a] text-[#8592ad]'
                        }`}
                      >
                        <Trophy size={18} />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-bold text-[#f3f6ff]">Challenge</span>
                        <span className="mt-0.5 block text-[11px] leading-snug text-[#9aa5bf]">
                          Graded automatically against hidden test cases.
                        </span>
                      </span>
                      {type === 'challenge' && <Check size={15} className="absolute top-3 end-3 text-[#f3a43a]" />}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#9aa5bf] mb-1.5">Slug</label>
                    <input
                      type="text"
                      value={slug}
                      onChange={(e) => setSlug(e.target.value)}
                      className="w-full bg-[#0a0f18] border border-[#263248] rounded-lg px-3 py-2 text-sm text-[#d2d7e3] font-mono focus:outline-none focus:border-[#00a859]/50"
                      dir="ltr"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#9aa5bf] mb-1.5">Order</label>
                    <input
                      type="number"
                      value={order}
                      onChange={(e) => setOrder(Number(e.target.value))}
                      className="w-full bg-[#0a0f18] border border-[#263248] rounded-lg px-3 py-2 text-sm text-[#d2d7e3] focus:outline-none focus:border-[#00a859]/50"
                      dir="ltr"
                    />
                  </div>
                </div>

                <VideoFields value={video} onChange={(patch) => setVideo((prev) => ({ ...prev, ...patch }))} />
              </div>
            </EnhancedCard>

            {/* Markdown */}
            <EnhancedCard padding="lg">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-bold text-[#f3f6ff]">
                  {type === 'challenge' ? 'Challenge' : 'Lesson'} Content (Markdown)
                </h3>
                <button
                  type="button"
                  onClick={insertMarkdownTemplate}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold text-[#a78bfa] bg-[#a78bfa]/10 border border-[#a78bfa]/25 hover:bg-[#a78bfa]/15 transition-all"
                >
                  <Wand2 size={12} /> {type === 'challenge' ? 'Challenge template' : 'Lesson template'}
                </button>
              </div>
              <BilingualMarkdown
                value={markdownContent}
                onChange={setMarkdownContent}
                lang={mdLang}
                onLangChange={setMdLang}
              />
            </EnhancedCard>

            {/* Starter Code */}
            <EnhancedCard padding="none" className="overflow-hidden">
              <div className="px-4 py-3 border-b border-[#263248] bg-[#0b1019] flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-[#8592ad]">Starter Code</span>
                <button
                  type="button"
                  onClick={insertStarterTemplate}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold text-[#a78bfa] bg-[#a78bfa]/10 border border-[#a78bfa]/25 hover:bg-[#a78bfa]/15 transition-all"
                >
                  <Wand2 size={12} /> Insert scaffold
                </button>
              </div>
              <CodeEditor value={starterCode} onChange={setStarterCode} language={editorLang} minHeight="160px" />
            </EnhancedCard>

            {/* Challenge-specific */}
            {type === 'challenge' && (
              <>
                {/* Solution */}
                <EnhancedCard padding="none" className="overflow-hidden">
                  <div className="px-4 py-3 border-b border-[#263248] bg-[#0b1019] flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#8592ad]">Solution Code</span>
                    <div className="flex items-center gap-1.5">
                      {verifying && isCancellable(editorLang) && (
                        <button
                          type="button"
                          onClick={cancelVerify}
                          className="rounded-md px-2 py-1 text-[11px] font-semibold text-red-400 hover:bg-red-500/10"
                        >
                          Cancel
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={verifySolution}
                        disabled={verifying}
                        className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold text-[#00a859] bg-[#00a859]/10 border border-[#00a859]/25 hover:bg-[#00a859]/15 transition-all disabled:opacity-50"
                      >
                        {verifying ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />}
                        {verifying ? verifyStep : 'Verify against tests'}
                      </button>
                    </div>
                  </div>
                  <CodeEditor value={solution} onChange={setSolution} language={editorLang} minHeight="140px" />
                  {verifyResults && (
                    <div className="border-t border-[#263248] divide-y divide-[#263248]/50">
                      {verifyResults.map((r) => (
                        <div key={r.id} className="flex items-start gap-2.5 px-4 py-2.5" dir="ltr">
                          {r.passed ? (
                            <CheckCircle2 size={13} className="text-[#00a859] mt-0.5 flex-shrink-0" />
                          ) : (
                            <XCircle size={13} className="text-[#ef4444] mt-0.5 flex-shrink-0" />
                          )}
                          <div className="flex-1 min-w-0">
                            <p className="text-[11px] font-medium text-[#b4bcd0]">{r.description}</p>
                            {!r.passed && (
                              <div className="mt-1 space-y-0.5 text-[10px] font-mono">
                                <p className="text-[#7c8aa6]">
                                  Expected: <span className="text-[#00a859] whitespace-pre-wrap">{r.expected || '(empty)'}</span>
                                </p>
                                <p className="text-[#7c8aa6]">
                                  Got: <span className="text-[#ef4444] whitespace-pre-wrap">{r.actual || '(empty)'}</span>
                                </p>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </EnhancedCard>

                {/* Test Cases */}
                <EnhancedCard padding="lg">
                  <DynamicList<TestCase>
                    items={testCases}
                    onChange={setTestCases}
                    label="Test Cases"
                    addLabel="Add Test Case"
                    createItem={() => ({
                      id: `tc-${Date.now()}`,
                      description: '',
                      input: '',
                      expectedOutput: '',
                    })}
                    renderItem={(tc, _, onChange) => (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={tc.description}
                          onChange={(e) => onChange({ ...tc, description: e.target.value })}
                          placeholder="Test case description"
                          className="w-full bg-[#0d1117] border border-[#1e2a3d] rounded px-2.5 py-1.5 text-xs text-[#d2d7e3] focus:outline-none focus:border-[#00a859]/50"
                          dir="ltr"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] font-semibold text-[#7c8aa6] mb-1">
                              Stdin input (optional)
                            </label>
                            <textarea
                              value={tc.input || ''}
                              onChange={(e) => onChange({ ...tc, input: e.target.value })}
                              placeholder={'one value\nper line'}
                              rows={3}
                              className="w-full bg-[#0d1117] border border-[#1e2a3d] rounded px-2.5 py-1.5 text-xs text-[#d2d7e3] font-mono resize-y focus:outline-none focus:border-[#00a859]/50 custom-scrollbar"
                              spellCheck={false}
                              dir="ltr"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-[#7c8aa6] mb-1">
                              Expected output
                            </label>
                            <textarea
                              value={tc.expectedOutput}
                              onChange={(e) => onChange({ ...tc, expectedOutput: e.target.value })}
                              placeholder={'Exact output,\nline by line'}
                              rows={3}
                              className="w-full bg-[#0d1117] border border-[#1e2a3d] rounded px-2.5 py-1.5 text-xs text-[#d2d7e3] font-mono resize-y focus:outline-none focus:border-[#00a859]/50 custom-scrollbar"
                              spellCheck={false}
                              dir="ltr"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  />
                </EnhancedCard>

                {/* Hints */}
                <EnhancedCard padding="lg">
                  <DynamicList<string>
                    items={hints}
                    onChange={setHints}
                    label="Hints"
                    addLabel="Add Hint"
                    createItem={() => ''}
                    renderItem={(hint, _, onChange) => (
                      <input
                        type="text"
                        value={hint}
                        onChange={(e) => onChange(e.target.value)}
                        placeholder="Hint text..."
                        className="w-full bg-[#0d1117] border border-[#1e2a3d] rounded px-2.5 py-1.5 text-xs text-[#d2d7e3] focus:outline-none focus:border-[#00a859]/50"
                        dir="ltr"
                      />
                    )}
                  />
                </EnhancedCard>
              </>
            )}
          </div>

          {/* RIGHT: Preview */}
          <div className="space-y-4">
            <EnhancedCard padding="none" className="overflow-hidden sticky top-4">
              <div className="px-4 py-3 border-b border-[#263248] bg-[#0b1019] flex items-center gap-2">
                <Eye size={13} className="text-[#8592ad]" />
                <span className="text-xs font-bold uppercase tracking-wider text-[#8592ad]">Content Preview</span>
                <span className="ms-auto text-[10px] font-semibold text-[#8592ad]">
                  {mdLang === 'ar' ? 'العربية' : 'English'}
                </span>
              </div>
              <div className="max-h-[calc(100vh-220px)] overflow-y-auto custom-scrollbar p-6">
                {videoId && (
                  <LessonVideo videoId={videoId} title={titleEn || titleAr || 'Lesson video'} className="mb-6" />
                )}
                <MarkdownPreview content={mdFor(markdownContent, mdLang)} />
              </div>
            </EnhancedCard>
          </div>
        </div>
      )}
    </CreatorLayout>
  );
};

export default ProgrammingConceptEditor;
