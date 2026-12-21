import { Fragment, useState, useEffect, useCallback, useMemo } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Copy,
  RefreshCw,
  Search,
  ShieldAlert,
  X,
  Zap,
} from 'lucide-react';
import { LoadingSpinner, Pagination, DEFAULT_PAGE_SIZE } from '../../ui';
import type { ApiResponse } from '../../../types';
import { toast } from 'react-hot-toast';

interface ViolationItem {
  id: number;
  test_attempt_id: number;
  violation_type: string;
  violation_count: number;
  occurred_at: string | null;
}

interface FlaggedResultItem {
  test_id: number;
  candidate_name: string;
  candidate_email: string;
  programme: string | null;
  project: string | null;
  submitted_at: string | null;
  score: number;
  max_marks: number;
  percentage: number;
  pass_mark: number;
  outcome: 'Passed' | 'Failed' | 'Awaiting result';
  is_flagged: boolean;
  auto_submitted: boolean;
  video_path?: string | null;
  video_available?: boolean;
  violations?: ViolationItem[];
}

interface ResultsResponse {
  items: FlaggedResultItem[];
  total: number;
}

interface CatalogProject {
  id: number | null;
  name: string;
  pass_mark?: number;
  result_count?: number;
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

interface FlaggedCandidatesTabProps {
  token: string;
  onLogout: () => void;
}

const VIOLATION_LABELS: Record<string, string> = {
  fullscreen_exit: 'Exited fullscreen',
  tab_switch: 'Tab switch',
  window_blur: 'Lost focus',
  copy: 'Copy attempt',
  paste: 'Paste attempt',
  right_click: 'Right-click',
  page_refresh: 'Page refresh',
};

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

const formatViolationTime = (iso: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
};

const labelForViolation = (type: string) =>
  VIOLATION_LABELS[type] || type.replace(/_/g, ' ');

const formatLabel = (value: string | null | undefined): string => {
  if (!value) return '—';
  return value
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
};

type SubmitFilter = 'all' | 'auto' | 'manual';

export const FlaggedCandidatesTab: React.FC<FlaggedCandidatesTabProps> = ({
  token,
  onLogout,
}) => {
  const [items, setItems] = useState<FlaggedResultItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [submitFilter, setSubmitFilter] = useState<SubmitFilter>('all');
  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>({});

  // Programme & Project filter state
  const [catalog, setCatalog] = useState<CatalogProgramme[]>([]);
  const [selectedProgrammeId, setSelectedProgrammeId] = useState<number | ''>('');
  const [selectedProjectId, setSelectedProjectId] = useState<number | ''>('');

  const availableProjects = useMemo(() => {
    if (selectedProgrammeId) {
      const prog = catalog.find((p) => p.id === Number(selectedProgrammeId));
      return prog?.projects?.filter((proj) => !proj.no_project && proj.id != null) || [];
    }
    const allProjects: { id: number; name: string; programmeName: string }[] = [];
    catalog.forEach((prog) => {
      prog.projects?.forEach((proj) => {
        if (!proj.no_project && proj.id != null) {
          allProjects.push({ id: proj.id, name: proj.name, programmeName: prog.name });
        }
      });
    });
    return allProjects;
  }, [catalog, selectedProgrammeId]);

  const fetchFlagged = useCallback(
    async (
      query?: string,
      progId?: number | '',
      projId?: number | '',
      targetPage?: number,
      targetPageSize?: number,
    ) => {
      setIsLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        params.append('is_flagged', 'true');
        const term = (query ?? searchQuery).trim();
        if (term) params.append('search', term);

        const activeProg = progId !== undefined ? progId : selectedProgrammeId;
        const activeProj = projId !== undefined ? projId : selectedProjectId;

        if (activeProg) params.append('programme_id', String(activeProg));
        if (activeProj) params.append('project_id', String(activeProj));

        const activePage = targetPage ?? page;
        const activeLimit = targetPageSize ?? pageSize;
        params.append('skip', String((activePage - 1) * activeLimit));
        params.append('limit', String(activeLimit));

        const res = await fetch(`/api/hat/results?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}`, accept: 'application/json' },
        });
        if (res.status === 401) {
          onLogout();
          return;
        }
        const data: ApiResponse<ResultsResponse & { total_pages?: number }> = await res.json();
        if (data.success && data.data) {
          setItems(data.data.items || []);
          setTotal(data.data.total || 0);
          setTotalPages(
            typeof data.data.total_pages === 'number'
              ? data.data.total_pages
              : Math.max(1, Math.ceil((data.data.total || 0) / activeLimit))
          );
        } else {
          setError(data.message || data.error || 'Failed to fetch flagged candidates.');
        }
      } catch {
        setError('Error connecting to server.');
      } finally {
        setIsLoading(false);
      }
    },
    [token, onLogout, searchQuery, selectedProgrammeId, selectedProjectId, page, pageSize],
  );

  useEffect(() => {
    const fetchCatalog = async () => {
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
        }
      } catch (err) {
        console.error('Failed to load results catalog:', err);
      }
    };
    void fetchCatalog();
    void fetchFlagged('', '', '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, onLogout]);

  const handleProgrammeChange = (progId: number | '') => {
    setSelectedProgrammeId(progId);
    setSelectedProjectId('');
    setPage(1);
    void fetchFlagged(searchQuery, progId, '', 1, pageSize);
  };

  const handleProjectChange = (projId: number | '') => {
    setSelectedProjectId(projId);
    setPage(1);
    void fetchFlagged(searchQuery, selectedProgrammeId, projId, 1, pageSize);
  };

  const handleResetFilters = () => {
    setSelectedProgrammeId('');
    setSelectedProjectId('');
    setSearchQuery('');
    setSubmitFilter('all');
    setPage(1);
    void fetchFlagged('', '', '', 1, pageSize);
  };

  const filtered = useMemo(() => {
    if (submitFilter === 'auto') return items.filter((r) => r.auto_submitted);
    if (submitFilter === 'manual') return items.filter((r) => !r.auto_submitted);
    return items;
  }, [items, submitFilter]);

  const autoCount = items.filter((r) => r.auto_submitted).length;
  const manualCount = items.length - autoCount;

  const toggleExpand = (testId: number) => {
    setExpandedIds((prev) => ({ ...prev, [testId]: !prev[testId] }));
  };

  const handleCopyEmail = (email: string) => {
    navigator.clipboard?.writeText(email).then(
      () => toast.success('Email copied'),
      () => toast.error('Failed to copy'),
    );
  };

  const uniqueViolationTypes = (violations: ViolationItem[] | undefined) => {
    const seen = new Set<string>();
    const ordered: string[] = [];
    for (const v of violations || []) {
      if (!seen.has(v.violation_type)) {
        seen.add(v.violation_type);
        ordered.push(v.violation_type);
      }
    }
    return ordered;
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="tile stagger-item" style={{ ['--stagger-i' as string]: 0 }}>
          <div className="tile-top">
            <span className="tile-icon i-red">
              <ShieldAlert size={17} />
            </span>
          </div>
          <div className="tile-fig">{total}</div>
          <div className="tile-label">Flagged candidates</div>
          <div className="tile-delta">
            {selectedProjectId || selectedProgrammeId ? 'In selected project' : 'In your scope'}
          </div>
        </div>
        <div className="tile stagger-item" style={{ ['--stagger-i' as string]: 1 }}>
          <div className="tile-top">
            <span className="tile-icon i-amber">
              <Zap size={17} />
            </span>
          </div>
          <div className="tile-fig">{autoCount}</div>
          <div className="tile-label">Auto-submitted</div>
          <div className="tile-delta">Ended by proctoring</div>
        </div>
        <div className="tile stagger-item" style={{ ['--stagger-i' as string]: 2 }}>
          <div className="tile-top">
            <span className="tile-icon i-cyan">
              <AlertTriangle size={17} />
            </span>
          </div>
          <div className="tile-fig">{manualCount}</div>
          <div className="tile-label">Warnings only</div>
          <div className="tile-delta">1–2 violations, no auto-submit</div>
        </div>
      </div>

      <section className="card-surface overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E5E9F0] flex-wrap gap-4">
          <div>
            <h2 className="font-heading font-semibold text-[#0B1F3A] text-base">Flagged candidates</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Candidates auto-submitted by proctoring or with 1–2 violations recorded — time-up
              submissions are excluded
            </p>
          </div>
          <button
            type="button"
            onClick={() => void fetchFlagged(searchQuery, selectedProgrammeId, selectedProjectId)}
            className="btn-secondary !py-1.5 !px-3.5 !text-xs"
          >
            <RefreshCw size={14} />
            Refresh
          </button>
        </div>

        <div className="flex items-center gap-3 px-6 py-3.5 border-b border-[#E5E9F0] bg-[#F8FAFC] flex-wrap">
          <div className="inline-flex bg-[#EEF2F7] rounded-lg p-1 gap-0.5">
            {(
              [
                { key: 'all', label: 'All', count: items.length },
                { key: 'auto', label: 'Auto-submitted', count: autoCount },
                { key: 'manual', label: 'Warnings only', count: manualCount },
              ] as { key: SubmitFilter; label: string; count: number }[]
            ).map(({ key, label, count }) => (
              <button
                key={key}
                type="button"
                onClick={() => setSubmitFilter(key)}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  submitFilter === key
                    ? 'bg-white text-rose-600 shadow-xs'
                    : 'text-slate-600 hover:text-[#0B1F3A]'
                }`}
              >
                {label}
                <span className="ml-1.5 text-[11px] opacity-60 tabular-nums">{count}</span>
              </button>
            ))}
          </div>

          {/* Programme Filter */}
          <div className="min-w-[150px]">
            <select
              value={selectedProgrammeId}
              onChange={(e) => {
                const val = e.target.value ? Number(e.target.value) : '';
                handleProgrammeChange(val);
              }}
              className="h-9 w-full px-3 border border-slate-300 rounded-lg text-[13px] bg-white text-slate-700 capitalize focus:outline-none focus:border-blue-500 transition-colors cursor-pointer"
            >
              <option value="">All Programmes</option>
              {catalog.map((prog) => (
                <option key={prog.id} value={prog.id}>
                  {formatLabel(prog.name)}
                </option>
              ))}
            </select>
          </div>

          {/* Project Filter */}
          <div className="min-w-[160px]">
            <select
              value={selectedProjectId}
              onChange={(e) => {
                const val = e.target.value ? Number(e.target.value) : '';
                handleProjectChange(val);
              }}
              className="h-9 w-full px-3 border border-slate-300 rounded-lg text-[13px] bg-white text-slate-700 capitalize focus:outline-none focus:border-blue-500 transition-colors cursor-pointer"
            >
              <option value="">All Projects</option>
              {availableProjects.map((proj) => (
                <option key={proj.id} value={proj.id!}>
                  {formatLabel(proj.name)}{'programmeName' in proj ? ` (${formatLabel((proj as { programmeName: string }).programmeName)})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="relative flex-1 min-w-[200px] max-w-[280px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
            <input
              type="text"
              placeholder="Search candidate"
              value={searchQuery}
              onChange={(e) => { setSearchQuery(e.target.value); setPage(1); }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  setPage(1);
                  void fetchFlagged(searchQuery, selectedProgrammeId, selectedProjectId, 1, pageSize);
                }
              }}
              className="h-9 w-full pl-9 pr-3 border border-slate-300 rounded-lg text-[13px] bg-white focus:outline-none focus:border-blue-500 transition-colors"
            />
          </div>

          {(selectedProgrammeId || selectedProjectId || searchQuery || submitFilter !== 'all') && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1 h-9 px-3 text-xs font-semibold text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 rounded-lg transition-colors cursor-pointer"
              title="Reset all filters"
            >
              <X size={14} />
              Reset
            </button>
          )}
        </div>

        {isLoading && filtered.length === 0 ? (
          <div className="py-10">
            <LoadingSpinner label="Loading flagged candidates..." />
          </div>
        ) : error && filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3 text-rose-500">
            <AlertCircle size={32} />
            <p className="text-sm font-semibold">{error}</p>
            <button
              type="button"
              onClick={() => void fetchFlagged(searchQuery, selectedProgrammeId, selectedProjectId)}
              className="text-xs bg-slate-100 hover:bg-slate-200 text-slate-600 px-3 py-1.5 rounded-md border border-slate-200 transition-colors mt-2 cursor-pointer"
            >
              Try Again
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-slate-400 gap-3">
            <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-500 flex items-center justify-center">
              <ShieldAlert size={28} />
            </div>
            <p className="text-sm font-semibold text-slate-600">
              {selectedProjectId || selectedProgrammeId || searchQuery || submitFilter !== 'all'
                ? 'No flagged candidates match these filters'
                : 'No flagged candidates'}
            </p>
            <p className="text-[13px] text-slate-400 max-w-[360px] text-center leading-relaxed">
              {selectedProjectId || selectedProgrammeId || searchQuery || submitFilter !== 'all' ? (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="inline-flex items-center gap-1 text-blue-600 hover:underline font-semibold cursor-pointer"
                >
                  <X size={13} /> Clear all filters
                </button>
              ) : (
                'Candidates appear here when proctoring violations are recorded — either auto-submitted at the limit or finished with 1–2 warnings.'
              )}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            {error && (
              <div className="flex items-center justify-between px-6 py-2.5 bg-rose-50 border-b border-rose-200 text-rose-700 text-xs font-medium">
                <span className="inline-flex items-center gap-2">
                  <AlertCircle size={14} />
                  {error}
                </span>
                <button
                  type="button"
                  onClick={() => void fetchFlagged(searchQuery, selectedProgrammeId, selectedProjectId)}
                  className="px-2.5 py-1 rounded-md bg-white border border-rose-200 text-rose-700 hover:bg-rose-100 transition-colors cursor-pointer"
                >
                  Try Again
                </button>
              </div>
            )}
            <table className="w-full min-w-[1080px] text-[13.5px]">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wider text-slate-500 font-semibold bg-slate-50/80">
                  <th scope="col" className="px-4 py-3 border-b border-slate-200 w-10" />
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Candidate</th>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Programme / Project</th>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Submitted</th>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Flags</th>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Auto-submit</th>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Outcome</th>
                </tr>
              </thead>
              <tbody className={`transition-opacity duration-150 ${isLoading ? 'opacity-60 pointer-events-none' : ''}`}>
                {filtered.map((r, i) => {
                  const expanded = !!expandedIds[r.test_id];
                  const types = uniqueViolationTypes(r.violations);
                  // violation_count is the running global warning count, so
                  // the highest value is the total number of violations.
                  const warningCount = (r.violations || []).reduce(
                    (max, v) => Math.max(max, v.violation_count),
                    0,
                  );
                  const outcomeColor =
                    r.outcome === 'Passed'
                      ? 'bg-emerald-50 text-emerald-700'
                      : r.outcome === 'Failed'
                        ? 'bg-rose-50 text-rose-700'
                        : 'bg-slate-100 text-slate-600';
                  return (
                    <Fragment key={r.test_id}>
                      <tr
                        className="stagger-item hover:bg-rose-50/30 transition-colors"
                        style={{ ['--stagger-i' as string]: i }}
                      >
                        <td className="px-4 py-3.5 border-b border-slate-100">
                          <button
                            type="button"
                            onClick={() => toggleExpand(r.test_id)}
                            className="inline-flex items-center justify-center h-7 w-7 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-rose-600 hover:border-rose-200 transition-colors cursor-pointer"
                            aria-label={expanded ? 'Hide violation details' : 'Show violation details'}
                          >
                            {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                          </button>
                        </td>
                        <td className="px-4 py-3.5 border-b border-slate-100">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full flex-none flex items-center justify-center bg-gradient-to-br from-rose-500 to-orange-500 text-white font-heading font-semibold text-[11px]">
                              {initials(r.candidate_name)}
                            </div>
                            <div>
                              <div className="font-semibold text-slate-900 text-[13px] flex items-center gap-2">
                                {r.candidate_name}
                                <span className="chip chip-red" title="Flagged attempt">
                                  <ShieldAlert size={11} /> Flagged
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleCopyEmail(r.candidate_email)}
                                className="font-mono text-[11.5px] text-slate-400 hover:text-blue-600 inline-flex items-center gap-1 cursor-pointer"
                                title="Copy email"
                              >
                                {r.candidate_email}
                                <Copy size={11} />
                              </button>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 border-b border-slate-100">
                          <div className="text-[13px] text-slate-800 capitalize">
                            {r.programme || '—'}
                          </div>
                          <div className="text-[11.5px] text-slate-400 capitalize">
                            {r.project || 'No project'}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 border-b border-slate-100 text-slate-600 whitespace-nowrap">
                          {formatDate(r.submitted_at)}
                        </td>
                        <td className="px-4 py-3.5 border-b border-slate-100">
                          <div className="flex flex-wrap gap-1.5 max-w-[260px]">
                            {types.length === 0 ? (
                              <span className="text-[12px] text-slate-400 italic">No details</span>
                            ) : (
                              types.map((type) => (
                                <span
                                  key={type}
                                  className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 text-[11px] font-semibold border border-amber-100"
                                >
                                  {labelForViolation(type)}
                                </span>
                              ))
                            )}
                            {warningCount > 0 && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-semibold">
                                {warningCount} warning{warningCount === 1 ? '' : 's'}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 border-b border-slate-100">
                          {r.auto_submitted ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 text-[11.5px] font-semibold border border-rose-100">
                              <Zap size={12} /> Yes
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-[11.5px] font-semibold">
                              No
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 border-b border-slate-100">
                          <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11.5px] font-semibold ${outcomeColor}`}
                          >
                            {r.outcome}
                          </span>
                          <div className="text-[11px] text-slate-400 mt-1 font-mono">
                            {r.score}/{r.max_marks} · {r.percentage}%
                          </div>
                        </td>
                      </tr>
                      {expanded && (
                        <tr className="bg-slate-50/80">
                          <td colSpan={7} className="px-6 py-4 border-b border-slate-100">
                            <div className="rounded-xl border border-slate-200 bg-white p-4">
                              <div className="flex items-center gap-2 mb-3">
                                <AlertTriangle size={14} className="text-amber-600" />
                                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                                  Violation timeline
                                </h3>
                              </div>
                              {(r.violations || []).length === 0 ? (
                                <p className="text-sm text-slate-400 italic">
                                  No individual violation events were recorded for this attempt.
                                </p>
                              ) : (
                                <ul className="space-y-2">
                                  {(r.violations || []).map((v) => (
                                    <li
                                      key={v.id}
                                      className="flex items-center justify-between gap-3 flex-wrap text-[13px] px-3 py-2 rounded-lg bg-amber-50/60 border border-amber-100"
                                    >
                                      <span className="font-semibold text-slate-800">
                                        {labelForViolation(v.violation_type)}
                                      </span>
                                      <div className="flex items-center gap-3 text-slate-500 text-[12px]">
                                        <span className="font-mono">
                                          Count at event: {v.violation_count}
                                        </span>
                                        <span className="font-mono">
                                          {formatViolationTime(v.occurred_at)}
                                        </span>
                                      </div>
                                    </li>
                                  ))}
                                </ul>
                              )}
                              {r.auto_submitted ? (
                                <p className="mt-3 text-[12px] text-rose-700 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2">
                                  This attempt was auto-submitted after proctoring limits were exceeded
                                  (or the session was terminated by a page refresh).
                                </p>
                              ) : (
                                <p className="mt-3 text-[12px] text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
                                  This attempt finished normally but recorded {warningCount} proctoring
                                  warning{warningCount === 1 ? '' : 's'}. Review the violation timeline
                                  below.
                                </p>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination
          currentPage={page}
          pageSize={pageSize}
          totalItems={total}
          totalPages={totalPages}
          onPageChange={(newPage) => {
            setPage(newPage);
            void fetchFlagged(searchQuery, selectedProgrammeId, selectedProjectId, newPage, pageSize);
          }}
          onPageSizeChange={(newSize) => {
            setPage(1);
            setPageSize(newSize);
            void fetchFlagged(searchQuery, selectedProgrammeId, selectedProjectId, 1, newSize);
          }}
          isLoading={isLoading}
          itemLabel="flagged attempts"
        />
      </section>
    </div>
  );
};
