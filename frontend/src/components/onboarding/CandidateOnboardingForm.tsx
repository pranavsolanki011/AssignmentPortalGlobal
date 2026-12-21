import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRightLeft,
  Check,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  HelpCircle,
  Loader2,
  Mail,
  Plus,
  Search,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type * as XLSXType from 'xlsx';
import type { ApiResponse, DecodedToken } from '../../types';
import { TableSkeleton } from '../tables';
import { Badge, LoadingSpinner, Modal, Pagination, Skeleton, DEFAULT_PAGE_SIZE } from '../ui';
import { CandidateProfileView } from './CandidateProfileView';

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

interface CandidateOnboardingFormProps {
  user: DecodedToken;
  token: string;
  onLogout?: () => void;
  autoOpenSignal?: number;
}

interface CandidatePayload {
  candidate_email: string;
  first_name: string;
  last_name: string;
  contact_number: string;
  programme_id: string;
  project_id: string;
}

interface CandidateResponse {
  registration_mail_sent_status?: boolean;
  is_direct_test_access?: boolean;
  message?: string;
}

interface BulkCandidateResponse {
  created_count: number;
  direct_test_count?: number;
  registration_count?: number;
  created: { cid: number; assignment_id?: number; candidate_email: string; invitation_type?: string }[];
  skipped_existing: string[];
  skipped_duplicate: string[];
  failed?: string[];
  failed_count?: number;
}

export interface CandidateLog {
  cid: number;
  assignment_id?: number | null;
  employee_id: number;
  employee_name: string | null;
  employee_email: string | null;
  candidate_email: string;
  first_name: string | null;
  last_name: string | null;
  contact_number: string | null;
  candidate_photo?: string | null;
  aadhar?: string | null;
  dob?: string | null;
  fathers_name?: string | null;
  address?: string | null;
  city?: string | null;
  pincode?: string | null;
  county?: string | null;
  right_to_work?: boolean | null;
  source?: string | null;
  resume?: string | null;
  programme_id: number | null;
  project_id: number | null;
  programme: string | null;
  project: string | null;
  invitation_type?: string | null;
  registration_status?: string | null;
  registration_mail_sent_status: boolean;
  registration_completed: boolean;
  test_token: string | null;
  test_link_sent_at: string | null;
  test_completion_at: string | null;
  test_mail_sent_status: boolean | null;
  created_at: string;
}

interface CandidateLogEmployeeOption {
  id: number;
  name: string;
  email: string;
  username: string;
  role: string | null;
}

interface ProjectOption {
  id: number;
  name: string;
}

interface ProgrammeOption {
  id: number;
  name: string;
  projects: ProjectOption[];
}

interface CandidateLogFilterOptions {
  employees: CandidateLogEmployeeOption[];
  programmes: ProgrammeOption[];
}

interface CandidateLogsResponse {
  items: CandidateLog[];
  total: number;
  total_unique_candidates?: number;
  skip: number;
  limit: number;
  filter_options?: CandidateLogFilterOptions;
}

type CreateMode = 'single' | 'ta' | 'bulk';
type StatusFilter = 'all' | 'completed' | 'pending';
type MailStatusFilter = 'all' | 'sent' | 'queued';
type CandidateDeleteScope = 'project' | 'programme' | 'candidate';

const emptyForm: CandidatePayload = {
  candidate_email: '',
  first_name: '',
  last_name: '',
  contact_number: '',
  programme_id: '',
  project_id: '',
};

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const emailColumns = ['candidate_email', 'email', 'email_id', 'candidate email', 'email id'];

const formatLabel = (value: string | null) => {
  if (!value) return '-';
  return value
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
};

const formatDate = (value: string) => {
  if (!value) return '-';
  return new Date(value).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
};

const resolveMediaUrl = (url: string | null | undefined): string | null => {
  if (!url) return null;
  if (url.startsWith('data:') || url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }
  return url.startsWith('/') ? url : `/${url}`;
};

export const CandidateOnboardingForm: React.FC<CandidateOnboardingFormProps> = ({
  user,
  token,
  onLogout,
  autoOpenSignal = 0,
}) => {
  const [formData, setFormData] = useState<CandidatePayload>(emptyForm);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isBulkSubmitting, setIsBulkSubmitting] = useState(false);
  const [bulkEmails, setBulkEmails] = useState<string[]>([]);
  const [bulkFileName, setBulkFileName] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPanelOpen, setIsPanelOpen] = useState(() => autoOpenSignal > 0);
  const [createMode, setCreateMode] = useState<CreateMode>('single');
  const [candidateLogs, setCandidateLogs] = useState<CandidateLog[]>([]);
  const [selectedCandidate, setSelectedCandidate] = useState<CandidateLog | null>(null);
  const [totalCandidates, setTotalCandidates] = useState(0);
  const [totalLogRows, setTotalLogRows] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);
  const [logsError, setLogsError] = useState<string | null>(null);
  const [filterOptions, setFilterOptions] = useState<CandidateLogFilterOptions>({
    employees: [],
    programmes: [],
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [employeeFilter, setEmployeeFilter] = useState('');
  const [programmeFilter, setProgrammeFilter] = useState('');
  const [projectFilter, setProjectFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [mailStatusFilter, setMailStatusFilter] = useState<MailStatusFilter>('all');
  const [appliedSearchQuery, setAppliedSearchQuery] = useState('');
  const [appliedEmployeeFilter, setAppliedEmployeeFilter] = useState('');
  const [appliedProgrammeFilter, setAppliedProgrammeFilter] = useState('');
  const [appliedProjectFilter, setAppliedProjectFilter] = useState('');
  const [appliedStatusFilter, setAppliedStatusFilter] = useState<StatusFilter>('all');
  const [appliedMailStatusFilter, setAppliedMailStatusFilter] = useState<MailStatusFilter>('all');
  const [candidateToDelete, setCandidateToDelete] = useState<CandidateLog | null>(null);
  const [deleteScope, setDeleteScope] = useState<CandidateDeleteScope>('candidate');
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Transfer candidate ownership state
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [candidatesToTransfer, setCandidatesToTransfer] = useState<CandidateLog[]>([]);
  const [targetEmployeeId, setTargetEmployeeId] = useState<number | ''>('');
  const [isTransferring, setIsTransferring] = useState(false);
  const [transferError, setTransferError] = useState<string | null>(null);
  const [selectedTransferCids, setSelectedTransferCids] = useState<number[]>([]);

  // Bulk transfer by filter (uploader / project) state
  const [isBulkFilterModalOpen, setIsBulkFilterModalOpen] = useState(false);
  const [bulkSourceEmpId, setBulkSourceEmpId] = useState<number | ''>('');
  const [bulkTargetEmpId, setBulkTargetEmpId] = useState<number | ''>('');
  const [bulkProgId, setBulkProgId] = useState<number | ''>('');
  const [bulkProjId, setBulkProjId] = useState<number | ''>('');
  const [bulkPreviewLoading, setBulkPreviewLoading] = useState(false);
  const [bulkPreviewData, setBulkPreviewData] = useState<{
    candidate_count: number;
    assignment_count: number;
    sample: { email: string; name: string | null }[];
  } | null>(null);
  const [isBulkFilterSubmitting, setIsBulkFilterSubmitting] = useState(false);
  const [bulkFilterError, setBulkFilterError] = useState<string | null>(null);

  // Queued emails modal state
  const [isQueuedModalOpen, setIsQueuedModalOpen] = useState(false);
  const [queuedItems, setQueuedItems] = useState<QueuedEmailItem[]>([]);
  const [isFetchingQueued, setIsFetchingQueued] = useState(false);
  const [queuedFetchError, setQueuedFetchError] = useState<string | null>(null);
  const [selectedCids, setSelectedCids] = useState<number[]>([]);
  const [sendingQueued, setSendingQueued] = useState(false);
  const [sendSuccessMsg, setSendSuccessMsg] = useState<string | null>(null);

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
          `Sending initiated for ${selectedCids.length} candidate(s). Refreshing...`
        );
        setTimeout(() => {
          setIsQueuedModalOpen(false);
          fetchCandidateLogs();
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

  const totalPages = Math.max(1, Math.ceil(totalLogRows / pageSize));
  const hasTransferRole = user.role === 'admin' || user.role === 'manager';
  const canFilterByEmployee =
    filterOptions.employees.length > 0
      ? filterOptions.employees.length > 1
      : hasTransferRole;
  const createProjectOptions = useMemo(() => {
    const progId = formData.programme_id || String(filterOptions.programmes[0]?.id || '');
    const prog = filterOptions.programmes.find(p => String(p.id) === progId);
    return prog ? prog.projects : [];
  }, [formData.programme_id, filterOptions.programmes]);

  const filterProjectOptions = useMemo(() => {
    if (!programmeFilter) return filterOptions.programmes.flatMap(p => p.projects);
    const prog = filterOptions.programmes.find(p => String(p.id) === programmeFilter);
    return prog ? prog.projects : [];
  }, [programmeFilter, filterOptions.programmes]);

  const resetFilters = () => {
    setSearchQuery('');
    setEmployeeFilter('');
    setProgrammeFilter('');
    setProjectFilter('');
    setStatusFilter('all');
    setMailStatusFilter('all');
    setAppliedSearchQuery('');
    setAppliedEmployeeFilter('');
    setAppliedProgrammeFilter('');
    setAppliedProjectFilter('');
    setAppliedStatusFilter('all');
    setAppliedMailStatusFilter('all');
    setPage(1);
  };

  const applyFilters = () => {
    setAppliedSearchQuery(searchQuery);
    setAppliedEmployeeFilter(employeeFilter);
    setAppliedProgrammeFilter(programmeFilter);
    setAppliedProjectFilter(projectFilter);
    setAppliedStatusFilter(statusFilter);
    setAppliedMailStatusFilter(mailStatusFilter);
    setPage(1);
  };

  const fetchCandidateLogs = async () => {
    setIsLoadingLogs(true);
    setLogsError(null);

    try {
      const params = new URLSearchParams({
        skip: String((page - 1) * pageSize),
        limit: String(pageSize),
      });

      if (appliedSearchQuery.trim()) {
        params.set('search_query', appliedSearchQuery.trim());
      }
      if (appliedEmployeeFilter) {
        params.set('employee_id', appliedEmployeeFilter);
      }
      if (appliedProgrammeFilter) {
        params.set('programme_id', appliedProgrammeFilter);
      }
      if (appliedProjectFilter) {
        params.set('project_id', appliedProjectFilter);
      }
      if (appliedStatusFilter !== 'all') {
        params.set('registration_completed', String(appliedStatusFilter === 'completed'));
      }
      if (appliedMailStatusFilter !== 'all') {
        params.set('registration_mail_sent_status', String(appliedMailStatusFilter === 'sent'));
      }

      const response = await fetch(`/api/onboarding/candidate/logs?${params.toString()}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          accept: 'application/json',
        },
      });

      if (response.status === 401) {
        onLogout?.();
        return;
      }

      const result: ApiResponse<CandidateLogsResponse & { total_unique_candidates?: number }> = await response.json();
      if (response.ok && result.success && result.data) {
        const items = result.data.items || [];
        setCandidateLogs(items);
        // "Total" for pagination is the number of log rows/assignments; "Total candidates"
        // displayed to users must be based on unique email addresses.
        setTotalLogRows(result.data.total || 0);
        const uniqueFromItems = new Set(items.map((x) => x.candidate_email.toLowerCase())).size;
        setTotalCandidates(
          typeof result.data.total_unique_candidates === 'number'
            ? result.data.total_unique_candidates
            : uniqueFromItems
        );
        if (result.data.filter_options) {
          setFilterOptions(result.data.filter_options);
        }
      } else {
        setLogsError(result.message || result.error || 'Failed to load candidate logs.');
      }
    } catch (error) {
      setLogsError('Error connecting to server.');
      console.error('Candidate logs error:', error);
    } finally {
      setIsLoadingLogs(false);
    }
  };

  useEffect(() => {
    fetchCandidateLogs();
  }, [page, pageSize, token, appliedSearchQuery, appliedEmployeeFilter, appliedProgrammeFilter, appliedProjectFilter, appliedStatusFilter, appliedMailStatusFilter]);

  useEffect(() => {
    setFormData((current) => {
      const programmeId = current.programme_id || String(filterOptions.programmes[0]?.id || '');
      const prog = filterOptions.programmes.find(p => String(p.id) === programmeId);
      const projectsForProgramme = prog ? prog.projects : [];
      const projectStillValid = projectsForProgramme.some((project) => String(project.id) === current.project_id);
      const projectId = projectStillValid ? current.project_id : String(projectsForProgramme[0]?.id || '');

      return {
        ...current,
        programme_id: programmeId,
        project_id: projectId,
      };
    });
  }, [filterOptions]);

  const updateField = (field: keyof CandidatePayload, value: string) => {
    setFormData((current) => ({
      ...current,
      [field]: value,
    }));
  };

  const resetCreateState = () => {
    const defaultProgrammeId = filterOptions.programmes.length > 0 ? String(filterOptions.programmes[0].id) : '';
    const defaultProg = filterOptions.programmes.find(p => String(p.id) === defaultProgrammeId);
    const defaultProjectId = defaultProg && defaultProg.projects.length > 0 ? String(defaultProg.projects[0].id) : '';

    setFormData({
      candidate_email: '',
      first_name: '',
      last_name: '',
      contact_number: '',
      programme_id: defaultProgrammeId,
      project_id: defaultProjectId,
    });
    setBulkEmails([]);
    setBulkFileName('');
    setMessage(null);
    setErrorMessage(null);
  };

  const openCreatePanel = () => {
    resetCreateState();
    setCreateMode('single');
    setIsPanelOpen(true);
  };

  const closeCreatePanel = () => {
    setIsPanelOpen(false);
    resetCreateState();
  };

  const refreshFirstPage = () => {
    if (page === 1) {
      fetchCandidateLogs();
    } else {
      setPage(1);
    }
  };

  const extractEmailsFromWorkbook = (
    workbook: XLSXType.WorkBook,
    xlsx: typeof XLSXType,
  ) => {
    const firstSheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[firstSheetName];
    if (!worksheet) {
      return [];
    }

    const rows = xlsx.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
      defval: '',
      raw: false,
    });

    const extracted = rows
      .map((row) => {
        const keys = Object.keys(row);
        const emailKey = keys.find((key) => emailColumns.includes(key.trim().toLowerCase()));
        const value = emailKey ? row[emailKey] : row[keys[0]];
        return String(value || '').trim().toLowerCase();
      })
      .filter((email) => emailPattern.test(email));

    return Array.from(new Set(extracted));
  };

  const handleBulkFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    setMessage(null);
    setErrorMessage(null);
    setBulkEmails([]);
    setBulkFileName('');

    if (!file) {
      return;
    }

    try {
      const XLSX = await import('xlsx');
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const emails = extractEmailsFromWorkbook(workbook, XLSX);

      if (emails.length === 0) {
        setErrorMessage('No valid candidate emails found.');
        return;
      }

      setBulkEmails(emails);
      setBulkFileName(file.name);
      setMessage(`${emails.length} candidate email${emails.length === 1 ? '' : 's'} ready.`);
    } catch (error) {
      setErrorMessage('Unable to read the file.');
      console.error('Bulk candidate file parse error:', error);
    } finally {
      event.target.value = '';
    }
  };

  const downloadTemplate = () => {
    import('xlsx').then((XLSX) => {
      const worksheet = XLSX.utils.json_to_sheet([
        { candidate_email: 'candidate.one@example.com' },
        { candidate_email: 'candidate.two@example.com' },
      ]);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Candidates');
      XLSX.writeFile(workbook, 'candidate-bulk-upload-template.xlsx');
    });
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsSubmitting(true);
    setMessage(null);
    setErrorMessage(null);

    const payload = {
      candidate_email: formData.candidate_email.trim(),
      programme_id: Number(formData.programme_id),
      project_id: formData.project_id ? Number(formData.project_id) : null,
    };

    try {
      const response = await fetch('/api/onboarding/candidate', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (response.status === 401) {
        onLogout?.();
        return;
      }

      const result: ApiResponse<CandidateResponse> = await response.json();

      if (response.ok && result.success) {
        const msg = result.message || (result.data?.is_direct_test_access
          ? `Direct test link sent to ${payload.candidate_email} (already registered).`
          : `${payload.candidate_email} created. Registration link is being sent.`);
        setMessage(msg);
        setFormData(emptyForm);
        refreshFirstPage();
      } else {
        setErrorMessage(result.error || result.message || 'Unable to onboard candidate.');
      }
    } catch (error) {
      setErrorMessage('A network error occurred.');
      console.error('Candidate onboarding error:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleTaRegisterSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsSubmitting(true);
    setMessage(null);
    setErrorMessage(null);

    if (!/^\d{10}$/.test(formData.contact_number.trim())) {
      setErrorMessage('Contact number must be exactly 10 digits.');
      setIsSubmitting(false);
      return;
    }

    const payload = {
      candidate_email: formData.candidate_email.trim(),
      first_name: formData.first_name.trim(),
      last_name: formData.last_name.trim() || undefined,
      contact_number: formData.contact_number.trim(),
      programme_id: Number(formData.programme_id),
      project_id: Number(formData.project_id),
    };

    try {
      const response = await fetch('/api/onboarding/candidate/ta-register', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (response.status === 401) {
        onLogout?.();
        return;
      }

      const result: ApiResponse<CandidateResponse> = await response.json();

      if (response.ok && result.success) {
        setMessage(`${payload.candidate_email} registered successfully.`);
        setFormData(emptyForm);
        refreshFirstPage();
      } else {
        setErrorMessage(result.error || result.message || 'Unable to register candidate.');
      }
    } catch (error) {
      setErrorMessage('A network error occurred.');
      console.error('TA candidate registration error:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleBulkSubmit = async () => {
    if (bulkEmails.length === 0) {
      setErrorMessage('Upload a sheet before sending bulk links.');
      return;
    }

    setIsBulkSubmitting(true);
    setMessage(null);
    setErrorMessage(null);

    try {
      const response = await fetch('/api/onboarding/candidate/bulk', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          candidate_emails: bulkEmails,
          programme_id: Number(formData.programme_id),
          project_id: formData.project_id ? Number(formData.project_id) : null,
        }),
      });

      if (response.status === 401) {
        onLogout?.();
        return;
      }

      const result: ApiResponse<BulkCandidateResponse> = await response.json();

      if (response.ok && result.success && result.data) {
        const skippedCount = result.data.skipped_existing.length + result.data.skipped_duplicate.length;
        const failedCount = result.data.failed?.length || 0;
        const directCount = result.data.direct_test_count || 0;
        const regCount = result.data.registration_count || 0;
        let details = `${result.data.created_count} candidate${result.data.created_count === 1 ? '' : 's'} invited`;
        if (directCount > 0 && regCount > 0) {
          details += ` (${directCount} direct test access, ${regCount} registration links)`;
        } else if (directCount > 0) {
          details += ` (all ${directCount} direct test access)`;
        }
        let statusMsg = `${details}.${skippedCount ? ` ${skippedCount} skipped.` : ''}`;
        if (failedCount > 0) {
          statusMsg += ` ${failedCount} failed.`;
        }
        setMessage(statusMsg);
        setBulkEmails([]);
        setBulkFileName('');
        refreshFirstPage();
      } else {
        setErrorMessage(result.message || result.error || 'Unable to bulk onboard candidates.');
      }
    } catch (error) {
      setErrorMessage('A network error occurred.');
      console.error('Bulk candidate onboarding error:', error);
    } finally {
      setIsBulkSubmitting(false);
    }
  };

  const downloadCandidateLogsCSV = async () => {
    try {
      const params = new URLSearchParams();
      if (appliedSearchQuery.trim()) params.set('search_query', appliedSearchQuery.trim());
      if (appliedEmployeeFilter) params.set('employee_id', appliedEmployeeFilter);
      if (appliedProgrammeFilter) params.set('programme_id', appliedProgrammeFilter);
      if (appliedProjectFilter) params.set('project_id', appliedProjectFilter);
      if (appliedStatusFilter !== 'all') params.set('registration_completed', String(appliedStatusFilter === 'completed'));
      if (appliedMailStatusFilter !== 'all') params.set('registration_mail_sent_status', String(appliedMailStatusFilter === 'sent'));

      const url = `/api/onboarding/candidate/logs/export-csv?${params.toString()}`;

      const res = await fetch(url, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (res.status === 401) {
        onLogout?.();
        return;
      }
      if (!res.ok) {
        console.error('Download failed', await res.text());
        return;
      }
      const blob = await res.blob();
      const urlObj = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = urlObj;
      const cd = res.headers.get('Content-Disposition');
      const filename = cd && cd.includes('filename=') ? cd.split('filename=')[1].replace(/['"]/g, '') : 'candidate_logs_export.csv';
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(urlObj);
    } catch (err) {
      console.error('Download error', err);
    }
  };

  const handleDeleteCandidate = async () => {
    if (!candidateToDelete) return;

    if (deleteConfirmation.trim().toLowerCase() !== 'delete') {
      setDeleteError('Type "delete" to confirm.');
      return;
    }

    setIsDeleting(true);
    setDeleteError(null);

    try {
      let deleteUrl: string;
      if (deleteScope === 'project') {
        if (!candidateToDelete.programme_id || !candidateToDelete.project_id) {
          setDeleteError('This candidate record is not associated with a project.');
          setIsDeleting(false);
          return;
        }
        deleteUrl = `/api/onboarding/candidate/${candidateToDelete.cid}/programmes/${candidateToDelete.programme_id}/projects/${candidateToDelete.project_id}`;
      } else if (deleteScope === 'programme') {
        if (!candidateToDelete.programme_id) {
          setDeleteError('This candidate record is not associated with a programme.');
          setIsDeleting(false);
          return;
        }
        deleteUrl = `/api/onboarding/candidate/${candidateToDelete.cid}/programmes/${candidateToDelete.programme_id}`;
      } else {
        deleteUrl = `/api/onboarding/candidate/${candidateToDelete.cid}`;
      }

      const response = await fetch(deleteUrl, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (response.status === 401) {
        onLogout?.();
        return;
      }

      const result: ApiResponse<{
        deleted_assignments: number;
        deleted_tests: number;
        candidate_deleted: boolean;
      } | null> = await response.json();
      if (response.ok && result.success) {
        const scopeLabel =
          deleteScope === 'project'
            ? candidateToDelete.project || 'project'
            : deleteScope === 'programme'
              ? candidateToDelete.programme || 'programme'
              : 'the system';
        setMessage(`Candidate #${candidateToDelete.cid} removed from ${scopeLabel}.`);
        setCandidateToDelete(null);
        setDeleteConfirmation('');
        refreshFirstPage();
      } else {
        setDeleteError(result.message || result.error || 'Unable to remove candidate.');
      }
    } catch (error) {
      setDeleteError('A network error occurred.');
      console.error('Candidate delete error:', error);
    } finally {
      setIsDeleting(false);
    }
  };

  const openDeleteDialog = (candidate: CandidateLog) => {
    setCandidateToDelete(candidate);
    setDeleteScope(candidate.project_id ? 'project' : candidate.programme_id ? 'programme' : 'candidate');
    setDeleteConfirmation('');
    setDeleteError(null);
  };

  const closeDeleteDialog = () => {
    if (isDeleting) return;
    setCandidateToDelete(null);
    setDeleteScope('candidate');
    setDeleteConfirmation('');
    setDeleteError(null);
  };

  const openTransferDialog = (candidates: CandidateLog[]) => {
    setCandidatesToTransfer(candidates);
    setTargetEmployeeId('');
    setTransferError(null);
    setIsTransferModalOpen(true);
  };

  const closeTransferDialog = () => {
    if (isTransferring) return;
    setIsTransferModalOpen(false);
    setCandidatesToTransfer([]);
    setTargetEmployeeId('');
    setTransferError(null);
  };

  const toggleSelectAllTransfer = () => {
    const pageCids = Array.from(new Set(candidateLogs.map((c) => c.cid)));
    const allSelected = pageCids.length > 0 && pageCids.every((cid) => selectedTransferCids.includes(cid));
    if (allSelected) {
      setSelectedTransferCids((prev) => prev.filter((id) => !pageCids.includes(id)));
    } else {
      setSelectedTransferCids((prev) => Array.from(new Set([...prev, ...pageCids])));
    }
  };

  const toggleSelectTransferCid = (cid: number) => {
    setSelectedTransferCids((prev) =>
      prev.includes(cid) ? prev.filter((id) => id !== cid) : [...prev, cid]
    );
  };

  const handleConfirmTransfer = async () => {
    if (!targetEmployeeId) {
      setTransferError('Please select a target employee/TA.');
      return;
    }
    if (candidatesToTransfer.length === 0) return;

    setIsTransferring(true);
    setTransferError(null);

    try {
      const candidateIds = Array.from(new Set(candidatesToTransfer.map((c) => c.cid)));
      const response = await fetch('/api/onboarding/candidate/transfer', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          candidate_ids: candidateIds,
          target_employee_id: Number(targetEmployeeId),
        }),
      });

      const result = await response.json();
      if (response.ok && result.success) {
        closeTransferDialog();
        setSelectedTransferCids([]);
        setMessage(result.message || `Successfully transferred ${candidateIds.length} candidate(s).`);
        await fetchCandidateLogs();
      } else {
        setTransferError(result.message || result.error || 'Failed to transfer candidates.');
      }
    } catch {
      setTransferError('Network error while transferring candidates.');
    } finally {
      setIsTransferring(false);
    }
  };

  const bulkAvailableProjects = useMemo(() => {
    if (!bulkProgId) return [];
    const prog = filterOptions.programmes.find((p) => p.id === Number(bulkProgId));
    return prog ? prog.projects : [];
  }, [bulkProgId, filterOptions.programmes]);

  const fetchBulkTransferPreview = async (
    sourceId: number | '',
    progId: number | '',
    projId: number | ''
  ) => {
    if (!sourceId) {
      setBulkPreviewData(null);
      return;
    }
    setBulkPreviewLoading(true);
    setBulkFilterError(null);
    try {
      const params = new URLSearchParams();
      params.set('source_employee_id', String(sourceId));
      if (progId) params.set('programme_id', String(progId));
      if (projId) params.set('project_id', String(projId));

      const res = await fetch(`/api/onboarding/candidate/transfer-preview?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setBulkPreviewData(data.data);
      } else {
        setBulkPreviewData(null);
        setBulkFilterError(data.message || data.error || 'Failed to fetch candidate preview.');
      }
    } catch {
      setBulkPreviewData(null);
      setBulkFilterError('Network error while fetching candidate count.');
    } finally {
      setBulkPreviewLoading(false);
    }
  };

  const openBulkFilterTransferModal = () => {
    const defaultSource = appliedEmployeeFilter ? Number(appliedEmployeeFilter) : (user?.id || '');
    const defaultProg = appliedProgrammeFilter ? Number(appliedProgrammeFilter) : '';
    const defaultProj = appliedProjectFilter ? Number(appliedProjectFilter) : '';

    setBulkSourceEmpId(defaultSource);
    setBulkTargetEmpId('');
    setBulkProgId(defaultProg);
    setBulkProjId(defaultProj);
    setBulkFilterError(null);
    setIsBulkFilterModalOpen(true);

    if (defaultSource) {
      void fetchBulkTransferPreview(defaultSource, defaultProg, defaultProj);
    } else {
      setBulkPreviewData(null);
    }
  };

  const closeBulkFilterTransferModal = () => {
    if (isBulkFilterSubmitting) return;
    setIsBulkFilterModalOpen(false);
    setBulkPreviewData(null);
    setBulkFilterError(null);
  };

  const handleConfirmBulkFilterTransfer = async () => {
    if (!bulkSourceEmpId) {
      setBulkFilterError('Please select the employee who originally onboarded the candidates.');
      return;
    }
    if (!bulkTargetEmpId) {
      setBulkFilterError('Please select the target TA/employee to transfer to.');
      return;
    }
    if (bulkSourceEmpId === bulkTargetEmpId) {
      setBulkFilterError('Source and target employees must be different.');
      return;
    }

    setIsBulkFilterSubmitting(true);
    setBulkFilterError(null);

    try {
      const res = await fetch('/api/onboarding/candidate/transfer-by-filter', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          source_employee_id: Number(bulkSourceEmpId),
          target_employee_id: Number(bulkTargetEmpId),
          programme_id: bulkProgId ? Number(bulkProgId) : null,
          project_id: bulkProjId ? Number(bulkProjId) : null,
        }),
      });

      const result = await res.json();
      if (res.ok && result.success) {
        closeBulkFilterTransferModal();
        setMessage(result.message || 'Candidates successfully transferred.');
        await fetchCandidateLogs();
      } else {
        setBulkFilterError(result.message || result.error || 'Failed to transfer candidates.');
      }
    } catch {
      setBulkFilterError('Network error while processing transfer.');
    } finally {
      setIsBulkFilterSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="card-surface overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-[#E5E9F0]">
          <div>
            <h2 className="font-heading text-base font-semibold text-[#0B1F3A]">Candidate onboarding logs</h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {totalCandidates} candidate{totalCandidates === 1 ? '' : 's'} total
            </p>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {/* Deployment Verification Test Button */}
            <button
              type="button"
              onClick={() => alert('VERIFICATION SUCCESS: Frontend is running code build v1.1!')}
              className="btn-ghost !py-1.5 !px-2.5 !text-xs text-slate-500 border border-[#E5E9F0]"
              title="Click to verify deployment build version v1.1"
            >
              v1.1
            </button>
            <button
              onClick={openQueuedModal}
              className="btn-secondary !py-1.5 !px-3 !text-xs border-amber-200 bg-amber-50/70 text-amber-800 hover:bg-amber-100/70"
              title="Review list of queued emails before sending"
            >
              <Mail size={14} className="text-amber-600" />
              Queued Emails
            </button>
            {canFilterByEmployee && (
              <button
                type="button"
                onClick={openBulkFilterTransferModal}
                className="btn-secondary !py-1.5 !px-3 !text-xs"
                title="Bulk transfer candidates by uploader & project"
              >
                <ArrowRightLeft size={14} />
                Bulk Transfer
              </button>
            )}
            <button
              onClick={downloadCandidateLogsCSV}
              className="btn-secondary !py-1.5 !px-3 !text-xs"
            >
              <Download size={14} />
              Export list
            </button>
            <button
              onClick={openCreatePanel}
              className="btn-primary !py-1.5 !px-3.5 !text-xs"
            >
              <Plus size={15} />
              Add candidate
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-3 px-6 py-3.5 bg-[#F8FAFC] border-b border-[#E5E9F0] items-end">
          <div className="search relative flex-1 min-w-[220px]">
            <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  applyFilters();
                }
              }}
              placeholder="Search email, name or contact"
              className="input pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm w-full bg-white focus:outline-none focus:border-blue-500 transition-colors"
            />
          </div>

          {canFilterByEmployee && (
            <div className="field max-w-[180px] flex-1">
              <label className="label text-xs font-semibold text-slate-600 mb-1 block">Created By</label>
              <select
                value={employeeFilter}
                onChange={(event) => setEmployeeFilter(event.target.value)}
                className="select px-3 py-2 border border-slate-300 rounded-lg text-sm w-full bg-white focus:outline-none focus:border-blue-500"
              >
                <option value="">All TAs</option>
                {filterOptions.employees.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="field max-w-[180px] flex-1">
            <label className="label text-xs font-semibold text-slate-600 mb-1 block">Programme</label>
            <select
              value={programmeFilter}
              onChange={(event) => {
                setProgrammeFilter(event.target.value);
                setProjectFilter('');
              }}
              className="select px-3 py-2 border border-slate-300 rounded-lg text-sm w-full bg-white focus:outline-none focus:border-blue-500"
            >
              <option value="">All Programmes</option>
              {filterOptions.programmes.map((option) => (
                <option key={option.id} value={option.id}>
                  {formatLabel(option.name)}
                </option>
              ))}
            </select>
          </div>

          <div className="field max-w-[180px] flex-1">
            <label className="label text-xs font-semibold text-slate-600 mb-1 block">Project</label>
            <select
              value={projectFilter}
              onChange={(event) => setProjectFilter(event.target.value)}
              className="select px-3 py-2 border border-slate-300 rounded-lg text-sm w-full bg-white focus:outline-none focus:border-blue-500"
            >
              <option value="">All Projects</option>
              {filterProjectOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {formatLabel(option.name)}
                </option>
              ))}
            </select>
          </div>

          <div className="field max-w-[180px] flex-1">
            <label className="label text-xs font-semibold text-slate-600 mb-1 block">Registration</label>
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
              className="select px-3 py-2 border border-slate-300 rounded-lg text-sm w-full bg-white focus:outline-none focus:border-blue-500"
            >
              <option value="all">Any Status</option>
              <option value="completed">Registered</option>
              <option value="pending">Pending</option>
            </select>
          </div>

          <div className="field max-w-[180px] flex-1">
            <label className="label text-xs font-semibold text-slate-600 mb-1 block">Email Status</label>
            <select
              value={mailStatusFilter}
              onChange={(event) => setMailStatusFilter(event.target.value as MailStatusFilter)}
              className="select px-3 py-2 border border-slate-300 rounded-lg text-sm w-full bg-white focus:outline-none focus:border-blue-500"
            >
              <option value="all">Any Email Status</option>
              <option value="sent">Sent</option>
              <option value="queued">Queued</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={applyFilters}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
            >
              Apply
            </button>
            <button
              type="button"
              onClick={resetFilters}
              className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold rounded-lg transition-colors cursor-pointer"
            >
              Clear
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          {isLoadingLogs && candidateLogs.length === 0 ? (
            <div role="status" aria-label="Loading candidate logs">
              <TableSkeleton rows={6}>
                <div className="flex gap-6 px-6 py-1 items-center">
                  <Skeleton className="w-10 h-10 rounded-full" />
                  <Skeleton className="w-24 h-4" />
                  <Skeleton className="w-48 h-4" />
                  <Skeleton className="w-28 h-4" />
                  <Skeleton className="w-24 h-4" />
                  <Skeleton className="w-20 h-4" />
                </div>
              </TableSkeleton>
            </div>
          ) : logsError && candidateLogs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 gap-3 text-rose-500">
              <AlertCircle size={32} />
              <p className="text-sm font-semibold">{logsError}</p>
              <button
                onClick={fetchCandidateLogs}
                className="text-xs bg-slate-100 hover:bg-slate-200 text-slate-600 px-3 py-1.5 rounded-md border border-slate-200 transition-colors mt-2"
              >
                Try Again
              </button>
            </div>
          ) : candidateLogs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-slate-400 gap-3">
              <HelpCircle size={40} className="text-slate-300" />
              <p className="text-sm">No candidates match these filters.</p>
            </div>
          ) : (
            <>
              {logsError && (
                <div className="flex items-center justify-between px-6 py-2.5 bg-rose-50 border-b border-rose-200 text-rose-700 text-xs font-medium">
                  <span className="inline-flex items-center gap-2">
                    <AlertCircle size={14} />
                    {logsError}
                  </span>
                  <button
                    type="button"
                    onClick={fetchCandidateLogs}
                    className="px-2.5 py-1 rounded-md bg-white border border-rose-200 text-rose-700 hover:bg-rose-100 transition-colors cursor-pointer"
                  >
                    Try Again
                  </button>
                </div>
              )}
              {canFilterByEmployee && selectedTransferCids.length > 0 && (
                <div className="flex items-center justify-between px-6 py-3 bg-blue-50/90 border-b border-blue-200 text-blue-900 text-xs font-medium">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-full bg-blue-600 text-white font-semibold text-[11px]">
                      {selectedTransferCids.length}
                    </span>
                    <span>candidate{selectedTransferCids.length > 1 ? 's' : ''} selected</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const selected = candidateLogs.filter((c) => selectedTransferCids.includes(c.cid));
                        openTransferDialog(selected);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white font-semibold text-xs hover:bg-blue-700 transition shadow-xs cursor-pointer"
                    >
                      <ArrowRightLeft size={13} />
                      Transfer Selected to TA
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedTransferCids([])}
                      className="px-2.5 py-1.5 rounded-lg border border-blue-200 text-blue-700 font-semibold text-xs hover:bg-blue-100 transition cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              )}
              <table className="w-full min-w-[1440px] text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 text-slate-500 text-xs font-semibold uppercase tracking-wider border-b border-slate-200 whitespace-nowrap">
                    {canFilterByEmployee && (
                      <th scope="col" className="w-10 px-4 py-4 text-center">
                        <input
                          type="checkbox"
                          checked={
                            candidateLogs.length > 0 &&
                            candidateLogs.every((c) => selectedTransferCids.includes(c.cid))
                          }
                          onChange={toggleSelectAllTransfer}
                          className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                          title="Select all on this page"
                        />
                      </th>
                    )}
                    <th scope="col" className="px-6 py-4">Photo</th>
                    <th scope="col" className="px-6 py-4">Candidate</th>
                    {canFilterByEmployee && <th scope="col" className="px-6 py-4">Created By</th>}
                    <th scope="col" className="px-6 py-4">Programme / Project</th>
                    <th scope="col" className="px-6 py-4">Invite Type</th>
                    <th scope="col" className="px-6 py-4">Registration</th>
                    <th scope="col" className="px-6 py-4">Reg. Mail</th>
                    <th scope="col" className="px-6 py-4">Test Mail</th>
                    <th scope="col" className="px-6 py-4">Test Link Sent</th>
                    <th scope="col" className="px-6 py-4">Test Completed</th>
                    <th scope="col" className="px-6 py-4">Created</th>
                    <th scope="col" className="px-6 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className={`divide-y divide-slate-100 text-sm transition-opacity duration-150 ${isLoadingLogs ? 'opacity-60 pointer-events-none' : ''}`}>
                  {candidateLogs.map((candidate, idx) => {
                    const nameStr = [candidate.first_name, candidate.last_name].filter(Boolean).join(' ');
                    return (
                      <tr
                        key={`${page}-${candidate.cid}-${candidate.assignment_id || idx}`}
                        className="stagger-item hover:bg-blue-50/50 transition-colors whitespace-nowrap"
                        style={{ ['--stagger-i' as string]: idx }}
                      >
                        {canFilterByEmployee && (
                          <td className="w-10 px-4 py-4 text-center">
                            <input
                              type="checkbox"
                              checked={selectedTransferCids.includes(candidate.cid)}
                              onChange={() => toggleSelectTransferCid(candidate.cid)}
                              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                            />
                          </td>
                        )}
                        <td className="px-6 py-4">
                          <button
                            type="button"
                            onClick={() => setSelectedCandidate(candidate)}
                            className="flex items-center justify-center cursor-pointer transition-transform hover:scale-105 focus:outline-none"
                            title="View candidate profile"
                          >
                            {candidate.candidate_photo ? (
                              <img
                                src={resolveMediaUrl(candidate.candidate_photo) || ''}
                                alt={nameStr || candidate.candidate_email}
                                className="w-10 h-10 rounded-full object-cover border border-slate-200 shadow-xs"
                                onError={(e) => {
                                  e.currentTarget.style.display = 'none';
                                  if (e.currentTarget.nextElementSibling) {
                                    (e.currentTarget.nextElementSibling as HTMLElement).style.display = 'flex';
                                  }
                                }}
                              />
                            ) : null}
                            <div
                              className={`w-10 h-10 rounded-full bg-slate-100 text-slate-600 font-bold flex items-center justify-center text-xs font-heading border border-slate-200 shadow-xs hover:bg-blue-50 hover:text-blue-600 hover:border-blue-200 transition-colors ${candidate.candidate_photo ? 'hidden' : ''}`}
                            >
                              {(candidate.first_name?.[0] || candidate.candidate_email?.[0] || '?').toUpperCase()}
                            </div>
                          </button>
                        </td>

                        <td className="px-6 py-4">
                          <div className="cell-strong font-heading text-slate-900">
                            {nameStr || <span className="text-slate-400 font-normal">Not registered yet</span>}
                          </div>
                          <div className="cell-sub mono text-slate-400">{candidate.candidate_email}</div>
                          {candidate.contact_number && (
                            <div className="cell-sub text-slate-500 text-xs">{candidate.contact_number}</div>
                          )}
                        </td>

                        {canFilterByEmployee && (
                          <td className="px-6 py-4">
                            <div className="font-semibold text-slate-800">{candidate.employee_name || '-'}</div>
                            <div className="cell-sub mono text-slate-400">{candidate.employee_email || '-'}</div>
                          </td>
                        )}

                        <td className="px-6 py-4">
                          <div className="font-semibold text-slate-800">{formatLabel(candidate.programme)}</div>
                          <div className="text-slate-400 text-xs font-mono">{formatLabel(candidate.project)}</div>
                        </td>

                        <td className="px-6 py-4">
                          <span className={`chip ${candidate.invitation_type === 'DIRECT_TEST_ACCESS' ? 'chip-cyan' : 'chip-blue'}`}>
                            {candidate.invitation_type === 'DIRECT_TEST_ACCESS' ? 'Direct Test' : 'Registration'}
                          </span>
                        </td>

                        <td className="px-6 py-4">
                          <span className={`chip ${candidate.registration_completed ? 'chip-green' : 'chip-amber'}`}>
                            <span className="dot" />
                            {candidate.registration_completed ? 'Registered' : 'Pending'}
                          </span>
                        </td>

                        <td className="px-6 py-4">
                          <span className={`chip ${candidate.registration_mail_sent_status ? 'chip-blue' : 'chip-grey'}`}>
                            {candidate.registration_mail_sent_status ? 'Sent' : 'Queued'}
                          </span>
                        </td>

                        <td className="px-6 py-4">
                          <span className={`chip ${candidate.test_mail_sent_status ? 'chip-green' : 'chip-grey'}`}>
                            {candidate.test_mail_sent_status ? 'Sent' : 'Not Sent'}
                          </span>
                        </td>

                        <td className="px-6 py-4 text-slate-500 text-xs font-medium">
                          {candidate.test_link_sent_at ? formatDate(candidate.test_link_sent_at) : '-'}
                        </td>

                        <td className="px-6 py-4 text-slate-500 text-xs font-medium">
                          {candidate.test_completion_at ? formatDate(candidate.test_completion_at) : '-'}
                        </td>

                        <td className="px-6 py-4 text-slate-500 text-xs font-medium">
                          {formatDate(candidate.created_at)}
                        </td>

                        <td className="px-6 py-4 text-right">
                          <div className="inline-flex items-center gap-1.5 justify-end">
                            {canFilterByEmployee && (
                              <button
                                type="button"
                                onClick={() => openTransferDialog([candidate])}
                                className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-blue-600 hover:border-blue-200 hover:bg-blue-50 transition-colors cursor-pointer"
                                title="Transfer candidate to another TA"
                                aria-label={`Transfer ${nameStr || candidate.candidate_email}`}
                              >
                                <ArrowRightLeft size={14} />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openDeleteDialog(candidate)}
                              className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 transition-colors cursor-pointer"
                              title="Remove candidate"
                              aria-label={`Remove ${nameStr || candidate.candidate_email}`}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </>
          )}
        </div>

        <Pagination
          currentPage={page}
          pageSize={pageSize}
          totalItems={totalLogRows}
          totalPages={totalPages}
          onPageChange={setPage}
          onPageSizeChange={(newSize) => {
            setPage(1);
            setPageSize(newSize);
          }}
          isLoading={isLoadingLogs}
          itemLabel="records"
        />
      </section>

      {isPanelOpen && (
        <div className="fixed inset-0 z-[60] overflow-hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 overflow-hidden">
            <div
              className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm transition-opacity"
              onClick={closeCreatePanel}
            />
            <div className="pointer-events-none fixed inset-y-0 right-0 flex max-w-full pl-10">
              <div className="pointer-events-auto w-screen max-w-lg slide-panel">
                <div className="flex h-full flex-col bg-white shadow-xl">
                  <div className="flex items-start justify-between border-b border-slate-200 px-6 py-5 bg-white">
                    <div>
                      <h2 className="text-base font-bold font-heading text-slate-900">Add candidate</h2>
                      <p className="text-xs text-slate-500 mt-0.5">Send registration or assessment invite.</p>
                    </div>
                    <button
                      type="button"
                      className="w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-500 hover:text-slate-700 flex items-center justify-center transition-colors cursor-pointer"
                      onClick={closeCreatePanel}
                    >
                      <span className="sr-only">Close panel</span>
                      <X size={18} />
                    </button>
                  </div>

                  <div className="flex-1 overflow-y-auto px-6 py-6">
                    <div className="mb-6 grid grid-cols-3 rounded-xl border border-slate-200 bg-slate-50 p-1">
                      <button
                        type="button"
                        onClick={() => setCreateMode('single')}
                        className={`rounded-lg px-3 py-2 text-xs font-bold transition-colors ${createMode === 'single' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
                      >
                        Single
                      </button>
                      <button
                        type="button"
                        onClick={() => setCreateMode('ta')}
                        className={`rounded-lg px-3 py-2 text-xs font-bold transition-colors ${createMode === 'ta' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
                      >
                        TA Register
                      </button>
                      <button
                        type="button"
                        onClick={() => setCreateMode('bulk')}
                        className={`rounded-lg px-3 py-2 text-xs font-bold transition-colors ${createMode === 'bulk' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
                      >
                        Bulk
                      </button>
                    </div>

                    <div className="space-y-5">
                      {createMode === 'single' && (
                        <form onSubmit={handleSubmit} className="space-y-5">
                          <div>
                            <label htmlFor="candidate-email" className="block text-xs font-semibold text-slate-600 mb-1">Candidate Email</label>
                            <input
                              id="candidate-email"
                              type="email"
                              value={formData.candidate_email}
                              onChange={(event) => updateField('candidate_email', event.target.value)}
                              disabled={isSubmitting}
                              required
                              className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-500 transition-colors"
                            />
                          </div>

                          <div className="grid gap-4 sm:grid-cols-2">
                            <div>
                              <label htmlFor="candidate-programme" className="block text-xs font-semibold text-slate-600 mb-1">Programme</label>
                              <select
                                id="candidate-programme"
                                value={formData.programme_id}
                                onChange={(event) => {
                                  const programmeId = event.target.value;
                                  const prog = filterOptions.programmes.find(p => String(p.id) === programmeId);
                                  const nextProject = prog?.projects?.[0];
                                  setFormData((current) => ({
                                    ...current,
                                    programme_id: programmeId,
                                    project_id: String(nextProject?.id || ''),
                                  }));
                                }}
                                disabled={isSubmitting}
                                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-500 transition-colors"
                              >
                                {filterOptions.programmes.map((option) => (
                                  <option key={option.id} value={option.id}>{formatLabel(option.name)}</option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label htmlFor="candidate-project" className="block text-xs font-semibold text-slate-600 mb-1">Project</label>
                              <select
                                id="candidate-project"
                                value={formData.project_id}
                                onChange={(event) => updateField('project_id', event.target.value)}
                                disabled={isSubmitting}
                                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-500 transition-colors"
                              >
                                {createProjectOptions.length === 0 ? (
                                  <option value="">No project available</option>
                                ) : (
                                  createProjectOptions.map((option) => (
                                    <option key={option.id} value={option.id}>{formatLabel(option.name)}</option>
                                  ))
                                )}
                              </select>
                            </div>
                          </div>

                          <button
                            type="submit"
                            disabled={isSubmitting}
                            className="w-full inline-flex items-center justify-center rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-600/20 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer disabled:opacity-50 transition-all"
                          >
                            {isSubmitting ? (
                              <>
                                <Loader2 className="animate-spin mr-2" size={16} />
                                Creating...
                              </>
                            ) : 'Create Candidate'}
                          </button>
                        </form>
                      )}

                      {createMode === 'ta' && (
                        <form onSubmit={handleTaRegisterSubmit} className="space-y-5">
                          <div className="grid gap-4 sm:grid-cols-2">
                            <div>
                              <label htmlFor="ta-first-name" className="block text-xs font-semibold text-slate-600 mb-1">First Name</label>
                              <input
                                id="ta-first-name"
                                type="text"
                                value={formData.first_name}
                                onChange={(event) => updateField('first_name', event.target.value)}
                                disabled={isSubmitting}
                                required
                                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-500 transition-colors"
                              />
                            </div>
                            <div>
                              <label htmlFor="ta-last-name" className="block text-xs font-semibold text-slate-600 mb-1">Last Name</label>
                              <input
                                id="ta-last-name"
                                type="text"
                                value={formData.last_name}
                                onChange={(event) => updateField('last_name', event.target.value)}
                                disabled={isSubmitting}
                                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-500 transition-colors"
                              />
                            </div>
                          </div>

                          <div>
                            <label htmlFor="ta-candidate-email" className="block text-xs font-semibold text-slate-600 mb-1">Candidate Email</label>
                            <input
                              id="ta-candidate-email"
                              type="email"
                              value={formData.candidate_email}
                              onChange={(event) => updateField('candidate_email', event.target.value)}
                              disabled={isSubmitting}
                              required
                              className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-500 transition-colors"
                            />
                          </div>

                          <div>
                            <label htmlFor="ta-contact-number" className="block text-xs font-semibold text-slate-600 mb-1">Contact Number</label>
                            <input
                              id="ta-contact-number"
                              type="tel"
                              value={formData.contact_number}
                              onChange={(event) => updateField('contact_number', event.target.value.replace(/\D/g, '').slice(0, 10))}
                              disabled={isSubmitting}
                              required
                              maxLength={10}
                              inputMode="numeric"
                              className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-500 transition-colors"
                            />
                          </div>

                          <div className="grid gap-4 sm:grid-cols-2">
                            <div>
                              <label htmlFor="ta-candidate-programme" className="block text-xs font-semibold text-slate-600 mb-1">Programme</label>
                              <select
                                id="ta-candidate-programme"
                                value={formData.programme_id}
                                onChange={(event) => {
                                  const programmeId = event.target.value;
                                  const prog = filterOptions.programmes.find(p => String(p.id) === programmeId);
                                  const nextProject = prog?.projects?.[0];
                                  setFormData((current) => ({
                                    ...current,
                                    programme_id: programmeId,
                                    project_id: String(nextProject?.id || ''),
                                  }));
                                }}
                                disabled={isSubmitting}
                                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-500 transition-colors"
                              >
                                {filterOptions.programmes.map((option) => (
                                  <option key={option.id} value={option.id}>{formatLabel(option.name)}</option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label htmlFor="ta-candidate-project" className="block text-xs font-semibold text-slate-600 mb-1">Project</label>
                              <select
                                id="ta-candidate-project"
                                value={formData.project_id}
                                onChange={(event) => updateField('project_id', event.target.value)}
                                disabled={isSubmitting}
                                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-500 transition-colors"
                              >
                                {createProjectOptions.map((option) => (
                                  <option key={option.id} value={option.id}>{formatLabel(option.name)}</option>
                                ))}
                              </select>
                            </div>
                          </div>

                          <button
                            type="submit"
                            disabled={isSubmitting}
                            className="w-full inline-flex items-center justify-center rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-600/20 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer disabled:opacity-50 transition-all"
                          >
                            {isSubmitting ? (
                              <>
                                <Loader2 className="animate-spin mr-2" size={16} />
                                Registering...
                              </>
                            ) : 'Register Candidate'}
                          </button>
                        </form>
                      )}

                      {createMode === 'bulk' && (
                        <div className="space-y-5">
                          <div className="grid gap-4 sm:grid-cols-2">
                            <div>
                              <label htmlFor="bulk-programme" className="block text-xs font-semibold text-slate-600 mb-1">Programme</label>
                              <select
                                id="bulk-programme"
                                value={formData.programme_id}
                                onChange={(event) => {
                                  const programmeId = event.target.value;
                                  const prog = filterOptions.programmes.find(p => String(p.id) === programmeId);
                                  const nextProject = prog?.projects?.[0];
                                  setFormData((current) => ({
                                    ...current,
                                    programme_id: programmeId,
                                    project_id: String(nextProject?.id || ''),
                                  }));
                                }}
                                disabled={isBulkSubmitting}
                                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-500 transition-colors"
                              >
                                {filterOptions.programmes.map((option) => (
                                  <option key={option.id} value={option.id}>{formatLabel(option.name)}</option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label htmlFor="bulk-project" className="block text-xs font-semibold text-slate-600 mb-1">Project</label>
                              <select
                                id="bulk-project"
                                value={formData.project_id}
                                onChange={(event) => updateField('project_id', event.target.value)}
                                disabled={isBulkSubmitting}
                                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-500 transition-colors"
                              >
                                {createProjectOptions.length === 0 ? (
                                  <option value="">No project available</option>
                                ) : (
                                  createProjectOptions.map((option) => (
                                    <option key={option.id} value={option.id}>{formatLabel(option.name)}</option>
                                  ))
                                )}
                              </select>
                            </div>
                          </div>

                          <label className="block rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-5 cursor-pointer hover:bg-slate-100/70 transition-colors">
                            <span className="flex items-center gap-3 text-xs font-semibold text-slate-700">
                              <FileSpreadsheet size={20} className="text-blue-600" />
                              {bulkFileName || 'Upload Excel or CSV'}
                            </span>
                            <input
                              type="file"
                              accept=".xlsx,.xls,.csv"
                              onChange={handleBulkFileChange}
                              disabled={isBulkSubmitting}
                              className="sr-only"
                            />
                          </label>

                          <div className="flex gap-3">
                            <button
                              type="button"
                              onClick={downloadTemplate}
                              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 transition-colors cursor-pointer"
                            >
                              <Download size={15} />
                              Template
                            </button>
                            <button
                              type="button"
                              onClick={handleBulkSubmit}
                              disabled={isBulkSubmitting || bulkEmails.length === 0}
                              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2 text-xs font-bold text-white shadow-md shadow-blue-600/20 hover:bg-blue-700 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 transition-all"
                            >
                              {isBulkSubmitting ? <Loader2 className="animate-spin" size={15} /> : <Upload size={15} />}
                              Send{bulkEmails.length ? ` (${bulkEmails.length})` : ''}
                            </button>
                          </div>
                        </div>
                      )}

                      {message && (
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-700 flex items-start gap-2">
                          <CheckCircle2 size={16} className="mt-0.5 flex-shrink-0" />
                          <span>{message}</span>
                        </div>
                      )}

                      {errorMessage && (
                        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 flex items-start gap-2">
                          <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
                          <span>{errorMessage}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <Modal
        open={Boolean(candidateToDelete)}
        onClose={closeDeleteDialog}
        title="Remove candidate participation"
        maxWidth="max-w-md"
      >
        {candidateToDelete && (
          <div className="space-y-5">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-rose-50 text-rose-600">
                <AlertCircle size={20} />
              </span>
              <div>
                <p className="text-sm font-semibold text-slate-800">
                  Remove{' '}
                  <span className="font-heading">
                    {[candidateToDelete.first_name, candidateToDelete.last_name].filter(Boolean).join(' ') ||
                      candidateToDelete.candidate_email}
                  </span>
                  ?
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  This permanently removes the candidate and every record belonging to them (test,
                  answers, violations, photo, resume) from the system. This cannot be undone.
                </p>
              </div>
            </div>

            <div>
              <label htmlFor="delete-scope" className="block text-xs font-semibold text-slate-600 mb-1">
                Remove from
              </label>
              <select
                id="delete-scope"
                value={deleteScope}
                onChange={(event) => {
                  const scope = event.target.value;
                  if (scope === 'project' || scope === 'programme' || scope === 'candidate') {
                    setDeleteScope(scope);
                  }
                  setDeleteError(null);
                }}
                disabled={isDeleting}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-rose-500 transition-colors"
              >
                {candidateToDelete.project_id !== null && candidateToDelete.project_id !== undefined && (
                  <option value="project">
                    This project{candidateToDelete.project ? `: ${candidateToDelete.project}` : ''}
                  </option>
                )}
                {candidateToDelete.programme_id !== null && candidateToDelete.programme_id !== undefined && (
                  <option value="programme">
                    This programme{candidateToDelete.programme ? `: ${candidateToDelete.programme}` : ''}
                  </option>
                )}
                <option value="candidate">Entire candidate and all their data</option>
              </select>
              <p className="mt-2 text-xs leading-relaxed text-slate-500">
                {deleteScope === 'project'
                  ? 'Removes this project assignment, test, answers, violations, and video. Keeps the candidate profile and their other projects.'
                  : deleteScope === 'programme'
                    ? 'Removes this programme assignment and all its project tests. Keeps the candidate if they still have participation elsewhere.'
                    : 'Permanently removes the candidate, all programme/project records, photo, and resume.'}
                {' '}This cannot be undone.
              </p>
            </div>

            <div>
              <label htmlFor="delete-confirm" className="block text-xs font-semibold text-slate-600 mb-1">
                Type <span className="font-mono text-rose-600">delete</span> to confirm
              </label>
              <input
                id="delete-confirm"
                type="text"
                value={deleteConfirmation}
                onChange={(event) => setDeleteConfirmation(event.target.value)}
                disabled={isDeleting}
                placeholder="delete"
                autoFocus
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-rose-500 transition-colors"
              />
            </div>

            {deleteError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 flex items-start gap-2">
                <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
                <span>{deleteError}</span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={closeDeleteDialog}
                disabled={isDeleting}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteCandidate}
                disabled={isDeleting || deleteConfirmation.trim().toLowerCase() !== 'delete'}
                className="inline-flex items-center gap-2 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold rounded-lg shadow-md shadow-rose-600/20 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isDeleting ? <Loader2 className="animate-spin" size={15} /> : <Trash2 size={15} />}
                {isDeleting ? 'Removing...' : deleteScope === 'candidate' ? 'Delete forever' : 'Remove'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Transfer candidate ownership modal */}
      <Modal
        open={isTransferModalOpen}
        onClose={closeTransferDialog}
        title="Transfer Candidate Ownership"
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-blue-50 text-blue-600">
              <ArrowRightLeft size={20} />
            </span>
            <div>
              <p className="text-sm font-semibold text-slate-800">
                Transfer {candidatesToTransfer.length} candidate{candidatesToTransfer.length > 1 ? 's' : ''}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Reassign ownership of candidate records and assignments so the recipient TA can view and manage them.
              </p>
            </div>
          </div>

          {candidatesToTransfer.length > 0 && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 max-h-36 overflow-y-auto space-y-1.5 text-xs">
              {candidatesToTransfer.slice(0, 5).map((c) => (
                <div key={c.cid} className="flex justify-between items-center py-0.5">
                  <span className="font-medium text-slate-800 truncate mr-2">
                    {[c.first_name, c.last_name].filter(Boolean).join(' ') || c.candidate_email}
                  </span>
                  <span className="text-slate-400 font-mono text-[11px] shrink-0">{c.candidate_email}</span>
                </div>
              ))}
              {candidatesToTransfer.length > 5 && (
                <div className="text-slate-400 italic text-center pt-1 font-medium">
                  + {candidatesToTransfer.length - 5} more candidate(s)
                </div>
              )}
            </div>
          )}

          <div>
            <label htmlFor="target-ta-select" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Select Target Recruiter / TA <span className="text-rose-500">*</span>
            </label>
            <select
              id="target-ta-select"
              value={targetEmployeeId}
              onChange={(e) => setTargetEmployeeId(e.target.value ? Number(e.target.value) : '')}
              disabled={isTransferring}
              className="w-full text-xs rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="">-- Choose Recipient TA / Employee --</option>
              {filterOptions.employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name} {emp.role ? `(${emp.role.toUpperCase()})` : ''} — {emp.email || emp.username}
                </option>
              ))}
            </select>
          </div>

          {transferError && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
              <AlertCircle size={14} className="shrink-0" />
              <span>{transferError}</span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={closeTransferDialog}
              disabled={isTransferring}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmTransfer}
              disabled={isTransferring || !targetEmployeeId}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg shadow-sm transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isTransferring ? (
                <>
                  <Loader2 size={13} className="animate-spin" />
                  Transferring...
                </>
              ) : (
                <>
                  <ArrowRightLeft size={13} />
                  Confirm Transfer
                </>
              )}
            </button>
          </div>
        </div>
      </Modal>

      {/* Bulk transfer by filter modal */}
      <Modal
        open={isBulkFilterModalOpen}
        onClose={closeBulkFilterTransferModal}
        title="Bulk Transfer Candidates"
        maxWidth="max-w-lg"
      >
        <div className="space-y-4 text-xs">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-blue-50 text-blue-600">
              <ArrowRightLeft size={20} />
            </span>
            <div>
              <p className="text-sm font-semibold text-slate-800">
                Transfer candidates by uploader & project
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Quickly reassign all candidates uploaded by one person (e.g. an admin) for a specific project to another TA in bulk.
              </p>
            </div>
          </div>

          <div className="space-y-3 pt-1">
            {/* 1. Source Employee */}
            <div>
              <label htmlFor="bulk-source-emp" className="block font-semibold text-slate-700 mb-1">
                Uploaded By (Current Owner) <span className="text-rose-500">*</span>
              </label>
              <select
                id="bulk-source-emp"
                value={bulkSourceEmpId}
                onChange={(e) => {
                  const val = e.target.value ? Number(e.target.value) : '';
                  setBulkSourceEmpId(val);
                  void fetchBulkTransferPreview(val, bulkProgId, bulkProjId);
                }}
                disabled={isBulkFilterSubmitting}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option value="">-- Select Original Uploader --</option>
                {filterOptions.employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} {emp.role ? `(${emp.role.toUpperCase()})` : ''} — {emp.email || emp.username}
                  </option>
                ))}
              </select>
            </div>

            {/* 2. Programme & Project */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="bulk-prog" className="block font-semibold text-slate-700 mb-1">
                  Programme (Optional)
                </label>
                <select
                  id="bulk-prog"
                  value={bulkProgId}
                  onChange={(e) => {
                    const val = e.target.value ? Number(e.target.value) : '';
                    setBulkProgId(val);
                    setBulkProjId('');
                    void fetchBulkTransferPreview(bulkSourceEmpId, val, '');
                  }}
                  disabled={isBulkFilterSubmitting}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                >
                  <option value="">All Programmes</option>
                  {filterOptions.programmes.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="bulk-proj" className="block font-semibold text-slate-700 mb-1">
                  Project (Optional)
                </label>
                <select
                  id="bulk-proj"
                  value={bulkProjId}
                  onChange={(e) => {
                    const val = e.target.value ? Number(e.target.value) : '';
                    setBulkProjId(val);
                    void fetchBulkTransferPreview(bulkSourceEmpId, bulkProgId, val);
                  }}
                  disabled={isBulkFilterSubmitting || !bulkProgId}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-400"
                >
                  <option value="">All Projects</option>
                  {bulkAvailableProjects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 3. Target Employee / TA */}
            <div>
              <label htmlFor="bulk-target-emp" className="block font-semibold text-slate-700 mb-1">
                Transfer To (New Owner / TA) <span className="text-rose-500">*</span>
              </label>
              <select
                id="bulk-target-emp"
                value={bulkTargetEmpId}
                onChange={(e) => setBulkTargetEmpId(e.target.value ? Number(e.target.value) : '')}
                disabled={isBulkFilterSubmitting}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option value="">-- Select Recipient TA / Employee --</option>
                {filterOptions.employees
                  .filter((emp) => emp.id !== bulkSourceEmpId)
                  .map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} {emp.role ? `(${emp.role.toUpperCase()})` : ''} — {emp.email || emp.username}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          {/* Live Preview of Matching Candidates */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            {bulkPreviewLoading ? (
              <div className="flex items-center justify-center py-2 text-slate-500 gap-2">
                <Loader2 size={15} className="animate-spin text-blue-600" />
                <span>Scanning for matching candidates...</span>
              </div>
            ) : !bulkSourceEmpId ? (
              <p className="text-slate-400 italic text-center py-1">
                Select the original uploader above to preview matching candidates.
              </p>
            ) : bulkPreviewData ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800">
                    Matching Candidates:
                  </span>
                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold ${
                    bulkPreviewData.candidate_count > 0 ? 'bg-blue-100 text-blue-800' : 'bg-slate-200 text-slate-600'
                  }`}>
                    {bulkPreviewData.candidate_count} candidate{bulkPreviewData.candidate_count === 1 ? '' : 's'}
                  </span>
                </div>

                {bulkPreviewData.sample.length > 0 && (
                  <div className="pt-1.5 border-t border-slate-200 space-y-1 max-h-28 overflow-y-auto">
                    {bulkPreviewData.sample.slice(0, 5).map((s, idx) => (
                      <div key={idx} className="flex justify-between items-center text-[11px] text-slate-600">
                        <span className="truncate mr-2 font-medium">{s.name || s.email}</span>
                        <span className="text-slate-400 font-mono shrink-0">{s.email}</span>
                      </div>
                    ))}
                    {bulkPreviewData.candidate_count > 5 && (
                      <p className="text-slate-400 italic text-center pt-0.5 text-[10.5px]">
                        + {bulkPreviewData.candidate_count - 5} more candidate(s)
                      </p>
                    )}
                  </div>
                )}
                {bulkPreviewData.candidate_count === 0 && (
                  <p className="text-amber-600 font-medium text-center py-1">
                    No candidates found matching this criteria.
                  </p>
                )}
              </div>
            ) : null}
          </div>

          {bulkFilterError && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2">
              <AlertCircle size={14} className="shrink-0" />
              <span>{bulkFilterError}</span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={closeBulkFilterTransferModal}
              disabled={isBulkFilterSubmitting}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmBulkFilterTransfer}
              disabled={
                isBulkFilterSubmitting ||
                !bulkSourceEmpId ||
                !bulkTargetEmpId ||
                !bulkPreviewData ||
                bulkPreviewData.candidate_count === 0
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg shadow-sm transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isBulkFilterSubmitting ? (
                <>
                  <Loader2 size={13} className="animate-spin" />
                  Transferring...
                </>
              ) : (
                <>
                  <ArrowRightLeft size={13} />
                  Transfer {bulkPreviewData?.candidate_count ? `${bulkPreviewData.candidate_count} ` : ''}Candidates
                </>
              )}
            </button>
          </div>
        </div>
      </Modal>

      <CandidateProfileView
        key={selectedCandidate?.cid ?? 'none'}
        candidate={selectedCandidate}
        open={Boolean(selectedCandidate)}
        onClose={() => setSelectedCandidate(null)}
      />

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
