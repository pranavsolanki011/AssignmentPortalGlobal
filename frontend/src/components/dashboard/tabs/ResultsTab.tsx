import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Award,
  Download,
  Search,
  AlertCircle,
  Copy,
  Check,
  X as XIcon,
  Video,
  Loader2,
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  SkipBack,
  Maximize2,
  Minimize2,
  RefreshCw,
  Clock,
  Lock,
  ChevronDown,
  ChevronRight,
  FolderKanban,
  Layers,
  ArrowLeft,
  FileSpreadsheet,
} from 'lucide-react';
import { LoadingSpinner, Pagination, DEFAULT_PAGE_SIZE } from '../../ui';
import type { ApiResponse } from '../../../types';
import { toast } from 'react-hot-toast';
import { ProgrammeSummaryModal, type ProgrammeSummaryData } from './ProgrammeSummaryModal';

interface ResultItem {
  test_id: number;
  candidate_id?: number;
  highspring_id?: string;
  registration_status?: string;
  candidate_name: string;
  candidate_email: string;
  programme: string | null;
  project: string | null;
  submitted_at: string | null;
  started_at?: string | null;
  score: number;
  max_marks: number;
  percentage: number;
  pass_mark: number;
  outcome: 'Passed' | 'Failed' | 'Awaiting result';
  is_flagged: boolean;
  auto_submitted?: boolean;
  video_path?: string | null;
  video_available?: boolean;
}

interface ResultsCounts {
  all: number;
  passed: number;
  failed: number;
  awaiting: number;
}

interface ResultsResponse {
  items: ResultItem[];
  total: number;
  pass_mark: number;
  counts?: ResultsCounts;
}

interface CatalogProject {
  id: number | null;
  name: string;
  pass_mark: number;
  result_count: number;
  /** Programme-level bucket for results that have no project. */
  no_project?: boolean;
}

interface CatalogProgramme {
  id: number;
  name: string;
  projects: CatalogProject[];
}

interface CatalogResponse {
  programmes: CatalogProgramme[];
  total_results: number;
}

interface SelectedProject {
  id: number | null;
  name: string;
  programmeName: string;
  /** Results without a project — selected by programme instead of project. */
  noProject?: boolean;
  programmeId?: number;
}

interface ResultsTabProps {
  token: string;
  onLogout: () => void;
}

const initials = (name: string) =>
  name
    .split(' ')
    .filter(Boolean)
    .map((x) => x[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

const formatDate = (iso: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

type FilterStatus = 'all' | 'passed' | 'failed' | 'awaiting';

/* ── Recording player ─────────────────────────────────────────── */

interface VideoProgress {
  completed: number;
  total: number;
  percent: number;
  chunk?: string;
  stage: 'starting' | 'downloading' | 'stitching' | 'ready';
}

interface VideoModalState {
  testId: number;
  candidateName: string;
  status: 'loading' | 'loaded' | 'error';
  src?: string;
  /** Why the player is in its error state, so the copy can name the real cause. */
  reason?: 'unavailable' | 'playback' | 'unauthorized' | 'timeout';
  errorMessage?: string;
  fetchProgress?: VideoProgress;
}

const SKIP_SECONDS = 15;

/** mm:ss, widening to h:mm:ss for the rare full-length recording. */
const formatClock = (seconds: number | null | undefined) => {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return '--:--';
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (value: number) => String(value).padStart(2, '0');
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(secs)}` : `${minutes}:${pad(secs)}`;
};

const STAGE_ICON_BUTTON =
  'flex flex-none cursor-pointer items-center justify-center rounded-full border border-white/15 bg-slate-950/60 text-slate-100 backdrop-blur-sm transition-colors hover:border-white/30 hover:bg-slate-950/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950';

const MetaDivider = () => <span className="h-3 w-px bg-slate-200" aria-hidden="true" />;

/**
 * Read the length of a recording whose container has no duration header.
 *
 * MediaRecorder webm segments (and the stitched file the API returns) report
 * ``Infinity`` until something asks the browser to parse every cluster. A
 * detached element is nudged past the end to force that parse, so the visible
 * player never jumps to the last frame. Returns a dispose function for unmount.
 */
const measureDuration = (source: string, onMeasured: (seconds: number) => void) => {
  const probe = document.createElement('video');
  let settled = false;

  const dispose = () => {
    settled = true;
    probe.removeEventListener('seeked', handleSeeked);
    probe.removeEventListener('error', handleSeeked);
    probe.removeAttribute('src');
    probe.load();
  };

  function handleSeeked() {
    if (settled) return;
    const resolved =
      Number.isFinite(probe.duration) && probe.duration > 0 ? probe.duration : probe.currentTime;
    const usable = Number.isFinite(resolved) && resolved > 0.05;
    dispose();
    if (usable) onMeasured(resolved);
  }

  probe.preload = 'auto';
  probe.muted = true;
  probe.addEventListener('seeked', handleSeeked);
  probe.addEventListener('error', handleSeeked);
  probe.src = source;
  try {
    probe.currentTime = 1e101;
  } catch {
    handleSeeked();
  }

  return dispose;
};

interface RecordingPlayerProps {
  testId: number;
  candidateName: string;
  status: VideoModalState['status'];
  src?: string;
  reason?: VideoModalState['reason'];
  errorMessage?: string;
  fetchProgress?: VideoProgress;
  onClose: () => void;
  onRetry: () => void;
  onPlaybackError: () => void;
}

/**
 * Review player for a proctoring recording.
 *
 * The clip itself is the whole point, so the stage owns the playback controls
 * and the chrome around it stays quiet: a comment-style header naming the
 * candidate, then a dark 16:9 stage with transport, scrubber and file actions.
 * Autoplay is best-effort — when the browser blocks it we ask for a click
 * instead of showing a frozen frame.
 */
const RecordingPlayer: React.FC<RecordingPlayerProps> = ({
  testId,
  candidateName,
  status,
  src,
  reason,
  errorMessage,
  fetchProgress,
  onClose,
  onRetry,
  onPlaybackError,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const durationRef = useRef<number | null>(null);
  const probeStartedRef = useRef(false);
  const disposeProbeRef = useRef<(() => void) | null>(null);
  const autoplayRef = useRef(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [hasFrame, setHasFrame] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number | null>(null);
  const [dimensions, setDimensions] = useState<string | null>(null);
  const [needsPlay, setNeedsPlay] = useState(false);
  const [isHovering, setIsHovering] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const isLoaded = status === 'loaded' && Boolean(src);
  const progress = duration && duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const showTransport = !isPlaying || isHovering || needsPlay;
  const atEnd = duration !== null && currentTime >= duration - 0.2;
  const transportHint = needsPlay
    ? 'Press play to start'
    : atEnd
      ? 'Finished'
      : currentTime > 0.05
        ? 'Paused'
        : 'Recording ready to play';

  const play = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    try {
      await video.play();
      setNeedsPlay(false);
    } catch {
      // Autoplay policy rejected it — surface a real play button instead.
      setNeedsPlay(true);
    }
  }, []);

  const seekTo = useCallback((target: number) => {
    const video = videoRef.current;
    if (!video) return;
    const limit = durationRef.current;
    const next = limit && Number.isFinite(limit) ? Math.min(Math.max(target, 0), limit) : Math.max(target, 0);
    try {
      video.currentTime = next;
    } catch {
      // Seek refused (some browsers on unknown-length webm) — keep the UI honest.
    }
    setCurrentTime(next);
  }, []);

  const seekBy = useCallback(
    (delta: number) => {
      const video = videoRef.current;
      if (!video) return;
      seekTo(video.currentTime + delta);
    },
    [seekTo],
  );

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused || video.ended) void play();
    else video.pause();
  }, [play]);

  const restart = useCallback(() => {
    seekTo(0);
    void play();
  }, [seekTo, play]);

  const toggleFullscreen = useCallback(async () => {
    const stage = stageRef.current;
    if (!stage) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await stage.requestFullscreen();
    } catch {
      // Fullscreen can be blocked by policy; downloading remains available.
    }
  }, []);

  const startAutoplay = useCallback(() => {
    if (autoplayRef.current) return;
    autoplayRef.current = true;
    void play();
  }, [play]);

  /* Reset per-recording state whenever a new blob arrives (including retries). */
  useEffect(() => {
    autoplayRef.current = false;
    probeStartedRef.current = false;
    disposeProbeRef.current?.();
    disposeProbeRef.current = null;
    durationRef.current = null;
    setDuration(null);
    setCurrentTime(0);
    setIsPlaying(false);
    setIsBuffering(isLoaded);
    setHasFrame(false);
    setNeedsPlay(false);
    setDimensions(null);
  }, [src, isLoaded]);

  /* Focus starts inside the dialog and returns to the row that opened it. */
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.focus();
    return () => previous?.focus?.();
  }, []);

  /* Reviewer shortcuts: Esc closes, space toggles, arrows nudge the clip. */
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'A' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if (event.key === ' ' || event.key.toLowerCase() === 'k') {
        event.preventDefault();
        togglePlay();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        seekBy(-5);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        seekBy(5);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose, togglePlay, seekBy]);

  useEffect(() => {
    const handleChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handleChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleChange);
      disposeProbeRef.current?.();
    };
  }, []);

  const handleLoadedMetadata = () => {
    const video = videoRef.current;
    if (!video) return;

    setDimensions(video.videoWidth && video.videoHeight ? `${video.videoWidth}×${video.videoHeight}` : null);

    let measured = 0;
    if (Number.isFinite(video.duration) && video.duration > 0) measured = video.duration;
    else {
      try {
        const end = video.seekable.length > 0 ? video.seekable.end(0) : NaN;
        if (Number.isFinite(end) && end > 0) measured = end;
      } catch {
        measured = 0;
      }
    }
    if (measured > 0) {
      durationRef.current = measured;
      setDuration(measured);
      return;
    }

    if (src && !probeStartedRef.current) {
      probeStartedRef.current = true;
      disposeProbeRef.current = measureDuration(src, (seconds) => {
        durationRef.current = seconds;
        setDuration(seconds);
      });
    }
  };

  const handleCanPlay = () => {
    setIsBuffering(false);
    startAutoplay();
  };

  /* Keep Tab inside the dialog while it is open. */
  const handleTab = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Tab') return;
    const root = dialogRef.current;
    if (!root) return;
    const focusable = Array.from(
      root.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])'),
    );
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const handleScrub = (event: React.ChangeEvent<HTMLInputElement>) => {
    seekTo(Number(event.target.value));
  };

  const downloadName = `test-${testId}-recording.webm`;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center overflow-hidden p-3 sm:p-6 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={`Test recording for ${candidateName}`}
    >
      <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-sm" onClick={onClose} />

      <div
        ref={dialogRef}
        tabIndex={-1}
        onKeyDown={handleTab}
        className="relative flex max-h-[94dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-900/10 bg-white shadow-2xl shadow-slate-950/40 outline-none animate-fade-up"
      >
        {/* Comment-style header: who, which attempt, how long, is it usable */}
        <header className="flex shrink-0 items-start gap-3.5 border-b border-slate-200 bg-white px-5 py-4">
          <div className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-cyan-500 font-heading text-[12.5px] font-semibold text-white">
            {initials(candidateName)}
          </div>

          <div className="min-w-0 flex-1">
            <h3 className="truncate font-heading text-[16.5px] font-bold text-slate-900">{candidateName}</h3>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] text-slate-500">
              <span className="font-mono font-medium text-slate-600">Test #{testId}</span>
              <MetaDivider />
              <span className="inline-flex items-center gap-1">
                <Clock size={12} />
                {formatClock(duration)}
              </span>
              {dimensions && (
                <>
                  <MetaDivider />
                  <span className="font-mono">{dimensions}</span>
                </>
              )}
              <MetaDivider />
              <span className="inline-flex items-center gap-1">
                <Lock size={11} />
                Stored securely
              </span>
            </div>
          </div>

          <div className="flex flex-none items-center gap-2.5">
            {status === 'loading' && (
              <span className="chip chip-amber font-mono">
                <Loader2 size={12} className="animate-spin" />
                {fetchProgress && fetchProgress.total > 0
                  ? fetchProgress.stage === 'stitching'
                    ? 'Stitching...'
                    : `${fetchProgress.completed}/${fetchProgress.total} clips`
                  : 'Fetching'}
              </span>
            )}
            {status === 'loaded' && (
              <span className="chip chip-green">
                <span className="dot animate-pulse" />
                Ready
              </span>
            )}
            {status === 'error' && (
              <span className="chip chip-red">
                <AlertCircle size={12} />
                Unavailable
              </span>
            )}
            <button
              onClick={onClose}
              className="flex h-8 w-8 flex-none cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
              aria-label="Close player"
              title="Close (Esc)"
            >
              <XIcon size={16} />
            </button>
          </div>
        </header>

        {/* Dark stage: the recording, its controls, and nothing else */}
        <div
          ref={stageRef}
          onMouseEnter={() => setIsHovering(true)}
          onMouseLeave={() => setIsHovering(false)}
          className="relative aspect-video max-h-[58dvh] min-h-[200px] w-full overflow-hidden bg-slate-950"
        >
          {isLoaded && (
            <video
              key={src}
              ref={videoRef}
              src={src}
              playsInline
              preload="auto"
              onClick={togglePlay}
              onLoadedMetadata={handleLoadedMetadata}
              onLoadedData={() => setHasFrame(true)}
              onCanPlay={handleCanPlay}
              onPlay={() => {
                setIsPlaying(true);
                setNeedsPlay(false);
              }}
              onPause={() => setIsPlaying(false)}
              onWaiting={() => setIsBuffering(true)}
              onPlaying={() => setIsBuffering(false)}
              onTimeUpdate={() => setCurrentTime(videoRef.current?.currentTime ?? 0)}
              onEnded={() => setIsPlaying(false)}
              onError={onPlaybackError}
              className={`absolute inset-0 h-full w-full object-contain transition-opacity duration-300 ${
                hasFrame ? 'opacity-100' : 'opacity-0'
              }`}
            />
          )}

          {/* Transport: skip back, play/pause, skip forward */}
          {isLoaded && (
            <div
              className={`pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 transition-opacity duration-200 ${
                showTransport ? 'visible opacity-100' : 'invisible opacity-0'
              }`}
            >
              <div className="pointer-events-auto flex items-center gap-3.5">
                <button
                  onClick={() => seekBy(-SKIP_SECONDS)}
                  className={`${STAGE_ICON_BUTTON} relative h-11 w-11`}
                  aria-label={`Back ${SKIP_SECONDS} seconds`}
                  title={`Back ${SKIP_SECONDS}s (←)`}
                >
                  <RotateCcw size={19} />
                  <span className="absolute bottom-[7px] text-[8.5px] font-bold leading-none">{SKIP_SECONDS}</span>
                </button>

                <button
                  onClick={togglePlay}
                  className="flex h-16 w-16 flex-none cursor-pointer items-center justify-center rounded-full bg-white text-slate-900 shadow-xl shadow-slate-950/40 transition-transform hover:scale-[1.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950"
                  aria-label={isPlaying ? 'Pause recording' : atEnd ? 'Replay recording' : 'Play recording'}
                  title={isPlaying ? 'Pause (space)' : atEnd ? 'Replay from the start (space)' : 'Play (space)'}
                >
                  {isPlaying ? (
                    <Pause size={24} fill="currentColor" />
                  ) : (
                    <Play size={24} fill="currentColor" className="ml-1" />
                  )}
                </button>

                <button
                  onClick={() => seekBy(SKIP_SECONDS)}
                  className={`${STAGE_ICON_BUTTON} relative h-11 w-11`}
                  aria-label={`Forward ${SKIP_SECONDS} seconds`}
                  title={`Forward ${SKIP_SECONDS}s (→)`}
                >
                  <RotateCw size={19} />
                  <span className="absolute bottom-[7px] text-[8.5px] font-bold leading-none">{SKIP_SECONDS}</span>
                </button>
              </div>

              {!isPlaying && (
                <p className="rounded-full bg-slate-950/60 px-3 py-1 text-[11px] font-semibold text-slate-200 backdrop-blur-sm">
                  {transportHint}
                </p>
              )}
            </div>
          )}

          {/* Buffering a segment that has not arrived yet */}
          {isLoaded && isBuffering && isPlaying && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/30">
              <Loader2 size={26} className="animate-spin text-blue-400" />
            </div>
          )}

          {status === 'loading' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 bg-slate-950 px-6 select-none">
              {/* Animated visual badge / radar */}
              <div className="relative flex h-16 w-16 items-center justify-center">
                <span className="absolute inset-0 rounded-full border-2 border-blue-500/20 animate-ping duration-1000" />
                <span className="absolute inset-0 rounded-full border border-blue-400/30" />
                <span className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-blue-500 border-r-blue-400" />
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-600/20 text-blue-400 shadow-inner shadow-blue-500/20">
                  <Video size={18} className="animate-pulse" />
                </div>
              </div>

              {/* Stage description & live counters */}
              <div className="flex flex-col items-center text-center max-w-sm">
                <p className="font-heading text-[15px] font-bold tracking-tight text-white">
                  {fetchProgress?.stage === 'stitching'
                    ? 'Stitching recording segments…'
                    : fetchProgress && fetchProgress.total > 0
                    ? 'Fetching test clips in parallel'
                    : 'Connecting to media server…'}
                </p>

                {fetchProgress && fetchProgress.total > 0 ? (
                  <div className="mt-2 flex items-center gap-2">
                    <div className="flex items-baseline gap-1 font-mono">
                      <span className="text-2xl font-extrabold text-blue-400 tracking-tight">
                        {fetchProgress.completed}
                      </span>
                      <span className="text-sm font-semibold text-slate-400">/ {fetchProgress.total} clips</span>
                    </div>
                    <span className="rounded-full bg-blue-500/20 px-2 py-0.5 font-mono text-[11px] font-bold text-blue-300 border border-blue-500/30">
                      {fetchProgress.percent}%
                    </span>
                  </div>
                ) : (
                  <p className="mt-1 text-[11.5px] text-slate-400">
                    Preparing stream for test #{testId}
                  </p>
                )}

                {fetchProgress?.chunk && fetchProgress.stage === 'downloading' && (
                  <p className="mt-1.5 truncate max-w-[280px] font-mono text-[11px] text-slate-400">
                    Received <span className="text-emerald-400 font-semibold">{fetchProgress.chunk}</span>
                  </p>
                )}
              </div>

              {/* Dynamic Progress Bar */}
              <div className="w-full max-w-xs space-y-1.5">
                <div className="relative h-2 w-full overflow-hidden rounded-full bg-white/10 ring-1 ring-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-blue-600 via-cyan-400 to-emerald-400 transition-all duration-150 ease-out shadow-sm shadow-blue-500/50"
                    style={{ width: `${Math.max(5, fetchProgress?.percent ?? 5)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10.5px] text-slate-400 px-0.5">
                  <span className="flex items-center gap-1 font-mono">
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-400 animate-ping" />
                    12 workers active
                  </span>
                  <span className="font-mono">
                    {fetchProgress?.stage === 'stitching' ? 'EBML cluster merging' : 'Fast parallel download'}
                  </span>
                </div>
              </div>

              {/* Dynamic mini-chunks visualization strip */}
              {fetchProgress && fetchProgress.total > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-1 max-w-[260px] pt-1 opacity-80">
                  {Array.from({ length: Math.min(24, fetchProgress.total) }).map((_, idx) => {
                    const filledCount = Math.round((fetchProgress.completed / fetchProgress.total) * Math.min(24, fetchProgress.total));
                    const isDone = idx < filledCount;
                    const isCurrent = idx === filledCount;
                    return (
                      <span
                        key={idx}
                        className={`h-1.5 w-1.5 rounded-sm transition-all duration-200 ${
                          isDone
                            ? 'bg-emerald-400 shadow-sm shadow-emerald-500/50 scale-100'
                            : isCurrent
                            ? 'bg-blue-400 animate-pulse scale-125'
                            : 'bg-white/15'
                        }`}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {status === 'error' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950 px-6 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-rose-500/10 text-rose-400">
                <AlertCircle size={24} />
              </div>
              <p className="text-[13.5px] font-semibold text-slate-100">
                {reason === 'playback'
                  ? 'This recording would not play'
                  : reason === 'unauthorized'
                  ? 'Access Restricted'
                  : reason === 'timeout'
                  ? 'Stitching Timeout'
                  : 'No recording for this test'}
              </p>
              <p className="max-w-[380px] text-[12px] leading-relaxed text-slate-400">
                {errorMessage ||
                  (reason === 'playback'
                    ? 'The file is stored but the browser could not open it. Try again, or download it to check the file itself.'
                    : reason === 'unauthorized'
                    ? 'You do not have permission to view recordings for candidates assigned to other team members.'
                    : reason === 'timeout'
                    ? 'The server took longer than expected to process all clips. Please try again.'
                    : 'The candidate may not have shared their camera, or the upload did not finish. Try again in a moment.')}
              </p>
              <div className="mt-1 flex items-center gap-2">
                <button
                  onClick={onRetry}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950"
                >
                  <RefreshCw size={13} />
                  Try again
                </button>
                {src && (
                  <a
                    href={src}
                    download={downloadName}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-slate-950/60 px-3 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-950/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                  >
                    <Download size={13} />
                    Download file
                  </a>
                )}
              </div>
            </div>
          )}

          {isLoaded && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/95 via-slate-950/70 to-transparent px-4 pb-3.5 pt-14">
              <div className="pointer-events-auto">
                <input
                  type="range"
                  min={0}
                  max={duration && duration > 0 ? duration : 1}
                  step={0.05}
                  value={duration ? Math.min(currentTime, duration) : 0}
                  onChange={handleScrub}
                  disabled={!duration}
                  aria-label="Seek recording"
                  title={duration ? 'Drag to seek' : 'Recording length is still being measured'}
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-full outline-none transition-[height] hover:h-2 focus-visible:h-2 focus-visible:ring-2 focus-visible:ring-blue-400/70 disabled:cursor-not-allowed [&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:cursor-pointer [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white [&::-webkit-slider-runnable-track]:bg-transparent [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-md"
                  style={{
                    background: `linear-gradient(90deg, var(--cyan-500) 0%, var(--blue-500) ${progress}%, rgba(255,255,255,.22) ${progress}%, rgba(255,255,255,.22) 100%)`,
                  }}
                />

                <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
                  <button
                    onClick={restart}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-slate-950/60 px-2.5 py-1.5 text-[11.5px] font-semibold text-slate-100 backdrop-blur-sm transition-colors hover:border-white/30 hover:bg-slate-950/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950"
                  >
                    <SkipBack size={13} />
                    Restart
                  </button>

                  <span className="font-mono text-[12px] tabular-nums text-slate-100">
                    {formatClock(currentTime)}
                    <span className="text-slate-400"> / {formatClock(duration)}</span>
                  </span>

                  <div className="ml-auto flex items-center gap-2">
                    <a
                      href={src}
                      download={downloadName}
                      className={`${STAGE_ICON_BUTTON} h-8 w-8`}
                      aria-label="Download recording"
                      title={`Download ${downloadName}`}
                    >
                      <Download size={14} />
                    </a>
                    <button
                      onClick={toggleFullscreen}
                      className={`${STAGE_ICON_BUTTON} h-8 w-8`}
                      aria-label={isFullscreen ? 'Exit full screen' : 'Full screen'}
                      title={isFullscreen ? 'Exit full screen (Esc)' : 'Full screen'}
                    >
                      {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const ResultsTab: React.FC<ResultsTabProps> = ({ token, onLogout }) => {
  const [view, setView] = useState<'catalog' | 'results'>('catalog');
  const [results, setResults] = useState<ResultItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [filterStatus, setFilterStatus] = useState<FilterStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProject, setSelectedProject] = useState<SelectedProject | null>(null);
  /* Scope-wide outcome counts from the server (ignoring the active status
     tab), so the All/Passed/Failed/Awaiting badges never collapse when a
     filter is active. */
  const [globalCounts, setGlobalCounts] = useState<ResultsCounts | null>(null);

  const [catalog, setCatalog] = useState<CatalogProgramme[]>([]);
  const [catalogTotalResults, setCatalogTotalResults] = useState(0);
  const [isCatalogLoading, setIsCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [expandedProgs, setExpandedProgs] = useState<Record<number, boolean>>({});

  const [summaryModalData, setSummaryModalData] = useState<ProgrammeSummaryData | null>(null);
  const [loadingSummaryProgId, setLoadingSummaryProgId] = useState<number | null>(null);

  const [videoModal, setVideoModal] = useState<VideoModalState | null>(null);
  /* Which recording the in-flight fetch belongs to, so a slow response for a
     row the reviewer already left cannot hijack the player. */
  const requestedTestRef = useRef<number | null>(null);

  const fetchResults = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (searchQuery) params.append('search', searchQuery);
      if (selectedProject) {
        if (selectedProject.noProject) {
          if (selectedProject.programmeId) {
            params.append('programme_id', String(selectedProject.programmeId));
          }
          params.append('no_project', 'true');
        } else if (selectedProject.id != null) {
          params.append('project_id', String(selectedProject.id));
        }
      }
      if (filterStatus !== 'all') params.append('status', filterStatus);
      params.append('skip', String((page - 1) * pageSize));
      params.append('limit', String(pageSize));

      const res = await fetch(`/api/hat/results?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}`, accept: 'application/json' },
      });
      if (res.status === 401) {
        onLogout();
        return;
      }
      const data: ApiResponse<ResultsResponse & { total_pages?: number }> = await res.json();
      if (data.success && data.data) {
        setResults(data.data.items || []);
        setTotal(data.data.total || 0);
        setTotalPages(
          typeof data.data.total_pages === 'number'
            ? data.data.total_pages
            : Math.max(1, Math.ceil((data.data.total || 0) / pageSize))
        );
        setGlobalCounts(data.data.counts || null);
      } else {
        setError(data.message || data.error || 'Failed to fetch results.');
      }
    } catch {
      setError('Error connecting to server.');
    } finally {
      setIsLoading(false);
    }
  }, [token, onLogout, searchQuery, selectedProject, filterStatus, page, pageSize]);

  useEffect(() => {
    if (view !== 'results') return;
    const timer = setTimeout(() => {
      fetchResults();
    }, searchQuery ? 250 : 0);
    return () => clearTimeout(timer);
  }, [view, fetchResults, searchQuery]);

  const fetchCatalog = useCallback(async () => {
    setIsCatalogLoading(true);
    setCatalogError(null);
    try {
      const res = await fetch('/api/hat/results/catalog', {
        headers: { Authorization: `Bearer ${token}`, accept: 'application/json' },
      });
      if (res.status === 401) {
        onLogout();
        return;
      }
      const data: ApiResponse<CatalogResponse> = await res.json();
      if (data.success && data.data) {
        setCatalog(data.data.programmes || []);
        setCatalogTotalResults(data.data.total_results || 0);
      } else {
        setCatalogError(data.message || data.error || 'Failed to fetch programmes.');
      }
    } catch {
      setCatalogError('Error connecting to server.');
    } finally {
      setIsCatalogLoading(false);
    }
  }, [token, onLogout]);

  useEffect(() => {
    fetchCatalog();
  }, [fetchCatalog]);

  const totalProjects = catalog.reduce(
      (sum, p) => sum + (p.projects?.filter((proj) => !proj.no_project).length || 0),
      0,
    );

  const toggleProgExpand = (progId: number) => {
    setExpandedProgs((prev) => ({ ...prev, [progId]: !prev[progId] }));
  };

  const openProject = (prog: CatalogProgramme, project: CatalogProject) => {
    if (project.no_project) {
      setSelectedProject({
        id: null,
        name: project.name,
        programmeName: prog.name,
        noProject: true,
        programmeId: prog.id,
      });
    } else {
      setSelectedProject({ id: project.id!, name: project.name, programmeName: prog.name });
    }
    setFilterStatus('all');
    setSearchQuery('');
    setPage(1);
    setView('results');
  };

  const openAllResults = () => {
    setSelectedProject(null);
    setFilterStatus('all');
    setSearchQuery('');
    setPage(1);
    setView('results');
  };

  const backToCatalog = () => {
    setView('catalog');
    setSelectedProject(null);
    fetchCatalog();
  };

  /* Prefer the server's scope-wide counts; fall back to the loaded rows only
     if the backend predates counts. */
  const counts: ResultsCounts = globalCounts ?? {
    all: total,
    passed: results.filter((r) => r.outcome === 'Passed').length,
    failed: results.filter((r) => r.outcome === 'Failed').length,
    awaiting: results.filter((r) => r.outcome === 'Awaiting result').length,
  };
  const passedCount = counts.passed;
  const failedCount = counts.failed;
  const publishedCount = passedCount + failedCount;
  const passRate = publishedCount > 0 ? Math.round((passedCount / publishedCount) * 100) : 0;

  /* Rank published rows by score, not by the table's submission-recency
     order: a higher percentage is a better rank; earlier submissions win ties.
     Row display order (newest first) stays untouched. */
  const rankByTestId = new Map<number, number>();
  results
    .filter((r) => r.outcome !== 'Awaiting result')
    .slice()
    .sort((a, b) =>
      b.percentage - a.percentage ||
      (a.submitted_at || '').localeCompare(b.submitted_at || ''),
    )
    .forEach((r, rank) => rankByTestId.set(r.test_id, rank + 1));

  const handleExportCSV = async () => {
    try {
      const params = new URLSearchParams();
      if (searchQuery) params.append('search', searchQuery);
      if (selectedProject) {
        if (selectedProject.noProject) {
          if (selectedProject.programmeId) {
            params.append('programme_id', String(selectedProject.programmeId));
          }
          params.append('no_project', 'true');
        } else if (selectedProject.id != null) {
          params.append('project_id', String(selectedProject.id));
        }
      }
      if (filterStatus !== 'all') params.append('status', filterStatus);

      const res = await fetch(`/api/hat/results/csv?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onLogout();
        return;
      }
      if (!res.ok) {
        throw new Error('Failed to export CSV');
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'results.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      const exportedCount = total > 0 ? total : results.length;
      toast.success(`${exportedCount} row${exportedCount === 1 ? '' : 's'} exported`);
    } catch {
      toast.error('Failed to export CSV');
    }
  };

  const openProgrammeSummary = async (prog: CatalogProgramme) => {
    try {
      setLoadingSummaryProgId(prog.id);
      const res = await fetch(`/api/hat/results/programme-summary?programme_id=${prog.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onLogout();
        return;
      }
      const data = await res.json();
      if (data && data.success && data.data) {
        setSummaryModalData(data.data);
      } else {
        toast.error(data?.message || 'Failed to fetch programme project summary');
      }
    } catch {
      toast.error('Network error fetching programme details');
    } finally {
      setLoadingSummaryProgId(null);
    }
  };

  const handleCopyEmail = (email: string) => {
    navigator.clipboard?.writeText(email).then(
      () => toast.success('Email copied'),
      () => toast.error('Failed to copy'),
    );
  };

  const releaseObjectUrl = (url?: string) => {
    if (url) window.URL.revokeObjectURL(url);
  };

  const closeVideoModal = () => {
    requestedTestRef.current = null;
    releaseObjectUrl(videoModal?.src);
    setVideoModal(null);
  };

  const loadRecording = async (testId: number, candidateName: string, previousSrc?: string) => {
    releaseObjectUrl(previousSrc);
    requestedTestRef.current = testId;
    setVideoModal({
      testId,
      candidateName,
      status: 'loading',
      fetchProgress: { completed: 0, total: 0, percent: 0, stage: 'starting' },
    });

    try {
      // Connect to real-time progress stream
      const progressRes = await fetch(`/api/hat/tests/${testId}/video/progress`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (progressRes.status === 401) {
        onLogout();
        return;
      }
      if (progressRes.status === 403) {
        if (requestedTestRef.current === testId) {
          setVideoModal({
            testId,
            candidateName,
            status: 'error',
            reason: 'unauthorized',
            errorMessage: 'You do not have permission to view recordings for this candidate.',
          });
        }
        return;
      }

      if (progressRes.ok && progressRes.body) {
        const reader = progressRes.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (requestedTestRef.current !== testId) {
            void reader.cancel();
            return;
          }
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split('\n\n');
          buffer = parts.pop() ?? '';

          for (const part of parts) {
            const trimmed = part.trim();
            if (trimmed.startsWith('data: ')) {
              try {
                const payload = JSON.parse(trimmed.slice(6));
                if (payload.type === 'start') {
                  setVideoModal((prev) =>
                    prev && prev.testId === testId
                      ? {
                          ...prev,
                          fetchProgress: {
                            completed: 0,
                            total: payload.total,
                            percent: 0,
                            stage: 'downloading',
                          },
                        }
                      : prev,
                  );
                } else if (payload.type === 'progress') {
                  setVideoModal((prev) =>
                    prev && prev.testId === testId
                      ? {
                          ...prev,
                          fetchProgress: {
                            completed: payload.completed,
                            total: payload.total,
                            percent: payload.percent,
                            chunk: payload.chunk,
                            stage: 'downloading',
                          },
                        }
                      : prev,
                  );
                } else if (payload.type === 'stitching') {
                  setVideoModal((prev) =>
                    prev && prev.testId === testId
                      ? {
                          ...prev,
                          fetchProgress: {
                            completed: payload.total,
                            total: payload.total,
                            percent: 100,
                            stage: 'stitching',
                          },
                        }
                      : prev,
                  );
                } else if (payload.type === 'error') {
                  if (requestedTestRef.current === testId) {
                    setVideoModal({
                      testId,
                      candidateName,
                      status: 'error',
                      reason: 'unavailable',
                      errorMessage: payload.message || 'No recording clips found for this test.',
                    });
                  }
                  return;
                }
              } catch {
                // Ignore incomplete JSON chunks
              }
            }
          }
        }
      }

      if (requestedTestRef.current !== testId) return;

      const res = await fetch(`/api/hat/tests/${testId}/video`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onLogout();
        return;
      }
      if (res.status === 403) {
        if (requestedTestRef.current === testId) {
          setVideoModal({
            testId,
            candidateName,
            status: 'error',
            reason: 'unauthorized',
            errorMessage: 'You do not have permission to view recordings for this candidate.',
          });
        }
        return;
      }
      if (res.status === 504 || res.status === 502) {
        if (requestedTestRef.current === testId) {
          setVideoModal({
            testId,
            candidateName,
            status: 'error',
            reason: 'timeout',
            errorMessage: 'The server timed out while assembling the video. Please click Try again.',
          });
        }
        return;
      }
      if (!res.ok) {
        let errorDetail = 'Failed to load recording.';
        if (res.status === 404) {
          errorDetail = 'No recording is available for this test.';
        } else if (res.status === 500) {
          errorDetail = 'The server encountered an error while streaming the video recording.';
        } else {
          errorDetail = `Server returned HTTP ${res.status} error.`;
        }
        if (requestedTestRef.current === testId) {
          setVideoModal({
            testId,
            candidateName,
            status: 'error',
            reason: 'unavailable',
            errorMessage: errorDetail,
          });
        }
        return;
      }
      const blob = await res.blob();
      if (blob.size === 0) {
        if (requestedTestRef.current === testId) {
          setVideoModal({
            testId,
            candidateName,
            status: 'error',
            reason: 'unavailable',
            errorMessage: 'Recording data is empty.',
          });
        }
        return;
      }
      const url = window.URL.createObjectURL(blob);
      if (requestedTestRef.current !== testId) {
        releaseObjectUrl(url);
        return;
      }
      setVideoModal({ testId, candidateName, status: 'loaded', src: url });
    } catch {
      if (requestedTestRef.current === testId) {
        setVideoModal({
          testId,
          candidateName,
          status: 'error',
          reason: 'unavailable',
          errorMessage: 'Network error or connection interrupted while loading video.',
        });
      }
    }
  };

  const openVideo = (r: ResultItem) => {
    void loadRecording(r.test_id, r.candidate_name, videoModal?.src);
  };

  const retryVideo = () => {
    if (!videoModal) return;
    void loadRecording(videoModal.testId, videoModal.candidateName, videoModal.src);
  };

  /* A blob that will not decode is a different failure from a missing recording. */
  const handlePlaybackError = () => {
    setVideoModal((modal) => (modal ? { ...modal, status: 'error', reason: 'playback' } : modal));
  };

  return (
    <div className="flex flex-col gap-5 max-w-[1560px] w-full">
      {view === 'catalog' ? (
        <>
          {/* Header */}
          <section className="card-surface overflow-hidden animate-fade-up">
            <div className="p-5 sm:p-6 flex items-center justify-between gap-4 flex-wrap bg-white">
              <div className="min-w-[240px] flex-1">
                <h1 className="text-lg font-semibold text-[#0B1F3A] font-heading">Results by Project</h1>
                <p className="mt-1 text-slate-500 text-sm">
                  Choose a project to see the results of the candidates assigned to it.
                </p>
              </div>
              <button
                type="button"
                onClick={openAllResults}
                className="btn-primary !py-2 !px-3.5 !text-xs"
              >
                <Award size={15} />
                View all results
              </button>
            </div>
          </section>

          {/* Stats */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="tile stagger-item" style={{ ['--stagger-i' as string]: 0 }}>
              <div className="tile-top">
                <span className="tile-icon i-blue">
                  <Layers size={17} />
                </span>
              </div>
              <div className="tile-fig">{catalog.length}</div>
              <div className="tile-label">Programmes</div>
              <div className="tile-delta">Assessment catalogues</div>
            </div>
            <div className="tile stagger-item" style={{ ['--stagger-i' as string]: 1 }}>
              <div className="tile-top">
                <span className="tile-icon i-cyan">
                  <FolderKanban size={17} />
                </span>
              </div>
              <div className="tile-fig">{totalProjects}</div>
              <div className="tile-label">Projects</div>
              <div className="tile-delta">Across all programmes</div>
            </div>
            <div className="tile stagger-item" style={{ ['--stagger-i' as string]: 2 }}>
              <div className="tile-top">
                <span className="tile-icon i-green">
                  <Award size={17} />
                </span>
              </div>
              <div className="tile-fig">{catalogTotalResults}</div>
              <div className="tile-label">Results</div>
              <div className="tile-delta">Completed assessments</div>
            </div>
            <div className="tile stagger-item" style={{ ['--stagger-i' as string]: 3 }}>
              <div className="tile-top">
                <span className="tile-icon i-amber">
                  <FolderKanban size={17} />
                </span>
              </div>
              <div className="tile-fig">
                {catalog.reduce(
                  (sum, p) =>
                    sum +
                    (p.projects?.filter((proj) => !proj.no_project && proj.result_count > 0).length || 0),
                  0,
                )}
              </div>
              <div className="tile-label">Projects with results</div>
              <div className="tile-delta">Have at least one result</div>
            </div>
          </div>

          {/* Catalogue card */}
          <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="flex items-center justify-between px-6 py-5 border-b border-slate-200 flex-wrap gap-3">
              <div>
                <h2 className="font-heading font-bold text-slate-900 text-lg">Programmes &amp; Projects</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Expand a programme to view its projects and open their results
                </p>
              </div>
            </div>

            {isCatalogLoading ? (
              <div className="py-10">
                <LoadingSpinner label="Loading programmes..." />
              </div>
            ) : catalogError ? (
              <div className="flex flex-col items-center justify-center py-16 gap-3 text-rose-500">
                <AlertCircle size={32} />
                <p className="text-sm font-semibold">{catalogError}</p>
                <button
                  type="button"
                  onClick={fetchCatalog}
                  className="text-xs bg-slate-100 hover:bg-slate-200 text-slate-600 px-3 py-1.5 rounded-md border border-slate-200 transition-colors mt-2 cursor-pointer"
                >
                  Try again
                </button>
              </div>
            ) : catalog.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 gap-3 text-slate-400">
                <Layers size={32} className="text-slate-300" />
                <p className="text-sm font-medium text-slate-600">No programmes configured yet</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {catalog.map((prog, progIdx) => {
                  const expanded = !!expandedProgs[prog.id];
                  const projectCount = prog.projects?.length || 0;
                  const progResultCount = (prog.projects || []).reduce(
                    (sum, proj) => sum + (proj.result_count || 0),
                    0,
                  );
                  return (
                    <div
                      key={prog.id}
                      className="stagger-item px-6 py-5 hover:bg-slate-50/40 transition-colors"
                      style={{ ['--stagger-i' as string]: progIdx }}
                    >
                      <div className="flex items-start justify-between gap-4 flex-wrap">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => toggleProgExpand(prog.id)}
                              className="inline-flex items-center justify-center h-7 w-7 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-blue-600 hover:border-blue-200 transition-colors cursor-pointer"
                              aria-label={expanded ? 'Collapse projects' : 'Expand projects'}
                            >
                              {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                            </button>
                            <h3 className="font-heading font-semibold text-slate-900 text-[15px] capitalize">
                              {prog.name}
                            </h3>
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-semibold mono">
                              ID {prog.id}
                            </span>
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[11px] font-semibold">
                              {projectCount} project{projectCount === 1 ? '' : 's'}
                            </span>
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-semibold">
                              {progResultCount} result{progResultCount === 1 ? '' : 's'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 mt-2 ml-9">
                            <button
                              type="button"
                              onClick={() => toggleProgExpand(prog.id)}
                              className="text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                            >
                              {expanded ? 'Hide projects' : 'View projects'}
                            </button>
                            <span className="text-slate-300">·</span>
                            <button
                              type="button"
                              onClick={() => openProgrammeSummary(prog)}
                              disabled={loadingSummaryProgId === prog.id}
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100 px-2.5 py-1 rounded-lg border border-blue-200 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <FileSpreadsheet size={13} />
                              {loadingSummaryProgId === prog.id ? 'Loading...' : 'Project Summary'}
                            </button>
                          </div>
                        </div>
                      </div>

                      {expanded && (
                        <div className="mt-4 ml-9 space-y-2">
                          {projectCount > 0 ? (
                            prog.projects.map((project, projIdx) => (
                              <button
                                key={project.id}
                                type="button"
                                onClick={() => openProject(prog, project)}
                                className="stagger-item w-full text-left flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 hover:bg-white hover:border-blue-200 hover:shadow-sm transition-all cursor-pointer"
                                style={{ ['--stagger-i' as string]: projIdx }}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span className="tile-icon i-cyan !w-7 !h-7 !rounded-lg shrink-0">
                                    <FolderKanban size={14} />
                                  </span>
                                  <div className="min-w-0">
                                    <p className="text-sm font-semibold text-slate-800 truncate capitalize">
                                      {project.name}
                                    </p>
                                    <p className="text-[11px] text-slate-400 mono">
                                      {project.no_project
                                        ? `Programme level · Pass mark ${project.pass_mark ?? 60}%`
                                        : `ID ${project.id} · Pass mark ${project.pass_mark ?? 60}%`}
                                    </p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-semibold">
                                    {project.result_count} result{project.result_count === 1 ? '' : 's'}
                                  </span>
                                  <ChevronRight size={16} className="text-slate-400" />
                                </div>
                              </button>
                            ))
                          ) : (
                            <div className="px-3.5 py-4 rounded-xl border border-dashed border-slate-200 text-xs text-slate-400 italic">
                              No projects under this programme yet.
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      ) : (
        <>
      {/* Stats summary card */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-6 flex items-center gap-8 flex-wrap">
          <div>
            <div className="text-[11.5px] text-slate-500 font-semibold">Pass mark</div>
            <div className="font-heading font-bold text-xl mt-0.5 text-slate-900">Per project</div>
          </div>
          <div>
            <div className="text-[11.5px] text-slate-500 font-semibold">Published</div>
            <div className="font-heading font-bold text-xl mt-0.5 text-slate-900">{publishedCount}</div>
          </div>
          <div>
            <div className="text-[11.5px] text-slate-500 font-semibold">Passed</div>
            <div className="font-heading font-bold text-xl mt-0.5 text-slate-900">{passedCount}</div>
          </div>
          <div>
            <div className="text-[11.5px] text-slate-500 font-semibold">Failed</div>
            <div className="font-heading font-bold text-xl mt-0.5 text-slate-900">{failedCount}</div>
          </div>
          <div>
            <div className="text-[11.5px] text-slate-500 font-semibold">Pass rate</div>
            <div className="font-heading font-bold text-xl mt-0.5 text-slate-900">
              {publishedCount > 0 ? `${passRate}%` : '—'}
            </div>
          </div>
          <div className="ml-auto flex items-center gap-3">
            <div className="w-[180px] h-2 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-emerald-600 transition-all duration-500"
                style={{ width: `${passRate}%` }}
              />
            </div>
            <span className="text-xs text-slate-500">
              {passedCount} of {publishedCount || 0} published
            </span>
          </div>
        </div>
      </section>

      {/* Results table card */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {/* Card header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-slate-200 flex-wrap gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={backToCatalog}
              className="inline-flex items-center justify-center h-9 w-9 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-blue-600 transition-colors cursor-pointer shrink-0"
              aria-label="Back to programmes and projects"
              title="Back to programmes and projects"
            >
              <ArrowLeft size={16} />
            </button>
            <div className="min-w-0">
              <h2 className="font-heading font-bold text-slate-900 text-lg truncate">
                {selectedProject ? (
                  <span className="capitalize">{selectedProject.name}</span>
                ) : (
                  'All results'
                )}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {selectedProject
                  ? `${selectedProject.programmeName} · ${
                      selectedProject.noProject
                        ? 'Results without a project in this programme'
                        : 'Candidates assigned to this project'
                    }`
                  : 'Outcomes you have published, with the option to override'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleExportCSV}
              className="inline-flex items-center gap-2 h-9 px-4 rounded-xl border border-slate-200 bg-white text-slate-700 font-semibold text-xs hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <Download size={15} />
              Download CSV
            </button>
          </div>
        </div>

        {/* Filters bar */}
        <div className="flex items-center gap-3 px-6 py-4 border-b border-slate-200 bg-slate-50/70 flex-wrap">
          {/* Segmented tabs */}
          <div className="inline-flex bg-slate-100 rounded-xl p-1 gap-0.5">
            {(['all', 'passed', 'failed', 'awaiting'] as FilterStatus[]).map((key) => {
              const label =
                key === 'all'
                  ? 'All'
                  : key === 'passed'
                    ? 'Passed'
                    : key === 'failed'
                      ? 'Failed'
                      : 'Awaiting result';
              return (
                <button
                  key={key}
                  onClick={() => { setFilterStatus(key); setPage(1); }}
                  className={`px-4 py-1.5 rounded-lg text-[13px] font-semibold transition-colors whitespace-nowrap ${
                    filterStatus === key
                      ? 'bg-white text-blue-600 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {label}
                  <span className="ml-1.5 text-[11px] opacity-60">{counts[key]}</span>
                </button>
              );
            })}
          </div>

          {/* Search */}
          <div className="relative flex-1 min-w-[200px] max-w-[280px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
            <input
              type="text"
              placeholder="Search candidate"
              value={searchQuery}
              onChange={(e) => { setSearchQuery(e.target.value); setPage(1); }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') fetchResults();
              }}
              className="h-9 w-full pl-9 pr-3 border border-slate-300 rounded-lg text-[13px] bg-white focus:outline-none focus:border-blue-500 transition-colors"
            />
          </div>
        </div>

        {/* Table content */}
        {isLoading && results.length === 0 ? (
          <div className="py-10">
            <LoadingSpinner label="Loading results..." />
          </div>
        ) : error && results.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3 text-rose-500">
            <AlertCircle size={32} />
            <p className="text-sm font-semibold">{error}</p>
            <button
              onClick={fetchResults}
              className="text-xs bg-slate-100 hover:bg-slate-200 text-slate-600 px-3 py-1.5 rounded-md border border-slate-200 transition-colors mt-2 cursor-pointer"
            >
              Try Again
            </button>
          </div>
        ) : results.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-slate-400 gap-3">
            <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-500 flex items-center justify-center">
              <Award size={28} />
            </div>
            <p className="text-sm font-semibold">No results in this view</p>
            <p className="text-[13px] text-slate-400 max-w-[340px] text-center leading-relaxed">
              Outcomes appear here once a QA reviewer grades every question and publishes the score.
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              {error && (
                <div className="flex items-center justify-between px-6 py-2.5 bg-rose-50 border-b border-rose-200 text-rose-700 text-xs font-medium">
                  <span className="inline-flex items-center gap-2">
                    <AlertCircle size={14} />
                    {error}
                  </span>
                  <button
                    type="button"
                    onClick={fetchResults}
                    className="px-2.5 py-1 rounded-md bg-white border border-rose-200 text-rose-700 hover:bg-rose-100 transition-colors cursor-pointer"
                  >
                    Try Again
                  </button>
                </div>
              )}
              <table className="w-full min-w-[1150px] text-[13.5px]">
                <thead>
                  <tr className="text-left text-[11px] uppercase tracking-wider text-slate-500 font-semibold bg-slate-50/80">
                    <th scope="col" className="px-4 py-3 border-b border-slate-200">Rank</th>
                    <th scope="col" className="px-4 py-3 border-b border-slate-200">Candidate</th>
                    <th scope="col" className="px-4 py-3 border-b border-slate-200">Programme / Project</th>
                    <th scope="col" className="px-4 py-3 border-b border-slate-200">Submitted</th>
                    <th scope="col" className="px-4 py-3 border-b border-slate-200">Score</th>
                    <th scope="col" className="px-4 py-3 border-b border-slate-200">Percentage</th>
                    <th scope="col" className="px-4 py-3 border-b border-slate-200">Pass mark</th>
                    <th scope="col" className="px-4 py-3 border-b border-slate-200">Outcome</th>
                    <th scope="col" className="px-4 py-3 border-b border-slate-200">Recording</th>
                    <th scope="col" className="px-4 py-3 border-b border-slate-200 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className={`transition-opacity duration-150 ${isLoading ? 'opacity-60 pointer-events-none' : ''}`}>
                  {results.map((r, i) => {
                    const outcomeColor =
                      r.outcome === 'Passed'
                        ? 'bg-emerald-50 text-emerald-700'
                        : r.outcome === 'Failed'
                          ? 'bg-rose-50 text-rose-700'
                          : 'bg-slate-100 text-slate-600';
                    const barColor =
                      r.outcome === 'Passed'
                        ? 'from-emerald-400 to-emerald-600'
                        : r.outcome === 'Failed'
                          ? 'from-rose-400 to-rose-600'
                          : 'from-slate-300 to-slate-400';
                    return (
                      <tr key={r.test_id} className="stagger-item hover:bg-blue-50/40 transition-colors" style={{ ['--stagger-i' as string]: i }}>
                        <td className="px-4 py-3.5 border-b border-slate-100 font-mono text-slate-400 text-[12.5px]">
                          {r.outcome !== 'Awaiting result'
                            ? String(rankByTestId.get(r.test_id) ?? i + 1).padStart(2, '0')
                            : '—'}
                        </td>
                        <td className="px-4 py-3.5 border-b border-slate-100">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full flex-none flex items-center justify-center bg-gradient-to-br from-blue-500 to-cyan-500 text-white font-heading font-semibold text-[11px]">
                              {initials(r.candidate_name)}
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-slate-900 text-[13px]">{r.candidate_name}</span>
                                {r.highspring_id && (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-mono font-medium">
                                    {r.highspring_id}
                                  </span>
                                )}
                              </div>
                              <div className="font-mono text-[11.5px] text-slate-400">{r.candidate_email}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 border-b border-slate-100">
                          <div className="text-slate-800">{r.programme || '—'}</div>
                          <div className="text-[11.5px] text-slate-400">{r.project || '—'}</div>
                        </td>
                        <td className="px-4 py-3.5 border-b border-slate-100 text-slate-600 text-[13px]">
                          {formatDate(r.submitted_at)}
                        </td>
                        <td className="px-4 py-3.5 border-b border-slate-100">
                          <span className="font-heading font-bold text-[15px] text-slate-900">{r.score}</span>
                          <span className="text-slate-400"> / {r.max_marks}</span>
                        </td>
                        <td className="px-4 py-3.5 border-b border-slate-100">
                          <div className="flex items-center gap-2.5">
                            <div className="w-24 h-2 rounded-full bg-slate-100 overflow-hidden flex-none">
                              <div
                                className={`h-full rounded-full bg-gradient-to-r ${barColor} transition-all duration-700 ease-out origin-left`}
                                style={{
                                  width: `${r.percentage}%`,
                                  animation: `bar-fill 0.7s cubic-bezier(.16,1,.3,1) ${Math.min(i * 60, 400)}ms both`,
                                }}
                              />
                            </div>
                            <span className="font-mono text-[12.5px] text-slate-600">
                              {r.outcome !== 'Awaiting result' ? `${r.percentage}%` : '—'}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 border-b border-slate-100 font-mono text-[12.5px] text-slate-600">
                          {r.pass_mark ?? 60}%
                        </td>
                        <td className="px-4 py-3.5 border-b border-slate-100">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-semibold ${outcomeColor}`}
                          >
                            {r.outcome === 'Passed' && <Check size={13} />}
                            {r.outcome === 'Failed' && <XIcon size={13} />}
                            {r.outcome}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 border-b border-slate-100">
                          <button
                            onClick={() => openVideo(r)}
                            disabled={!r.video_available}
                            title={r.video_available ? 'Request and play test recording' : 'No recording available'}
                            aria-label={`Play recording for ${r.candidate_name}`}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11.5px] font-semibold border transition-all cursor-pointer ${
                              r.video_available
                                ? 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 hover:border-blue-300'
                                : 'border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed'
                            }`}
                          >
                            <Video size={13} />
                            {r.video_available ? 'Watch' : 'No video'}
                          </button>
                        </td>
                        <td className="px-4 py-3.5 border-b border-slate-100 text-right">
                          <button
                            onClick={() => handleCopyEmail(r.candidate_email)}
                            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-transparent text-slate-400 hover:bg-white hover:border-slate-200 hover:text-blue-600 hover:shadow-sm transition-all cursor-pointer"
                            title="Copy email"
                          >
                            <Copy size={14} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination
              currentPage={page}
              pageSize={pageSize}
              totalItems={total}
              totalPages={totalPages}
              onPageChange={setPage}
              onPageSizeChange={(newSize) => {
                setPage(1);
                setPageSize(newSize);
              }}
              isLoading={isLoading}
              itemLabel="results"
            />
            <div className="px-6 py-3.5 border-t border-slate-200">
              <span className="text-[12.5px] text-slate-400">
                Pass mark varies by project and is shown per candidate. Ranking applies to published results only.
              </span>
            </div>
          </>
        )}
      </section>

      {/* Recording player modal */}
      {videoModal && (
        <RecordingPlayer
          testId={videoModal.testId}
          candidateName={videoModal.candidateName}
          status={videoModal.status}
          src={videoModal.src}
          reason={videoModal.reason}
          errorMessage={videoModal.errorMessage}
          fetchProgress={videoModal.fetchProgress}
          onClose={closeVideoModal}
          onRetry={retryVideo}
          onPlaybackError={handlePlaybackError}
        />
      )}
        </>
      )}

      {/* Programme Project Dates & Candidate Matrix Modal */}
      {summaryModalData && (
        <ProgrammeSummaryModal
          data={summaryModalData}
          onClose={() => setSummaryModalData(null)}
        />
      )}
    </div>
  );
};
