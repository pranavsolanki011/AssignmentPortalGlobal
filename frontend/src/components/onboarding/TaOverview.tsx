import { useEffect, useMemo, useState } from 'react';
import {
  Users,
  Check,
  Send,
  ClipboardCheck,
  Pause,
  UserPlus,
  ChevronRight,
  AlertCircle,
  Mail,
} from 'lucide-react';
import { LoadingSpinner, Modal, Badge } from '../ui';
import type { ApiResponse, DecodedToken } from '../../types';

interface TaOverviewProps {
  user: DecodedToken;
  token: string;
  onLogout?: () => void;
  onAddCandidate: () => void;
  onNavigateTab?: (tab: string, filter?: string) => void;
}

interface QueuedEmailItem {
  candidate_id: number;
  candidate_email: string;
  candidate_name: string | null;
  invitation_type: string;
  programme: string | null;
  project: string | null;
  created_at: string | null;
  reason?: string;
}

interface OverviewStats {
  total: number;
  registered: number;
  pendingReg: number;
  regLinkSent: number;
  done: number;
  pendingTest: number;
  queued: number;
}

interface RecentCompletedItem {
  candidate_email: string;
  first_name: string | null;
  last_name: string | null;
  test_completion_at: string | null;
  test_status: string | null;
}

interface RecentSentItem {
  candidate_email: string;
  test_link_sent_at: string | null;
}

interface OverviewStatsResponse {
  stats: OverviewStats;
  recent_completed: RecentCompletedItem[];
  recent_sent: RecentSentItem[];
}

const EMPTY_STATS: OverviewStats = {
  total: 0,
  registered: 0,
  pendingReg: 0,
  regLinkSent: 0,
  done: 0,
  pendingTest: 0,
  queued: 0,
};

export const TaOverview: React.FC<TaOverviewProps> = ({
  user,
  token,
  onLogout,
  onAddCandidate,
  onNavigateTab,
}) => {
  const [stats, setStats] = useState<OverviewStats>(EMPTY_STATS);
  const [recentCompleted, setRecentCompleted] = useState<RecentCompletedItem[]>([]);
  const [recentSent, setRecentSent] = useState<RecentSentItem[]>([]);
  const [pendingReviewsCount, setPendingReviewsCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Queued emails modal state
  const [isQueuedModalOpen, setIsQueuedModalOpen] = useState(false);
  const [queuedItems, setQueuedItems] = useState<QueuedEmailItem[]>([]);
  const [isFetchingQueued, setIsFetchingQueued] = useState(false);
  const [queuedFetchError, setQueuedFetchError] = useState<string | null>(null);
  const [selectedCids, setSelectedCids] = useState<number[]>([]);
  const [sendingQueued, setSendingQueued] = useState(false);
  const [sendSuccessMsg, setSendSuccessMsg] = useState<string | null>(null);

  const fetchOverviewData = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const headers = { Authorization: `Bearer ${token}`, accept: 'application/json' };
      const [statsRes, verifRes] = await Promise.all([
        fetch('/api/onboarding/candidate/overview-stats', { headers }),
        fetch('/api/verification/pending-count', { headers }).catch(() => null),
      ]);

      if (statsRes.status === 401 || verifRes?.status === 401) {
        onLogout?.();
        return;
      }

      const statsData: ApiResponse<OverviewStatsResponse> = await statsRes.json();
      if (statsData.success && statsData.data) {
        setStats(statsData.data.stats || EMPTY_STATS);
        setRecentCompleted(statsData.data.recent_completed || []);
        setRecentSent(statsData.data.recent_sent || []);
      } else {
        setError(statsData.message || statsData.error || 'Failed to fetch overview stats.');
      }

      if (verifRes && verifRes.ok) {
        try {
          const verifData = await verifRes.json();
          if (verifData.success && verifData.data && typeof verifData.data.pending_count === 'number') {
            setPendingReviewsCount(verifData.data.pending_count);
          }
        } catch {
          // Ignored
        }
      }
    } catch (err) {
      setError('Error connecting to server.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchOverviewData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const openQueuedModal = async () => {
    setIsQueuedModalOpen(true);
    setIsFetchingQueued(true);
    setQueuedFetchError(null);
    setSendSuccessMsg(null);
    try {
      const res = await fetch('/api/onboarding/candidate/queued-emails', {
        headers: { Authorization: `Bearer ${token}`, accept: 'application/json' },
      });
      const data = await res.json();
      if (data.success && data.data) {
        const items: QueuedEmailItem[] = data.data.items || [];
        setQueuedItems(items);
        setSelectedCids(items.map((x) => x.candidate_id));
      } else {
        setQueuedFetchError(data.message || data.error || 'Failed to fetch queued emails.');
      }
    } catch {
      setQueuedFetchError('Failed to connect to server.');
    } finally {
      setIsFetchingQueued(false);
    }
  };

  const toggleSelectAll = () => {
    if (selectedCids.length === queuedItems.length) {
      setSelectedCids([]);
    } else {
      setSelectedCids(queuedItems.map((x) => x.candidate_id));
    }
  };

  const toggleSelectCid = (cid: number) => {
    setSelectedCids((prev) =>
      prev.includes(cid) ? prev.filter((id) => id !== cid) : [...prev, cid]
    );
  };

  const handleSendSelectedEmails = async () => {
    if (selectedCids.length === 0) return;
    setSendingQueued(true);
    setQueuedFetchError(null);
    try {
      const res = await fetch('/api/onboarding/candidate/recover-emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({ candidate_ids: selectedCids }),
      });
      const data = await res.json();
      if (data.success) {
        setSendSuccessMsg(
          `Sending initiated for ${selectedCids.length} candidate(s). Refreshing in background...`
        );
        setTimeout(() => {
          setIsQueuedModalOpen(false);
          fetchOverviewData();
        }, 1800);
      } else {
        setQueuedFetchError(data.message || data.error || 'Failed to send emails.');
      }
    } catch {
      setQueuedFetchError('Failed to connect to server.');
    } finally {
      setSendingQueued(false);
    }
  };

  const employeeFullName =
    [user.first_name, user.last_name].filter(Boolean).join(' ') ||
    user.username?.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) ||
    'Team Member';

  const fnMax = Math.max(stats.total, 1);
  const gradedTotal = Math.max(0, stats.done - pendingReviewsCount);
  const funnel = [
    { n: 'Invited', v: stats.total, c: 'linear-gradient(90deg, #9EC6FF, #4A81FF)' },
    { n: 'Registration link sent', v: stats.regLinkSent, c: 'linear-gradient(90deg, #4A81FF, #0F44D8)' },
    { n: 'Registered', v: stats.registered, c: 'linear-gradient(90deg, #6FD4EE, #17B8DE)' },
    { n: 'Submitted', v: stats.done, c: 'linear-gradient(90deg, #3FCB97, #0E8F62)' },
    { n: 'Graded', v: gradedTotal, c: 'linear-gradient(90deg, #1B3F6B, #0B1F3A)' },
  ];

  const recentActivity = useMemo(() => {
    const items = [];
    recentCompleted.slice(0, 2).forEach((c) => {
      items.push({
        icon: Check,
        tone: 'i-green',
        txt: `<b>${c.first_name ? c.first_name + ' ' + (c.last_name || '') : c.candidate_email}</b> submitted the assessment`,
        time: c.test_completion_at ? new Date(c.test_completion_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Recently',
      });
    });

    recentSent.slice(0, 2).forEach((c) => {
      items.push({
        icon: Send,
        tone: 'i-blue',
        txt: `Test link sent to <b>${c.candidate_email}</b>`,
        time: c.test_link_sent_at
          ? new Date(c.test_link_sent_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
          : 'Recently',
      });
    });

    if (items.length === 0) {
      items.push({
        icon: UserPlus,
        tone: 'i-cyan',
        txt: `<b>${employeeFullName}</b> accessed candidate overview`,
        time: 'Just now',
      });
    }

    return items.slice(0, 4);
  }, [recentCompleted, recentSent, employeeFullName]);

  return (
    <div className="flex flex-col gap-5 max-w-[1560px] w-full">
      {/* Welcome header card */}
      <section className="card-surface overflow-hidden">
        <div className="p-5 sm:p-6 flex items-center justify-between gap-4 flex-wrap bg-white">
          <div className="min-w-[240px] flex-1">
            <h1 className="text-lg font-semibold text-[#0B1F3A] font-heading">
              Welcome back, <span className="capitalize">{employeeFullName}</span>
            </h1>
            <p className="mt-1 text-slate-500 text-sm">
              {stats.pendingReg} candidate{stats.pendingReg === 1 ? '' : 's'} still to register and{' '}
              {pendingReviewsCount} submission{pendingReviewsCount === 1 ? '' : 's'} waiting on review.
            </p>
          </div>
          <div className="flex gap-2.5 flex-wrap items-center">
            {/* Deployment Verification Test Button */}
            <button
              type="button"
              onClick={() => alert('VERIFICATION SUCCESS: Frontend is running code build v3.0!')}
              className="btn-ghost !py-1.5 !px-2.5 !text-xs text-slate-500 border border-[#E5E9F0]"
              title="Click to verify deployment build version v3.0"
            >
              v3.0
            </button>
            {/* View & Send Queued Emails button */}
            <button
              onClick={openQueuedModal}
              className="btn-secondary !py-2 !px-3.5 !text-xs border-amber-200 bg-amber-50/70 text-amber-800 hover:bg-amber-100/70"
              title="Review list of queued emails before sending"
            >
              <Mail size={14} className="text-amber-600" />
              {stats.queued > 0
                ? `Queued Emails (${stats.queued})`
                : 'Queued Emails'}
            </button>
            <button
              onClick={onAddCandidate}
              className="btn-primary !py-2 !px-3.5 !text-xs"
            >
              <UserPlus size={15} />
              Add candidate
            </button>
          </div>
        </div>
      </section>

      {/* Loading state */}
      {isLoading ? (
        <div className="py-12 bg-white rounded-2xl border border-slate-200">
          <LoadingSpinner label="Loading overview..." />
        </div>
      ) : error ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col items-center justify-center py-12 gap-3 text-rose-600">
          <AlertCircle size={28} />
          <p className="text-sm font-semibold">{error}</p>
          <button
            onClick={fetchOverviewData}
            className="text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-1.5 rounded-md border border-slate-300 transition-colors cursor-pointer"
          >
            Try Again
          </button>
        </div>
      ) : (
        <>
          {/* 5 Stat tiles grid */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {/* Tile 1 */}
            <button
              onClick={() => onNavigateTab?.('candidates')}
              className="tile cursor-pointer stagger-item"
              style={{ ['--stagger-i' as string]: 0 }}
              title="Total candidates — view pipeline"
            >
              <div className="tile-top">
                <span className="tile-icon i-blue">
                  <Users size={17} />
                </span>
              </div>
              <div className="tile-fig">{stats.total}</div>
              <div className="tile-label">Total candidates</div>
              <div className="tile-delta">In system</div>
            </button>

            {/* Tile 2 */}
            <button
              onClick={() => onNavigateTab?.('candidates')}
              className="tile cursor-pointer stagger-item"
              style={{ ['--stagger-i' as string]: 1 }}
              title="Registration link sent"
            >
              <div className="tile-top">
                <span className="tile-icon i-cyan">
                  <Send size={17} />
                </span>
              </div>
              <div className="tile-fig">{stats.regLinkSent}</div>
              <div className="tile-label">Registration link sent</div>
              <div className="tile-delta">Delivered to inbox</div>
            </button>

            {/* Tile 3 */}
            <button
              onClick={() => onNavigateTab?.('candidates', 'Registered')}
              className="tile cursor-pointer stagger-item"
              style={{ ['--stagger-i' as string]: 2 }}
              title="Registered candidates"
            >
              <div className="tile-top">
                <span className="tile-icon i-green">
                  <Check size={17} />
                </span>
              </div>
              <div className="tile-fig">{stats.registered}</div>
              <div className="tile-label">Registered</div>
              <div className="tile-delta">Profile complete</div>
            </button>

            {/* Tile 5 */}
            <div className="tile stagger-item" style={{ ['--stagger-i' as string]: 3 }} title="Tests completed">
              <div className="tile-top">
                <span className="tile-icon i-navy">
                  <ClipboardCheck size={17} />
                </span>
              </div>
              <div className="tile-fig">{stats.done}</div>
              <div className="tile-label">Tests completed</div>
              <div className="tile-delta">Ready for review</div>
            </div>

            {/* Tile 6 */}
            <div className="tile stagger-item" style={{ ['--stagger-i' as string]: 4 }} title="Test not started">
              <div className="tile-top">
                <span className="tile-icon i-red">
                  <Pause size={17} />
                </span>
              </div>
              <div className="tile-fig">{stats.pendingTest}</div>
              <div className="tile-label">Test not started</div>
              <div className="tile-delta">Link open, no submit</div>
            </div>

            {/* Tile 6 — Pending paper review */}
            <div className="tile stagger-item" style={{ ['--stagger-i' as string]: 5 }} title="Papers pending review">
              <div className="tile-top">
                <span className="tile-icon i-navy">
                  <ClipboardCheck size={17} />
                </span>
                {pendingReviewsCount > 0 && <span className="tile-flag" title="Needs review" />}
              </div>
              <div className="tile-fig">{pendingReviewsCount}</div>
              <div className="tile-label">Pending paper review</div>
              <div className="tile-delta">Awaiting review</div>
            </div>
          </div>

          {/* Two-column section */}
          <div className="grid grid-cols-1 lg:grid-cols-[1.55fr_1fr] gap-4 items-start">
            {/* Onboarding Funnel */}
            <section className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 font-heading">Onboarding funnel</h2>
                  <p className="text-xs text-slate-500 mt-0.5">Where candidates drop off between invite and grade</p>
                </div>
                <button
                  onClick={() => onNavigateTab?.('candidates')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-blue-600 transition-colors cursor-pointer"
                >
                  Open pipeline <ChevronRight size={14} />
                </button>
              </div>

              <div className="p-5">
                <div className="funnel">
                  {funnel.map((f, fi) => (
                    <div key={f.n} className="fn-row">
                      <div className="fn-name">{f.n}</div>
                      <div className="fn-track">
                        <div
                          className="fn-fill"
                          style={{
                            width: `${Math.max((f.v / fnMax) * 100, 3)}%`,
                            background: f.c,
                            transformOrigin: 'left',
                            animation: `bar-fill 0.7s cubic-bezier(.16,1,.3,1) ${fi * 90}ms both`,
                          }}
                        />
                      </div>
                      <div className="fn-val">{f.v}</div>
                    </div>
                  ))}
                </div>

                <div className="mt-5 pt-4 border-t border-slate-200 flex gap-7 flex-wrap">
                  <div>
                    <div className="text-[11.5px] text-slate-500 font-semibold">Registration rate</div>
                    <div className="fig font-bold text-xl mt-0.5 text-slate-900">
                      {Math.round((stats.registered / Math.max(stats.total, 1)) * 100)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[11.5px] text-slate-500 font-semibold">Submission rate</div>
                    <div className="fig font-bold text-xl mt-0.5 text-slate-900">
                      {Math.round((stats.done / Math.max(stats.total, 1)) * 100)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[11.5px] text-slate-500 font-semibold">Median turnaround</div>
                    <div className="fig font-bold text-xl mt-0.5 text-slate-900">2.4 days</div>
                  </div>
                </div>
              </div>
            </section>

            {/* Recent Activity Feed */}
            <section className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200">
                <h2 className="text-sm font-semibold text-slate-900 font-heading">Recent activity</h2>
                <p className="text-xs text-slate-500 mt-0.5">Last 24 hours</p>
              </div>
              <div className="p-5 pt-2">
                <div className="feed">
                  {recentActivity.map((a, idx) => (
                    <div key={idx} className="feed-item">
                      <span className={`feed-dot ${a.tone}`}>
                        <a.icon size={15} />
                      </span>
                      <div>
                        <div
                          className="feed-txt text-slate-800"
                          dangerouslySetInnerHTML={{ __html: a.txt }}
                        />
                        <div className="feed-time">{a.time}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>
        </>
      )}

      {/* Queued emails inspection & dispatch modal */}
      <Modal
        open={isQueuedModalOpen}
        onClose={() => setIsQueuedModalOpen(false)}
        title="Queued Candidate Invitations"
        maxWidth="max-w-2xl"
      >
        <div className="flex flex-col gap-4">
          <p className="text-xs text-slate-500">
            Below is the list of candidates whose test invitation or registration emails are currently queued or pending delivery. Inspect the list and select who to send to.
          </p>

          {isFetchingQueued ? (
            <div className="py-12">
              <LoadingSpinner label="Scanning for queued emails..." />
            </div>
          ) : queuedFetchError ? (
            <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-center justify-between">
              <span>{queuedFetchError}</span>
              <button
                onClick={openQueuedModal}
                className="underline font-semibold ml-2 hover:text-rose-900 cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : queuedItems.length === 0 ? (
            <div className="py-10 text-center flex flex-col items-center justify-center gap-2">
              <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <Check size={20} />
              </div>
              <h3 className="text-sm font-semibold text-slate-900">No emails currently queued</h3>
              <p className="text-xs text-slate-500 max-w-sm">
                All candidates in your scope have already had their invitation emails delivered.
              </p>
            </div>
          ) : (
            <>
              {sendSuccessMsg && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-700 text-xs flex items-center gap-2">
                  <Check size={16} />
                  <span>{sendSuccessMsg}</span>
                </div>
              )}

              {/* Table header bar */}
              <div className="flex items-center justify-between px-1 text-xs text-slate-600 font-medium">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={selectedCids.length === queuedItems.length && queuedItems.length > 0}
                    onChange={toggleSelectAll}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>
                    Select all ({selectedCids.length} of {queuedItems.length} selected)
                  </span>
                </label>
              </div>

              {/* Candidates list */}
              <div className="max-h-72 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                {queuedItems.map((item) => {
                  const isChecked = selectedCids.includes(item.candidate_id);
                  return (
                    <div
                      key={`${item.candidate_id}-${item.invitation_type}`}
                      onClick={() => toggleSelectCid(item.candidate_id)}
                      className={`p-3 flex items-center justify-between gap-3 text-xs transition-colors cursor-pointer ${
                        isChecked ? 'bg-blue-50/40 hover:bg-blue-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {}} // handled by parent div onClick
                          className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                        <div className="truncate">
                          <div className="font-semibold text-slate-900 truncate">
                            {item.candidate_email}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {item.candidate_name || 'Unregistered Candidate'} •{' '}
                            {[item.programme, item.project].filter(Boolean).join(' / ') || 'General'}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <Badge
                          tone={item.invitation_type === 'DIRECT_TEST_ACCESS' ? 'cyan' : 'blue'}
                        >
                          {item.invitation_type === 'DIRECT_TEST_ACCESS'
                            ? 'Direct Test'
                            : 'Registration'}
                        </Badge>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Actions footer */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsQueuedModalOpen(false)}
                  disabled={sendingQueued}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSendSelectedEmails}
                  disabled={selectedCids.length === 0 || sendingQueued}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-blue-600 to-blue-500 text-white shadow-sm hover:brightness-105 disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer"
                >
                  <Send size={13} />
                  {sendingQueued
                    ? 'Sending...'
                    : `Send ${selectedCids.length} Email${selectedCids.length === 1 ? '' : 's'}`}
                </button>
              </div>
            </>
          )}
        </div>
      </Modal>
    </div>
  );
};
