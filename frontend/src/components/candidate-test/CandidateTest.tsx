import { useState, useEffect, useRef, useCallback } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  Camera,
  CameraOff,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Image,
  Loader2,
  ShieldAlert,
  Video,
  X,
} from 'lucide-react';

import { useFullscreenGuard } from '../../hooks/useFullscreenGuard';
import type { Violation } from '../../hooks/useFullscreenGuard';
import { LOGO_URL } from '../../utils';
import { CircularTimer } from './CircularTimer';
import { PreStartChecklist } from './PreStartChecklist';
import { ResultShell, ResultIcon, CountUp, Confetti } from './ResultScreen';
import { MAX_WARNINGS, TOTAL_TEST_SECONDS, VIOLATION_LABELS } from './constants';
import { formatTime, formatDuration, parseOptions, questionTypeLabel } from './utils';
import type { Question, CandidateTestProps, TestConfig } from './types';

type Props = CandidateTestProps;

/* ── Test recording settings ─────────────────────────────────── */
const RECORD_WIDTH = 320;
const RECORD_HEIGHT = 240;
const RECORD_FPS = 15;
const RECORD_CHUNK_MS = 30_000;
const RECORD_BITRATE = 150_000;
const findSupportedMimeType = () => {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') return null;
  const candidates = ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm'];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || null;
};

/* ─── Component ───────────────────────────────────────────── */
export const CandidateTest: React.FC<Props> = ({ token }) => {
  const [questions, setQuestions] = useState<Question[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [testStarted, setTestStarted] = useState(false);
  const [testFinished, setTestFinished] = useState(false);
  const [flaggedLocked, setFlaggedLocked] = useState(false);
  const [timeLeft, setTimeLeft] = useState(0);
  const [totalDuration, setTotalDuration] = useState(0);
  const [warningBanner, setWarningBanner] = useState<string | null>(null);
  const [imageError, setImageError] = useState(false);
  const [isPreparing, setIsPreparing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [quietChecked, setQuietChecked] = useState(false);
  const [rulesChecked, setRulesChecked] = useState(false);
  const [testConfig, setTestConfig] = useState<TestConfig | null>(null);
  const [configLoading, setConfigLoading] = useState(!token);
  const [showLowTimeWarning, setShowLowTimeWarning] = useState(false);
  const [imageHovered, setImageHovered] = useState(false);
  const [focusedOptIdx, setFocusedOptIdx] = useState(0);
  const [recordedViolations, setRecordedViolations] = useState<Violation[]>([]);
  const [terminated, setTerminated] = useState<string | null>(() => {
    if (typeof window !== 'undefined' && token) {
      if (sessionStorage.getItem('hat_test_started') === token) {
        return 'Your test was terminated because the page was refreshed. Retaking is not allowed.';
      }
    }
    return null;
  });
  const containerRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const autoSubmittedRef = useRef(false);
  const lowTimeShownRef = useRef(false);
  const previewVideoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const seqRef = useRef(0);
  const drawTimerRef = useRef<number | null>(null);
  const [cameraState, setCameraState] = useState<'idle' | 'starting' | 'recording' | 'unavailable' | 'stopped'>('idle');
  const [chunkStats, setChunkStats] = useState<{
    generated: number;
    uploaded: number;
    uploading: boolean;
    failed: number;
  }>({
    generated: 0,
    uploaded: 0,
    uploading: false,
    failed: 0,
  });
  const inFlightUploadsRef = useRef<Set<number>>(new Set());
  const optionsListRef = useRef<HTMLDivElement>(null);
  const progressStripRef = useRef<HTMLDivElement>(null);

  /* ── Post violation to backend in real-time ─────────── */
  const postViolation = useCallback(
    async (violation: Violation) => {
      try {
        await fetch('/api/hat/violations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            candidate_token: token,
            type: violation.type,
            count: violation.count,
            timestamp: violation.timestamp,
          }),
        });
      } catch {
        /* Network failure — violation was already recorded client-side.
           Backend already has previously sent violations so nothing is lost. */
      }
    },
    [token],
  );

  /* ── Pre-start test settings (from project/process) ─── */
  useEffect(() => {
    let cancelled = false;
    if (!token) return;
    (async () => {
      try {
        const res = await fetch(
          `/api/hat/test-config?candidate_token=${encodeURIComponent(token)}`
        );
        const result = await res.json();
        if (!cancelled && res.ok && result.success && result.data) {
          setTestConfig(result.data);
        }
      } catch {
        /* keep defaults if the config can't be loaded */
      } finally {
        if (!cancelled) setConfigLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  /* ── Test video recording with automatic retry & progress tracking ─── */
  const uploadVideoChunk = useCallback(
    async (blob: Blob, seq: number, attempt = 1): Promise<boolean> => {
      if (!blob || blob.size === 0 || !token) return false;
      inFlightUploadsRef.current.add(seq);
      setChunkStats((prev) => ({
        ...prev,
        uploading: true,
      }));

      try {
        const formData = new FormData();
        formData.append('candidate_token', token);
        formData.append('seq', String(seq));
        formData.append('video', blob, `chunk-${seq}.webm`);

        const res = await fetch('/api/hat/tests/video', {
          method: 'POST',
          body: formData,
        });

        if (!res.ok) {
          throw new Error(`Upload failed with status ${res.status}`);
        }

        inFlightUploadsRef.current.delete(seq);
        setChunkStats((prev) => ({
          ...prev,
          uploaded: prev.uploaded + 1,
          uploading: inFlightUploadsRef.current.size > 0,
        }));
        return true;
      } catch {
        if (attempt < 3) {
          // Retry with exponential backoff on network drop or server hiccup
          await new Promise((r) => setTimeout(r, 1200 * attempt));
          return uploadVideoChunk(blob, seq, attempt + 1);
        }
        inFlightUploadsRef.current.delete(seq);
        setChunkStats((prev) => ({
          ...prev,
          failed: prev.failed + 1,
          uploading: inFlightUploadsRef.current.size > 0,
        }));
        return false;
      }
    },
    [token],
  );

  const startRecording = useCallback(async () => {
    const mimeType = findSupportedMimeType();
    if (!mimeType || typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraState('unavailable');
      return;
    }

    setCameraState('starting');
    seqRef.current = 0;
    setChunkStats({ generated: 0, uploaded: 0, uploading: false, failed: 0 });
    inFlightUploadsRef.current.clear();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          width: { ideal: RECORD_WIDTH },
          height: { ideal: RECORD_HEIGHT },
          frameRate: { ideal: RECORD_FPS, max: RECORD_FPS },
        },
      });
      streamRef.current = stream;

      const preview = previewVideoRef.current;
      if (preview) {
        preview.srcObject = stream;
        await preview.play().catch(() => {});
      }

      const canvas = document.createElement('canvas');
      canvas.width = RECORD_WIDTH;
      canvas.height = RECORD_HEIGHT;
      const ctx = canvas.getContext('2d');
      canvasRef.current = canvas;

      drawTimerRef.current = window.setInterval(() => {
        if (!ctx || !preview || preview.readyState < 2) return;
        ctx.drawImage(preview, 0, 0, RECORD_WIDTH, RECORD_HEIGHT);
      }, Math.round(1000 / RECORD_FPS));

      const canvasStream = canvas.captureStream(RECORD_FPS);
      const recorder = new MediaRecorder(canvasStream, {
        mimeType,
        videoBitsPerSecond: RECORD_BITRATE,
      });

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          const seq = seqRef.current;
          seqRef.current += 1;
          setChunkStats((prev) => ({
            ...prev,
            generated: seq + 1,
          }));
          void uploadVideoChunk(event.data, seq);
        }
      };

      recorder.start(RECORD_CHUNK_MS);
      recorderRef.current = recorder;
      setCameraState('recording');
    } catch {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      setCameraState('unavailable');
    }
  }, [uploadVideoChunk]);

  const stopRecording = useCallback(async () => {
    if (drawTimerRef.current) {
      window.clearInterval(drawTimerRef.current);
      drawTimerRef.current = null;
    }

    const recorder = recorderRef.current;
    recorderRef.current = null;
    if (recorder && recorder.state !== 'inactive') {
      await new Promise<void>((resolve) => {
        recorder.addEventListener('stop', () => resolve(), { once: true });
        try {
          recorder.stop();
        } catch {
          resolve();
        }
      });
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (previewVideoRef.current) {
      previewVideoRef.current.srcObject = null;
    }
    canvasRef.current = null;

    setCameraState((current) => (current === 'recording' || current === 'starting' ? 'stopped' : current));
  }, []);

  /* Tear down any live camera when the component unmounts (e.g. refresh). */
  useEffect(() => {
    return () => {
      if (drawTimerRef.current) window.clearInterval(drawTimerRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };
  }, []);

  /* ── Fullscreen guard hook ──────────────────────────── */
  const {
    isFullscreen,
    warnings,
    exceededLimit,
    isFullscreenSupported,
    requestFullscreen,
    exitFullscreen,
    violations,
  } = useFullscreenGuard({
    maxWarnings: MAX_WARNINGS,
    enabled: testStarted && !testFinished && !flaggedLocked && !isSubmitting,
    onViolation: (violation) => {
      const label: Record<string, string> = {
        fullscreen_exit: 'Fullscreen exited',
        tab_switch: 'Tab switched',
        window_blur: 'Window focus lost',
        copy: 'Copy attempted',
        paste: 'Paste attempted',
        right_click: 'Right-click attempted',
      };
      setWarningBanner(
        `⚠️ Warning ${violation.count}/${MAX_WARNINGS}: ${label[violation.type] || violation.type} — stay in fullscreen and on this tab.`,
      );
      setTimeout(() => setWarningBanner(null), 4000);
      postViolation(violation);
    },
  });

  useEffect(() => {
    if (violations.length > 0) setRecordedViolations(violations);
  }, [violations]);

  /* ── Auto-submit when limit exceeded ────────────────── */
  useEffect(() => {
    if (exceededLimit && !autoSubmittedRef.current) {
      autoSubmittedRef.current = true;
      finishTest(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exceededLimit]);

  /* ── Terminate on refresh (test already started) ────── */
  useEffect(() => {
    if (!terminated) return;
    sessionStorage.removeItem('hat_test_started');
    if (!token) return;
    (async () => {
      try {
        const res = await fetch(
          `/api/hat/get-test-questions?candidate_token=${encodeURIComponent(token)}`
        );
        const result = await res.json();
        setTerminated(result?.message || terminated);
      } catch {
        /* keep default message */
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ── Low-time warning ───────────────────────────────── */
  useEffect(() => {
    if (!testStarted || testFinished || flaggedLocked) return;
    if (timeLeft > 0 && timeLeft <= 120 && !lowTimeShownRef.current) {
      lowTimeShownRef.current = true;
      setShowLowTimeWarning(true);
    }
  }, [timeLeft, testStarted, testFinished, flaggedLocked]);

  /* ── Reset option focus when question changes ───────── */
  useEffect(() => {
    setFocusedOptIdx(0);
    setImageError(false);
    setImageHovered(false);
  }, [currentIndex]);

  const submitAnswer = useCallback(async (questionId: number, answer: string) => {
    try {
      await fetch('/api/hat/submit-answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ candidate_token: token, question_id: questionId, answer }),
      });
    } catch { /* toast handles errors via fetch interceptor */ }
  }, [token]);

  const finishTest = useCallback(async (wasFlagged = false) => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    setShowLowTimeWarning(false);
    sessionStorage.removeItem('hat_test_started');
    if (timerRef.current) clearInterval(timerRef.current);
    try { await exitFullscreen(); } catch { }
    await stopRecording();

    // Ensure all in-flight chunk uploads finish before completing test
    const flushStart = Date.now();
    while (inFlightUploadsRef.current.size > 0 && Date.now() - flushStart < 4000) {
      await new Promise((r) => setTimeout(r, 200));
    }

    try {
      await fetch('/api/hat/complete-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ candidate_token: token }),
      });
    } catch { /* toast handles errors via fetch interceptor */ }
    // Brief submitting state for transition polish
    await new Promise((r) => setTimeout(r, 700));
    setIsSubmitting(false);
    if (wasFlagged) {
      setFlaggedLocked(true);
    } else {
      setTestFinished(true);
    }
  }, [token, exitFullscreen, isSubmitting, stopRecording]);

  useEffect(() => {
    if (!testStarted || testFinished || flaggedLocked || isSubmitting) return;
    timerRef.current = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) { finishTest(); return 0; }
        return prev - 1;
      });
    }, 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [testStarted, testFinished, flaggedLocked, isSubmitting, finishTest]);

  /* ── Actions ─────────────────────────────────────────── */
  const startTest = async () => {
    if (isPreparing || !quietChecked || !rulesChecked) return;
    setIsPreparing(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/hat/get-test-questions?candidate_token=${encodeURIComponent(token!)}`
      );
      const result = await res.json();
      if (!res.ok || !result.success) {
        setError(result.message || 'Failed to load questions.');
        setIsPreparing(false);
        return;
      }

      const data = result.data;
      setQuestions(data.questions);
      setCurrentIndex(data.current_index ?? 0);
      const durationSec = data.duration_seconds || testConfig?.duration_seconds || TOTAL_TEST_SECONDS;
      setTimeLeft(durationSec);
      setTotalDuration(durationSec);

      const restored: Record<number, string> = {};
      data.questions.forEach((q: Question) => {
        if (q.answer) restored[q.id] = q.answer;
      });
      if (Object.keys(restored).length > 0) setAnswers(restored);

      // Brief "preparing" beat so the countdown is visible
      await new Promise((r) => setTimeout(r, 600));

      if (isFullscreenSupported) {
        await requestFullscreen(containerRef.current ?? undefined);
      }
      sessionStorage.setItem('hat_test_started', token ?? '');
      setTestStarted(true);
      startRecording();
    } catch {
      setError('Network error — unable to load questions.');
    } finally {
      setIsPreparing(false);
    }
  };

  const handleOptionSelect = (questionId: number, option: string) => {
    setAnswers((prev) => ({ ...prev, [questionId]: option }));
  };

  const handleNext = async () => {
    const currentQ = questions[currentIndex];
    if (!currentQ || !answers[currentQ.id]) return;
    await submitAnswer(currentQ.id, answers[currentQ.id]);
    if (currentIndex < questions.length - 1) {
      setCurrentIndex((p) => p + 1);
    } else {
      await finishTest();
    }
  };

  const scrollProgressDotIntoView = (index: number) => {
    const strip = progressStripRef.current;
    if (!strip) return;
    const el = strip.querySelector(`[data-step="${index}"]`) as HTMLElement | null;
    el?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  };

  /* ── Keyboard nav for options ────────────────────────── */
  const handleOptionsKeyDown = (
    e: React.KeyboardEvent,
    q: Question,
    opts: string[],
  ) => {
    if (opts.length === 0) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      setFocusedOptIdx((i) => Math.min(opts.length - 1, i + 1));
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      setFocusedOptIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const opt = opts[focusedOptIdx];
      if (opt) handleOptionSelect(q.id, opt);
    }
  };

  /* ── Option renderer ─────────────────────────────────── */
  const renderOptions = (q: Question) => {
    const opts = parseOptions(q.options);

    if (opts.length === 0) {
      const value = answers[q.id] || '';
      return (
        <div className="flex flex-col h-full min-h-[14rem] justify-center gap-2">
          <label htmlFor={`answer-${q.id}`} className="text-sm font-semibold text-slate-500">
            Written response
          </label>
          <textarea
            id={`answer-${q.id}`}
            rows={6}
            placeholder="Type your answer here… Be clear and concise."
            value={value}
            onChange={(e) => {
              setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }));
            }}
            className="w-full h-full min-h-[200px] p-5 border border-slate-300 rounded-md
              focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 focus:border-blue-500
              transition-all resize-none text-slate-700 text-base leading-relaxed
              placeholder:text-slate-400 bg-slate-50/60"
          />
          <p className="text-[11px] text-slate-400 text-right tabular-nums">
            {value.trim().length === 0
              ? 'An answer is required to continue'
              : `${value.trim().length} character${value.trim().length === 1 ? '' : 's'}`}
          </p>
        </div>
      );
    }

    return (
      <div
        ref={optionsListRef}
        role="listbox"
        aria-label="Answer options"
        tabIndex={0}
        onKeyDown={(e) => handleOptionsKeyDown(e, q, opts)}
        className="flex flex-col gap-3.5 h-full min-h-[14rem] justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30 rounded-md"
      >
        {opts.map((opt, idx) => {
          const selected = answers[q.id] === opt;
          const focused = focusedOptIdx === idx;
          return (
            <button
              key={idx}
              id={`opt-${q.id}-${idx}`}
              type="button"
              role="option"
              aria-selected={selected}
              aria-label={`Option ${idx + 1}${selected ? ', selected' : ''}`}
              onClick={() => {
                setFocusedOptIdx(idx);
                handleOptionSelect(q.id, opt);
              }}
              onFocus={() => setFocusedOptIdx(idx)}
              className={`stagger-item w-full text-left [perspective:1000px] group cursor-pointer rounded-md
                focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 focus-visible:ring-offset-2
                transition-transform duration-200
                ${focused && !selected ? 'scale-[1.01]' : ''}
                ${selected ? '' : 'hover:-translate-y-0.5'}`}
              style={{ ['--stagger-i' as string]: idx }}
            >
              <div
                className={`relative min-h-[4.5rem] sm:min-h-[5rem] w-full transition-transform duration-500 ease-out [transform-style:preserve-3d] ${selected
                  ? '[transform:rotateY(180deg)]'
                  : 'group-hover:[transform:rotateY(180deg)] group-focus-visible:[transform:rotateY(180deg)]'
                  }`}
              >
                {/* Front */}
                <div
                  className={`absolute inset-0 [backface-visibility:hidden] flex items-center justify-center gap-2 rounded-md border bg-slate-50/90 text-slate-600 font-semibold text-base tracking-wide shadow-sm transition-shadow
                    ${selected ? 'border-blue-500 ring-1 ring-blue-500/20' : 'border-slate-300 group-hover:shadow-md group-hover:ring-1 group-hover:ring-blue-200/80'}
                    ${focused && !selected ? 'ring-1 ring-blue-300' : ''}`}
                >
                  Option {idx + 1}
                </div>
                {/* Back */}
                <div
                  className={`absolute inset-0 [transform:rotateY(180deg)] [backface-visibility:hidden] flex items-center gap-3 px-5 py-3 rounded-md border shadow-md transition-colors
                    ${selected
                      ? 'bg-blue-600 border-blue-600 text-white ring-2 ring-blue-600/30'
                      : 'bg-white text-slate-800 border-slate-300'}`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded text-[12px] font-bold
                      ${selected ? 'bg-white/20 text-white ring-1 ring-white/40 animate-pop-in' : 'bg-slate-100 text-slate-500'}`}
                  >
                    {selected ? <Check size={16} strokeWidth={3} /> : idx + 1}
                  </span>
                  <span
                    className={`flex-1 text-base font-medium leading-snug break-words whitespace-normal ${selected ? 'text-white' : 'text-slate-800'
                      }`}
                  >
                    {opt}
                  </span>
                  {selected && (
                    <CheckCircle2 size={20} className="text-white shrink-0" aria-hidden />
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    );
  };

  const goHome = () => {
    window.location.href = '/';
  };

  /* ── Error state ─────────────────────────────────────── */
  if (error && !testStarted) {
    return (
      <ResultShell accent="danger">
        <ResultIcon accent="danger" icon={AlertCircle} />
        <h2 className="text-xl font-semibold text-white mb-1.5 tracking-tight">
          Unable to Load Assessment
        </h2>
        <p className="text-white/90 text-base mb-5 leading-relaxed">{error}</p>
        <p className="text-sm text-white/98 mb-5">
          Please contact your recruiter or try refreshing the page.
        </p>
        <button
          type="button"
          onClick={() => {
            setError(null);
            setIsPreparing(false);
          }}
          className="w-full sm:w-auto px-6 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm rounded-md font-semibold transition-colors shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2"
        >
          Try Again
        </button>
      </ResultShell>
    );
  }

  /* ── Submitting transition ───────────────────────────── */
  if (isSubmitting) {
    return (
      <ResultShell accent="success">
        <div className="flex flex-col items-center gap-4 py-4">
          <Loader2 size={36} className="animate-spin text-blue-600" aria-hidden />
          <div>
            <h2 className="text-lg font-semibold text-slate-900 tracking-tight">
              Submitting responses…
            </h2>
            <p className="text-sm text-slate-500 mt-1.5">
              Please wait while we securely record your answers.
            </p>
          </div>
        </div>
      </ResultShell>
    );
  }

  /* ── Terminated state (page refreshed after test start) ── */
  if (terminated) {
    return (
      <ResultShell accent="danger">
        <ResultIcon accent="danger" icon={Ban} />
        <h2 className="text-xl font-semibold text-slate-900 mb-2 tracking-tight">
          Assessment Terminated
        </h2>
        <p className="text-slate-500 text-sm leading-relaxed mb-4">
          This session has ended and cannot be resumed. Refreshing or leaving mid-test is not allowed.
        </p>
        <div className="text-left rounded-md bg-rose-50/80 border border-rose-100 px-4 py-3 mb-5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-600 mb-2">
            Why this happened
          </p>
          <ul className="space-y-1.5">
            <li className="flex items-start gap-2 text-sm text-rose-800/90">
              <Ban size={14} className="mt-0.5 shrink-0" />
              <span>{terminated}</span>
            </li>
          </ul>
        </div>
        <p className="text-xs text-slate-400 mb-5 leading-relaxed">
          If you believe this was a mistake, please contact your recruiter for guidance.
        </p>
        <button
          id="btn-close-terminated"
          type="button"
          onClick={goHome}
          className="w-full sm:w-auto px-6 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm rounded-md font-semibold transition-colors shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2"
        >
          Return to Home
        </button>
      </ResultShell>
    );
  }

  /* ── Flagged / Locked state (auto-submitted due to violations) ── */
  if (flaggedLocked) {
    const reasons =
      recordedViolations.length > 0
        ? recordedViolations.map((v) => VIOLATION_LABELS[v.type] || v.type)
        : [`${warnings || MAX_WARNINGS} proctoring violation(s) recorded`];
    const uniqueReasons = [...new Set(reasons)];

    return (
      <ResultShell accent="warning">
        <ResultIcon accent="warning" icon={ShieldAlert} />
        <h2 className="text-xl font-semibold text-white mb-2 tracking-tight">
          Flagged for Review
        </h2>
        <p className="text-white/90 text-sm leading-relaxed mb-4">
          Your responses were submitted automatically after multiple proctoring alerts.
          A reviewer will look over your attempt — this is not necessarily a final rejection.
        </p>
        <div className="text-left rounded-md bg-amber-50/80 border border-amber-100 px-4 py-3 mb-5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 mb-2">
            Violations recorded
          </p>
          <ul className="space-y-1.5">
            {uniqueReasons.map((reason, i) => (
              <li key={i} className="flex items-start gap-2 text-sm text-amber-900/90">
                <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-600" />
                <span>{reason}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2.5 text-xs text-amber-700/80 font-medium">
            {warnings}/{MAX_WARNINGS} warning limit reached
          </p>
        </div>
        <button
          id="btn-close-flagged"
          type="button"
          onClick={goHome}
          className="w-full sm:w-auto px-6 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm rounded-md font-semibold transition-colors shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2"
        >
          Return to Home
        </button>
      </ResultShell>
    );
  }

  /* ── Finished state ──────────────────────────────────── */
  if (testFinished) {
    const answeredCount = Object.keys(answers).filter((id) => answers[Number(id)]?.trim()).length;
    const timeUsed = Math.max(0, totalDuration - timeLeft);

    return (
      <ResultShell accent="success">
        <Confetti />
        <h2 className="text-xl font-semibold text-white mb-2 tracking-tight">
          You&apos;re all set!
        </h2>
        <p className="text-white text-sm leading-relaxed mb-5">
          Great work — your responses have been recorded securely. You can close this window.
        </p>
        <div className="grid grid-cols-3 gap-2 mb-5">
          {[
            { label: 'Answered', value: `${answeredCount}/${questions.length || answeredCount}`, count: answeredCount },
            { label: 'Time used', value: formatDuration(timeUsed) },
            { label: 'Status', value: 'Submitted' },
          ].map((stat, i) => (
            <div
              key={stat.label}
              className="rounded-md bg-slate-50 border border-slate-200 px-2 py-3 stagger-item"
              style={{ ['--stagger-i' as string]: i }}
            >
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                {stat.label}
              </p>
              <p className="text-sm font-semibold text-slate-800 tabular-nums">
                {stat.count !== undefined
                  ? <><CountUp value={stat.count} />/{questions.length || answeredCount}</>
                  : stat.value}
              </p>
            </div>
          ))}
        </div>
        <button
          id="btn-close-test"
          type="button"
          onClick={goHome}
          className="w-full px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white text-sm rounded-md font-semibold transition-all shadow-md shadow-blue-600/20 hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
        >
          Return to Home
        </button>
      </ResultShell>
    );
  }

  /* ── Pre-start screen ────────────────────────────────── */
  if (!testStarted) {
    return (
      <PreStartChecklist
        isFullscreenSupported={isFullscreenSupported}
        quietChecked={quietChecked}
        rulesChecked={rulesChecked}
        isPreparing={isPreparing}
        testConfig={testConfig}
        configLoading={configLoading}
        onToggleQuiet={setQuietChecked}
        onToggleRules={setRulesChecked}
        onStart={startTest}
      />
    );
  }

  /* ── Active Test ─────────────────────────────────────── */
  const q = questions[currentIndex];
  const progress = questions.length > 0 ? ((currentIndex + 1) / questions.length) * 100 : 0;
  const optionCount = q ? parseOptions(q.options).length : 0;
  const hasAnswer = Boolean(q && answers[q.id]?.trim());
  const isLast = currentIndex === questions.length - 1;

  /* Loading skeleton if questions not yet available */
  if (!q) {
    return (
      <div
        ref={containerRef}
        className="fixed inset-0 z-50 bg-cover bg-center bg-no-repeat flex flex-col overflow-hidden font-sans"
        style={{ backgroundImage: "url('/background.png')" }}
      >
        <header className="shrink-0 bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-5 py-3 flex items-center gap-3">
          <div className="h-7 w-7 rounded-lg bg-slate-200 animate-pulse" />
          <div className="flex-1 h-2 rounded-full bg-slate-100 animate-pulse" />
          <div className="h-8 w-20 rounded-full bg-slate-100 animate-pulse" />
        </header>
        <main className="flex-1 p-4 sm:p-6">
          <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-[7fr_3fr] gap-6 h-full min-h-[22rem]">
            {[0, 1].map((i) => (
              <div
                key={i}
                className="bg-white/25 backdrop-blur-xl rounded-2xl border border-white/40 shadow-lg shadow-slate-900/10 p-7 space-y-4"
              >
                <div className="h-3 w-24 rounded bg-slate-100/80 animate-pulse" />
                <div className="h-5 w-full rounded bg-slate-100/80 animate-pulse" />
                <div className="h-5 w-5/6 rounded bg-slate-100/80 animate-pulse" />
                <div className="h-5 w-2/3 rounded bg-slate-100/80 animate-pulse" />
                <div className="h-24 rounded-md bg-white/30 animate-pulse mt-6" />
              </div>
            ))}
          </div>
        </main>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-50 bg-cover bg-center bg-no-repeat flex flex-col overflow-hidden font-sans"
      style={{ backgroundImage: "url('/background.png')" }}
    >
      {/* ── Warning Banner ────────────────────────────────── */}
      {warningBanner && (
        <div key={warningBanner} className="relative shrink-0 bg-amber-500 text-white text-center text-xs font-semibold py-2 px-4 flex items-center justify-center gap-2 z-20 animate-fade-in animate-shake">
          <ShieldAlert size={14} className="animate-urgency-pulse" />
          {warningBanner}
        </div>
      )}

      {/* ── Low-time toast ────────────────────────────────── */}
      {showLowTimeWarning && (
        <div
          role="alertdialog"
          aria-labelledby="low-time-title"
          className="absolute top-16 left-1/2 -translate-x-1/2 z-30 w-[min(92vw,22rem)] rounded-lg bg-white shadow-xl border border-amber-200/80 p-4 animate-[fadeInUp_0.3s_ease-out]"
        >
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-amber-50 text-amber-600 border border-amber-100">
              <Clock size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <p id="low-time-title" className="text-sm font-semibold text-slate-900">
                Time is running out
              </p>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                Less than {formatTime(timeLeft)} remaining. Finish your current answer and submit when ready.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowLowTimeWarning(false)}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              aria-label="Dismiss time warning"
              title="Dismiss"
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}

      {/* ── Top Bar ──────────────────────────────────────── */}
      <header className="relative shrink-0 bg-white/95 backdrop-blur-md border-b border-slate-300/70 px-3 sm:px-5 lg:px-6 py-2.5 flex items-center gap-2 sm:gap-3 z-10">
        <img src={LOGO_URL} alt="Highspring" className="h-7 w-7 object-contain shrink-0" />

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between mb-1 gap-2">
            <span className="text-[11px] font-semibold text-slate-500 tracking-wide truncate">
              Question {currentIndex + 1} / {questions.length}
            </span>
            <span className="text-[11px] text-slate-400 shrink-0">{Math.round(progress)}% complete</span>
          </div>
          <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
            <div
              className="bg-blue-600 h-full rounded-full transition-all duration-700 ease-out"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        <CircularTimer timeLeft={timeLeft} total={totalDuration || timeLeft || 1} />

        {/* ── Camera preview & dynamic chunk progress indicator ── */}
        <div className="flex items-center gap-2">
          <div
            className="relative h-9 w-14 sm:h-10 sm:w-16 flex-none overflow-hidden rounded-lg border border-slate-200/80 bg-slate-900/90 shadow-sm flex items-center justify-center"
            title={
              cameraState === 'recording'
                ? 'Camera recording active'
                : cameraState === 'stopped'
                ? 'Camera recording stopped'
                : cameraState === 'starting'
                ? 'Initializing camera...'
                : 'Camera preview'
            }
            aria-label={cameraState === 'recording' ? 'Camera recording in progress' : 'Camera preview'}
          >
            {cameraState === 'recording' || cameraState === 'starting' ? (
              <video ref={previewVideoRef} autoPlay playsInline muted className="h-full w-full object-cover" />
            ) : cameraState === 'unavailable' ? (
              <CameraOff size={16} className="text-slate-300" />
            ) : cameraState === 'stopped' ? (
              <Video size={16} className="text-slate-300/70" />
            ) : (
              <Camera size={16} className="text-slate-300" />
            )}

            {cameraState === 'recording' && (
              <span className="absolute left-1 top-1 inline-flex items-center gap-1 rounded bg-rose-600/90 px-1 py-0.5 text-[9px] font-bold leading-none text-white shadow">
                <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                REC
              </span>
            )}
            {cameraState === 'starting' && (
              <span className="absolute inset-0 flex items-center justify-center bg-slate-900/40">
                <Loader2 size={14} className="animate-spin text-white" />
              </span>
            )}
          </div>

          {/* Dynamic real-time chunk upload & processing progress */}
          {cameraState === 'recording' && chunkStats.generated > 0 && (
            <div
              className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200/90 text-[11px] font-mono shadow-xs select-none"
              title={`${chunkStats.uploaded} of ${chunkStats.generated} clips stored on server${
                chunkStats.uploading ? ' (uploading in real time)' : ''
              }${chunkStats.failed > 0 ? ` (${chunkStats.failed} retrying)` : ''}`}
            >
              <span
                className={`h-2 w-2 rounded-full transition-colors ${
                  chunkStats.uploading
                    ? 'bg-blue-500 animate-ping'
                    : chunkStats.failed > 0
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
                }`}
              />
              <span className="font-semibold text-slate-700">
                {chunkStats.uploaded}/{chunkStats.generated}
              </span>
              <span className="text-slate-400 text-[10px]">clips</span>
            </div>
          )}
        </div>

        {isFullscreen && (
          <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-100 text-emerald-700 text-[11px] font-semibold">
            <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Proctored
          </div>
        )}

        {warnings > 0 && (
          <div
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 text-[11px] font-semibold"
            title={`${warnings} of ${MAX_WARNINGS} warnings`}
            aria-label={`${warnings} of ${MAX_WARNINGS} warnings`}
          >
            <ShieldAlert size={11} />
            {warnings}/{MAX_WARNINGS}
          </div>
        )}
      </header>

      {/* ── Question Area ─────────────────────────────────── */}
      <main className="relative flex-1 overflow-y-auto">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 lg:py-8 h-full flex items-stretch">
          <div className="grid grid-cols-1 lg:grid-cols-[7fr_3fr] gap-5 sm:gap-6 lg:gap-8 w-full min-h-0 lg:min-h-[28rem] my-auto">
            {/* Left — Question (70%) — keyed by question id so each new question fades+rises in */}
            <div
              key={q.id}
              className="bg-white/25 backdrop-blur-xl rounded-2xl border border-white/40 shadow-lg shadow-slate-900/10 ring-1 ring-white/20 p-6 sm:p-7 lg:p-8 flex flex-col justify-start min-h-[18rem] lg:min-h-[28rem] overflow-visible relative animate-fade-up-sm"
            >
              <div
                className={`transition-all duration-300 ease-out ${imageHovered
                  ? 'blur-md opacity-40 select-none pointer-events-none scale-[0.99]'
                  : 'blur-0 opacity-100'
                  }`}
              >
                <div className="mb-5">
                  <span className="inline-flex items-center px-2.5 py-1 rounded text-[11px] font-bold uppercase tracking-wider bg-blue-50/80 text-blue-700 border border-blue-100/80 backdrop-blur-sm">
                    {questionTypeLabel(q.question_type)}
                  </span>
                </div>

                <h2 className="text-lg sm:text-xl lg:text-2xl font-semibold text-slate-900 leading-relaxed tracking-tight">
                  {q.question}
                </h2>
              </div>

              {q.question_url && (
                <div
                  className="mt-6 self-start relative z-30"
                  onMouseEnter={() => setImageHovered(true)}
                  onMouseLeave={() => setImageHovered(false)}
                >
                  <div className="group/ref relative inline-flex">
                    {/* Compact image icon */}
                    <span
                      id="btn-image-reference"
                      className={`relative flex h-12 w-12 items-center justify-center rounded-xl border border-blue-200/80 bg-white/70 backdrop-blur-sm text-blue-600 shadow-sm cursor-zoom-in transition-all duration-300 ${imageHovered ? 'opacity-0 scale-90' : 'opacity-100 scale-100'
                        }`}
                      aria-label="Hover to expand reference image"
                      title="Hover to expand"
                    >
                      <Image size={22} />
                    </span>

                    {/* Expanded image — sharp over blurred question */}
                    <div
                      className={`absolute left-0 top-0 z-40 w-12 origin-top-left transition-all duration-300 ease-out ${imageHovered
                        ? 'pointer-events-auto opacity-100 scale-100 w-[min(100vw-4rem,22rem)] sm:w-[26rem]'
                        : 'pointer-events-none opacity-0 scale-75'
                        }`}
                    >
                      <div className="overflow-hidden rounded-xl border border-white/60 bg-white/95 backdrop-blur-md shadow-2xl shadow-slate-900/30 ring-1 ring-slate-200/70">
                        {imageError ? (
                          <div className="flex flex-col items-center gap-2 px-6 py-10 text-slate-400">
                            <AlertCircle size={28} className="text-rose-400" />
                            <p className="text-xs font-medium">Failed to load image</p>
                          </div>
                        ) : (
                          <img
                            src={q.question_url}
                            alt="Question reference"
                            onError={() => setImageError(true)}
                            className="block w-full max-h-[22rem] object-contain bg-slate-50/80"
                          />
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Right — Options (30%) */}
            <div className="bg-white/25 backdrop-blur-xl rounded-2xl border border-white/40 shadow-lg shadow-slate-900/10 ring-1 ring-white/20 p-6 sm:p-7 lg:p-8 flex flex-col min-h-[18rem] lg:min-h-[28rem] relative">
              <div className="mb-5">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {optionCount > 0 ? 'Select an answer' : 'Your answer'}
                </p>
              </div>
              <div className="flex-1 flex flex-col justify-center">
                {renderOptions(q)}
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* ── Bottom Nav ───────────────────────────────────── */}
      <footer className="relative shrink-0 bg-white/95 backdrop-blur-md border-t border-slate-300/70 px-3 sm:px-5 lg:px-6 py-3 flex items-center justify-between gap-3 z-10">
        <div
          ref={progressStripRef}
          className="flex items-center gap-1.5 overflow-x-auto max-w-[50%] sm:max-w-[60%] scrollbar-none py-0.5"
          role="navigation"
          aria-label="Question progress overview"
        >
          {questions.map((qq, i) => {
            const answered = Boolean(answers[qq.id]?.trim());
            const current = i === currentIndex;
            return (
              <button
                key={qq.id}
                type="button"
                data-step={i}
                onClick={() => scrollProgressDotIntoView(i)}
                title={
                  current
                    ? `Current question ${i + 1}`
                    : answered
                      ? `Question ${i + 1} answered`
                      : `Question ${i + 1} unanswered`
                }
                aria-label={
                  current
                    ? `Current question ${i + 1}`
                    : answered
                      ? `Question ${i + 1} answered`
                      : `Question ${i + 1} unanswered`
                }
                aria-current={current ? 'step' : undefined}
                className={`shrink-0 w-8 h-8 rounded text-[11px] font-bold flex items-center justify-center
                  transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 cursor-default
                  ${current
                    ? 'bg-blue-600 text-white shadow-md shadow-blue-600/25 ring-2 ring-blue-600/20 scale-105'
                    : answered
                      ? 'bg-emerald-500 text-white border border-emerald-400'
                      : 'bg-slate-100 text-slate-400 border border-slate-200'
                  }`}
              >
                {answered && !current ? <Check size={12} strokeWidth={3} /> : i + 1}
              </button>
            );
          })}
        </div>

        {!hasAnswer && (
          <span className="hidden md:inline text-[11px] font-medium text-slate-400 mr-auto ml-2">
            Select an option to {isLast ? 'submit' : 'continue'}
          </span>
        )}

        <button
          id="btn-next-question"
          type="button"
          onClick={handleNext}
          disabled={!hasAnswer}
          aria-disabled={!hasAnswer}            className={`flex items-center gap-1.5 px-6 py-3 rounded-md text-base font-semibold transition-all duration-200 ml-auto shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 btn-press
            ${hasAnswer
              ? 'bg-blue-600 text-white hover:bg-blue-700 hover:-translate-y-0.5 shadow-md shadow-blue-600/25 cursor-pointer'
              : 'bg-slate-200 text-slate-400 cursor-not-allowed shadow-none'}`}
        >
          {isLast ? 'Submit' : 'Next'}
          <ChevronRight size={16} />
        </button>
      </footer>

      <style>{`
        @keyframes fadeInUp {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </div>
  );
};
