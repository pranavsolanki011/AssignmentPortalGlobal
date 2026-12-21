import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ClipboardCheck,
  Loader2,
  Search,
  Save,
  Image as ImageIcon,
  AlertCircle,
  ShieldAlert,
  CheckCircle2,
  Clock,
  UserCheck,
  X,
} from 'lucide-react';
import type { DecodedToken } from '../../types';
import { LoadingSpinner, Pagination, DEFAULT_PAGE_SIZE } from '../ui';

interface AnswerVerificationProps {
  user: DecodedToken;
  token: string;
  onLogout?: () => void;
}

interface PendingCandidate {
  cid: number;
  name: string | null;
  candidate_email: string;
  programme: string | null;
  project: string | null;
  test_id: number;
  submitted_at: string | null;
  total_subjective: number;
  graded_subjective: number;
  total_marks: number | null;
  status: 'pending' | 'graded';
  is_flagged: boolean;
}

interface VerificationQuestion {
  question_id: number;
  question: string;
  question_url: string | null;
  question_category: string | null;
  difficulty_level: string | null;
  max_marks: number;
  answer_text: string | null;
  marks_awarded: number | null;
}

interface VerificationAnswers {
  cid: number;
  name: string | null;
  candidate_email: string;
  programme: string | null;
  project: string | null;
  test_id: number;
  submitted_at: string | null;
  total_questions: number;
  answered_questions: number;
  total_marks: number | null;
  is_flagged?: boolean;
  questions: VerificationQuestion[];
}

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const formatLabel = (value: string | null) => {
  if (!value) return '-';
  return value
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
};

export const AnswerVerification: React.FC<AnswerVerificationProps> = ({
  token,
  onLogout,
}) => {
  // Pending candidates list state
  const [pendingCandidates, setPendingCandidates] = useState<PendingCandidate[]>([]);
  const [isFetchingPending, setIsFetchingPending] = useState(false);
  const [listFilter, setListFilter] = useState<'all' | 'pending' | 'graded'>('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [totalCandidates, setTotalCandidates] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [counts, setCounts] = useState({ pending: 0, graded: 0, all: 0 });

  // Email search state
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<VerificationAnswers | null>(null);
  const [marksInputs, setMarksInputs] = useState<Record<number, string>>({});
  const [savedQuestionIds, setSavedQuestionIds] = useState<Record<number, boolean>>({});
  const [savingQuestionId, setSavingQuestionId] = useState<number | null>(null);
  const [isSavingAll, setIsSavingAll] = useState(false);

  // Diagram modal state
  const [selectedDiagramUrl, setSelectedDiagramUrl] = useState<string | null>(null);

  // Fetch pending candidates queue with server-side pagination
  const fetchPendingCandidates = async () => {
    setIsFetchingPending(true);
    try {
      const params = new URLSearchParams({
        skip: String((page - 1) * pageSize),
        limit: String(pageSize),
      });
      if (listFilter !== 'all') {
        params.set('status', listFilter);
      }
      if (searchQuery.trim()) {
        params.set('search', searchQuery.trim());
      }
      const response = await fetch(`/api/verification/pending-candidates?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}`, accept: 'application/json' },
      });
      if (response.status === 401) {
        onLogout?.();
        return;
      }
      const data = await response.json();
      if (data.success && data.data) {
        if (Array.isArray(data.data)) {
          setPendingCandidates(data.data);
          setTotalCandidates(data.data.length);
          setTotalPages(Math.max(1, Math.ceil(data.data.length / pageSize)));
        } else {
          setPendingCandidates(data.data.items || []);
          setTotalCandidates(data.data.total ?? 0);
          setTotalPages(data.data.total_pages ?? 1);
          if (data.data.counts) {
            setCounts(data.data.counts);
          }
        }
      }
    } catch (err) {
      console.error('Failed to fetch pending candidates queue', err);
    } finally {
      setIsFetchingPending(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchPendingCandidates();
    }, searchQuery ? 250 : 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, pageSize, listFilter, searchQuery]);

  const loadCandidateAnswers = async (targetEmail: string) => {
    setIsLoading(true);
    setError(null);
    setAnswers(null);
    setMarksInputs({});
    setSavedQuestionIds({});
    try {
      const params = new URLSearchParams({ email: targetEmail });
      const response = await fetch(`/api/verification/candidate-answers?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}`, accept: 'application/json' },
      });
      if (response.status === 401) {
        onLogout?.();
        return;
      }
      const data = await response.json();
      if (data.success && data.data) {
        setAnswers(data.data);
        setEmail(targetEmail);
        const initialInputs: Record<number, string> = {};
        const initialSaved: Record<number, boolean> = {};
        (data.data.questions || []).forEach((q: VerificationQuestion) => {
          initialInputs[q.question_id] = q.marks_awarded != null ? String(q.marks_awarded) : '0';
          initialSaved[q.question_id] = q.marks_awarded != null;
        });
        setMarksInputs(initialInputs);
        setSavedQuestionIds(initialSaved);
      } else {
        setError(data.message || data.error || 'Failed to fetch candidate answers.');
      }
    } catch (err) {
      setError('Error connecting to server.');
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  const searchCandidate = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const query = email.trim();
    if (!query) {
      setError('Please enter candidate email.');
      return;
    }
    if (!emailPattern.test(query)) {
      setError('Please enter a valid email address.');
      return;
    }
    await loadCandidateAnswers(query);
  };

  const resetSearch = () => {
    setEmail('');
    setAnswers(null);
    setMarksInputs({});
    setSavedQuestionIds({});
    setError(null);
    fetchPendingCandidates();
  };

  const setQuickMark = (questionId: number, val: number) => {
    setMarksInputs((prev) => ({ ...prev, [questionId]: String(val) }));
  };

  const saveMarks = async (questionId: number) => {
    if (!answers) return;
    const raw = marksInputs[questionId];
    const value = Number(raw);
    const question = answers.questions.find((q) => q.question_id === questionId);
    if (!question) return;
    if (raw === '' || !Number.isFinite(value) || value < 0) {
      setError(`Marks must be a number between 0 and ${question.max_marks}.`);
      return;
    }
    if (value > question.max_marks) {
      setError(`Marks cannot exceed ${question.max_marks}.`);
      return;
    }

    setSavingQuestionId(questionId);
    setError(null);
    try {
      const response = await fetch('/api/verification/answers/marks', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          accept: 'application/json',
        },
        body: JSON.stringify({
          test_id: answers.test_id,
          question_id: questionId,
          marks_awarded: value,
        }),
      });
      if (response.status === 401) {
        onLogout?.();
        return;
      }
      const data = await response.json();
      if (data.success && data.data) {
        setSavedQuestionIds((prev) => ({ ...prev, [questionId]: true }));
        setAnswers((prev) =>
          prev
            ? {
                ...prev,
                total_marks: data.data.total_marks,
                questions: prev.questions.map((q) =>
                  q.question_id === questionId ? { ...q, marks_awarded: data.data.marks_awarded } : q
                ),
              }
            : prev
        );
      } else {
        setError(data.message || data.error || 'Failed to update marks.');
      }
    } catch (err) {
      setError('Error connecting to server.');
      console.error(err);
    } finally {
      setSavingQuestionId(null);
    }
  };

  const saveAllMarksAndPublish = async () => {
    if (!answers) return;

    // Validate all inputs before sending batch request
    const batchPayload: Array<{ question_id: number; marks_awarded: number }> = [];
    for (const q of answers.questions) {
      const raw = marksInputs[q.question_id];
      const value = Number(raw);
      if (raw === '' || !Number.isFinite(value) || value < 0) {
        setError(`Marks for question #${q.question_id} must be a number between 0 and ${q.max_marks}.`);
        return;
      }
      if (value > q.max_marks) {
        setError(`Marks for question #${q.question_id} cannot exceed maximum of ${q.max_marks}.`);
        return;
      }
      batchPayload.push({ question_id: q.question_id, marks_awarded: value });
    }

    setIsSavingAll(true);
    setError(null);
    try {
      const response = await fetch('/api/verification/answers/marks/batch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          accept: 'application/json',
        },
        body: JSON.stringify({
          test_id: answers.test_id,
          marks: batchPayload,
        }),
      });
      if (response.status === 401) {
        onLogout?.();
        return;
      }
      const data = await response.json();
      if (data.success && data.data) {
        // Refresh candidate list and return to queue
        resetSearch();
      } else {
        setError(data.message || data.error || 'Failed to batch update marks.');
      }
    } catch (err) {
      setError('Error connecting to server.');
      console.error(err);
    } finally {
      setIsSavingAll(false);
    }
  };

  const filteredCandidates = pendingCandidates;

  const pendingCount = counts.pending;
  const gradedCount = counts.graded;
  const totalCount = counts.all;

  /* ── Review Candidate View ─────────────────────────────────────────── */
  if (answers) {
    const totalMax = answers.questions.reduce((acc, q) => acc + q.max_marks, 0);
    const currentTotalMarks = answers.questions.reduce((acc, q) => {
      const val = Number(marksInputs[q.question_id]);
      return acc + (Number.isFinite(val) ? val : 0);
    }, 0);
    const gradedQuestionsCount = answers.questions.filter((q) => savedQuestionIds[q.question_id]).length;
    const isAllQuestionsGraded = gradedQuestionsCount === answers.questions.length && answers.questions.length > 0;
    const scorePercentage = totalMax > 0 ? Math.round((currentTotalMarks / totalMax) * 100) : 0;

    return (
      <div className="flex flex-col gap-5 max-w-[1560px] w-full">
        {/* Sticky Review Bar */}
        <div className="review-bar">
          <button
            onClick={resetSearch}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 font-semibold text-xs hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <ArrowLeft size={15} />
            Back to queue
          </button>

          <div className="flex items-center gap-3 min-w-[200px] flex-1">
            <div className="w-9 h-9 rounded-full bg-blue-100 text-blue-600 font-bold flex items-center justify-center text-sm font-heading flex-none">
              {(answers.name || answers.candidate_email).charAt(0).toUpperCase()}
            </div>
            <div>
              <div className="font-bold text-slate-900 text-sm font-heading flex items-center gap-2">
                <span>{answers.name || answers.candidate_email}</span>
                {answers.is_flagged && (
                  <span className="chip chip-red" title="Flagged attempt">
                    <ShieldAlert size={12} /> Flagged
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-500 font-medium">
                {answers.candidate_email} {answers.programme ? `· ${answers.programme}` : ''}{' '}
                {answers.project ? `/ ${answers.project}` : ''}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500 font-semibold">Total score:</span>
              <span className="fig font-bold text-lg text-slate-900 mono">
                {currentTotalMarks} / {totalMax}
              </span>
            </div>

            <div className="score-rail" title={`${scorePercentage}% score`}>
              <div
                className="score-fill"
                style={{
                  width: `${scorePercentage}%`,
                  transformOrigin: 'left',
                  animation: 'bar-fill 0.7s cubic-bezier(.16,1,.3,1) both',
                }}
              />
            </div>

            <span className={`chip ${isAllQuestionsGraded ? 'chip-green' : 'chip-amber'}`}>
              <span className="dot" />
              {gradedQuestionsCount} of {answers.questions.length} graded
            </span>

            <button
              onClick={saveAllMarksAndPublish}
              disabled={isSavingAll}
              className="btn-primary !h-9 !px-4 !text-xs"
            >
              {isSavingAll ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
              Publish score
            </button>
          </div>
        </div>

        {error && (
          <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-xl px-4 py-3 text-xs font-semibold flex items-center gap-2">
            <AlertCircle size={16} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {answers.questions.length === 0 && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 text-center text-slate-500 text-sm">
            No subjective questions found for this candidate's assessment.
          </div>
        )}

        {/* Question Cards List */}
        <div className="flex flex-col gap-5">
          {answers.questions.map((question, index) => {
            const hasImage = Boolean(question.question_url);
            const isSaved = savedQuestionIds[question.question_id];

            return (
              <div
                key={question.question_id}
                className={`q-card stagger-item ${isSaved ? 'graded' : 'ungraded'}`}
                style={{ ['--stagger-i' as string]: index }}
              >
                {/* Question Head */}
                <div className="q-head">
                  <div className="q-num">{index + 1}</div>
                  <div className="flex-1 min-w-0">
                    <h3 className="q-text text-slate-900">{question.question}</h3>
                    <div className="q-tags">
                      {question.question_category && (
                        <span className="chip chip-grey">
                          {formatLabel(question.question_category)}
                        </span>
                      )}
                      {question.difficulty_level && (
                        <span
                          className={`chip ${
                            question.difficulty_level === 'easy'
                              ? 'chip-green'
                              : question.difficulty_level === 'medium'
                              ? 'chip-amber'
                              : 'chip-red'
                          }`}
                        >
                          {question.difficulty_level.toUpperCase()}
                        </span>
                      )}
                      <span className="chip chip-blue font-mono">
                        {question.max_marks} max mark{question.max_marks !== 1 ? 's' : ''}
                      </span>
                    </div>
                  </div>

                  {hasImage && (
                    <div className="shrink-0 flex-none self-start">
                      <button
                        type="button"
                        onClick={() => setSelectedDiagramUrl(question.question_url)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100 transition-all cursor-pointer"
                      >
                        <ImageIcon size={15} />
                        View diagram
                      </button>
                    </div>
                  )}
                </div>

                {/* Candidate Response */}
                <div className="answer-label">Candidate Response</div>
                <div className="answer">
                  {question.answer_text ? (
                    question.answer_text
                  ) : (
                    <span className="text-slate-400 italic">No response submitted</span>
                  )}
                </div>

                {/* Question Foot Controls */}
                <div className="q-foot">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-700">Marks:</span>
                    <input
                      type="number"
                      min={0}
                      max={question.max_marks}
                      step={0.5}
                      value={marksInputs[question.question_id] ?? '0'}
                      onChange={(e) => {
                        const val = e.target.value;
                        setMarksInputs((prev) => ({ ...prev, [question.question_id]: val }));
                        setSavedQuestionIds((prev) => ({ ...prev, [question.question_id]: false }));
                      }}
                      className="marks-input bg-white text-slate-900"
                    />
                    <span className="text-xs text-slate-500 font-medium">/ {question.max_marks}</span>
                  </div>

                  {/* Quick Mark Buttons */}
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setQuickMark(question.question_id, 0)}
                      className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
                      title="Set 0 marks"
                    >
                      0
                    </button>
                    {question.max_marks > 1 && (
                      <button
                        onClick={() => setQuickMark(question.question_id, Math.round((question.max_marks / 2) * 10) / 10)}
                        className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
                        title="Set half marks"
                      >
                        {Math.round((question.max_marks / 2) * 10) / 10}
                      </button>
                    )}
                    <button
                      onClick={() => setQuickMark(question.question_id, question.max_marks)}
                      className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
                      title="Set max marks"
                    >
                      {question.max_marks}
                    </button>
                  </div>

                  <div className="flex items-center gap-3 ml-auto">
                    <span className={`chip ${isSaved ? 'chip-green' : 'chip-amber'}`}>
                      <span className="dot" />
                      {isSaved ? 'Saved' : 'Not saved'}
                    </span>

                    <button
                      onClick={() => saveMarks(question.question_id)}
                      disabled={savingQuestionId === question.question_id}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-blue-50 hover:border-blue-200 hover:text-blue-600 text-slate-700 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {savingQuestionId === question.question_id ? (
                        <Loader2 size={14} className="animate-spin text-blue-600" />
                      ) : (
                        <Save size={14} />
                      )}
                      Save marks
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Diagram Modal */}
        {selectedDiagramUrl && (
          <div className="fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-3xl w-full p-5 overflow-hidden flex flex-col gap-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <h3 className="font-bold text-slate-900 text-sm font-heading flex items-center gap-2">
                  <ImageIcon size={18} className="text-blue-600" /> Reference Diagram
                </h3>
                <button
                  onClick={() => setSelectedDiagramUrl(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="bg-slate-50 rounded-xl p-4 flex items-center justify-center min-h-[300px] max-h-[70vh] overflow-auto">
                <img
                  src={selectedDiagramUrl}
                  alt="Reference Diagram"
                  className="max-w-full max-h-[60vh] object-contain rounded-lg shadow-sm"
                />
              </div>
              <div className="flex justify-end">
                <button
                  onClick={() => setSelectedDiagramUrl(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                >
                  Close Diagram
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  /* ── Pending Candidates Queue Dashboard ──────────────────────────── */
  return (
    <div className="flex flex-col gap-5 max-w-[1560px] w-full">
      {/* Top Header Card */}
      <section className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="p-6 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900 font-heading flex items-center gap-2.5">
              <ClipboardCheck size={24} className="text-blue-600" />
              Subjective answer verification
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Read each response, award marks, then publish the score.
            </p>
          </div>
          <button
            onClick={fetchPendingCandidates}
            disabled={isFetchingPending}
            className="inline-flex items-center gap-2 h-9 px-4 rounded-xl border border-slate-200 bg-white text-slate-700 font-semibold text-xs hover:bg-slate-100 transition-colors shadow-sm cursor-pointer disabled:opacity-50"
          >
            {isFetchingPending ? (
              <Loader2 size={14} className="animate-spin text-blue-600" />
            ) : (
              <UserCheck size={14} />
            )}
            Refresh queue
          </button>
        </div>

        {/* Filter Segmented Control & Search */}
        <div className="px-6 py-4 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="seg">
            <button
              onClick={() => { setListFilter('pending'); setPage(1); }}
              className={listFilter === 'pending' ? 'active' : ''}
            >
              Pending review <span className="seg-count">({pendingCount})</span>
            </button>
            <button
              onClick={() => { setListFilter('graded'); setPage(1); }}
              className={listFilter === 'graded' ? 'active' : ''}
            >
              Graded <span className="seg-count">({gradedCount})</span>
            </button>
            <button
              onClick={() => { setListFilter('all'); setPage(1); }}
              className={listFilter === 'all' ? 'active' : ''}
            >
              All completed <span className="seg-count">({totalCount})</span>
            </button>
          </div>

          <div className="relative w-full sm:w-72">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Filter by candidate name or email…"
              value={searchQuery}
              onChange={(e) => { setSearchQuery(e.target.value); setPage(1); }}
              className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-xl bg-white focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>

        {/* Direct Email Lookup Form */}
        <form
          onSubmit={searchCandidate}
          className="px-6 py-3 bg-blue-50/40 border-b border-blue-100/60 flex flex-wrap items-center gap-3"
        >
          <span className="text-xs font-semibold text-blue-950">Direct Lookup:</span>
          <input
            type="email"
            placeholder="candidate@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="px-3 py-1.5 text-xs border border-blue-200 rounded-xl bg-white w-64 focus:outline-none focus:border-blue-500 text-slate-800"
          />
          <button
            type="submit"
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors shadow-sm"
          >
            {isLoading ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />}
            Fetch answers
          </button>
          <span className="text-[11px] text-slate-400 font-medium">
            Pulls a submission even when it sits outside the current filter.
          </span>
          {error && <span className="text-xs font-semibold text-rose-600 ml-auto">{error}</span>}
        </form>

        {/* Candidates Queue Table */}
        {isFetchingPending && filteredCandidates.length === 0 ? (
          <div className="py-6">
            <LoadingSpinner label="Loading evaluation queue…" />
          </div>
        ) : filteredCandidates.length === 0 ? (
          <div className="py-16 text-center text-slate-500 text-sm font-medium">
            No completed assessments found matching your filter criteria.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-xs text-slate-600">
              <thead className="bg-slate-50/90 text-slate-500 font-semibold uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th scope="col" className="px-6 py-3.5">Candidate</th>
                  <th scope="col" className="px-6 py-3.5">Programme / Project</th>
                  <th scope="col" className="px-6 py-3.5">Submitted</th>
                  <th scope="col" className="px-6 py-3.5">Grading Status</th>
                  <th scope="col" className="px-6 py-3.5">Score</th>
                  <th scope="col" className="px-6 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody
                key={listFilter}
                className={`divide-y divide-slate-100 font-medium bg-white transition-opacity duration-150 ${
                  isFetchingPending ? 'opacity-60 pointer-events-none' : ''
                }`}
              >
                {filteredCandidates.map((cand, index) => (
                  <tr
                    key={cand.test_id}
                    className="stagger-item hover:bg-slate-50/80 transition-colors"
                    style={{ ['--stagger-i' as string]: index }}
                  >
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-600 font-bold flex items-center justify-center text-xs font-heading">
                          {(cand.name || cand.candidate_email).charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className="font-bold text-slate-900 text-sm font-heading">
                            {cand.name || cand.candidate_email}
                          </div>
                          <div className="text-slate-400 text-xs mt-0.5">{cand.candidate_email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="text-slate-800 font-semibold">{cand.programme || '—'}</div>
                      <div className="text-slate-400 text-xs">{cand.project || '—'}</div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-1.5 text-slate-600">
                        <Clock size={13} className="text-slate-400 shrink-0" />
                        <span>
                          {cand.submitted_at
                            ? new Date(cand.submitted_at).toLocaleDateString(undefined, {
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : '—'}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        <span
                          className={`chip ${
                            cand.status === 'graded' ? 'chip-green' : 'chip-amber'
                          }`}
                        >
                          <span className="dot" />
                          {cand.graded_subjective}/{cand.total_subjective} Graded
                        </span>
                        {cand.is_flagged && (
                          <span className="chip chip-red" title="Flagged attempt">
                            <ShieldAlert size={12} />
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4 font-bold text-slate-900 text-sm mono">
                      {cand.total_marks ?? 0}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button
                        onClick={() => loadCandidateAnswers(cand.candidate_email)}
                        className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-1.5 rounded-xl text-xs font-semibold shadow-sm cursor-pointer transition-all"
                      >
                        {cand.status === 'graded' ? 'View grades' : 'Review answers'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination
          currentPage={page}
          pageSize={pageSize}
          totalItems={totalCandidates}
          totalPages={totalPages}
          onPageChange={setPage}
          onPageSizeChange={(newSize) => {
            setPage(1);
            setPageSize(newSize);
          }}
          isLoading={isFetchingPending}
          itemLabel="submissions"
        />
      </section>
    </div>
  );
};
