import { useState, useEffect, useCallback, useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { QuestionTable, EmployeeTable, TableSkeleton } from '../tables';
import { Skeleton, Pagination, DEFAULT_PAGE_SIZE } from '../ui';
import type { DecodedToken, Question, Employee } from '../../types';
import { CandidateOnboardingForm, TaOverview } from '../onboarding';
import { EmployeeOnboardingForm } from '../EmployeeOnboardingForm';
import { AnswerVerification } from '../verification';
import { Sidebar } from './Sidebar';
import { ProfileTab } from './tabs/ProfileTab';
import { SettingsTab } from './tabs/SettingsTab';
import { ResultsTab } from './tabs/ResultsTab';
import { FlaggedCandidatesTab } from './tabs/FlaggedCandidatesTab';
import { ProgramsTab } from './tabs/ProgramsTab';
import type { TabType, DashboardProps } from './types';
import {
  LayoutDashboard,
  Plus,
  Loader2,
  AlertCircle,
  HelpCircle,
  CheckCircle2,
  Trash2,
  Menu,
  X,
  Eye,
  EyeOff,
  Download,
  Upload,
  FileSpreadsheet,
  Search
} from 'lucide-react';

const TAB_STORAGE_KEY = 'employee_active_tab';

const getDefaultTab = (user: DecodedToken): TabType =>
  user.department === 'ta' ? 'overview' : 'dashboard';

const isTabAllowed = (tab: TabType, user: DecodedToken): boolean => {
  switch (tab) {
    case 'overview':
      return user.department === 'ta';
    case 'dashboard':
      return user.department !== 'ta' && (user.role === 'admin' || user.department === 'qa');
    case 'verification':
      return user.department === 'qa';
    case 'programs':
      return user.department === 'qa' && user.role === 'admin';
    case 'candidates':
      return user.department !== 'qa';
    case 'employees':
      return ['admin', 'manager', 'lead'].includes(user.role || '');
    case 'results':
      return user.department === 'ta';
    case 'flagged':
      return user.department === 'ta';
    case 'profile':
    case 'settings':
      return true;
    default:
      return false;
  }
};

const readStoredTab = (user: DecodedToken): TabType => {
  const stored = sessionStorage.getItem(TAB_STORAGE_KEY) as TabType | null;
  if (stored && isTabAllowed(stored, user)) return stored;
  return getDefaultTab(user);
};

export const Dashboard: React.FC<DashboardProps> = ({ user, token, onLogout }) => {
  const [activeTab, setActiveTab] = useState<TabType>(() => readStoredTab(user));
  const [addCandidateSignal, setAddCandidateSignal] = useState(0);
  const isQaAdmin = user.department === 'qa' && user.role === 'admin';

  const navigateTo = (tab: TabType) => {
    setActiveTab(tab);
    if (tab !== 'candidates') {
      setAddCandidateSignal(0);
    }
  };

  const refreshDropdownOptions = async () => {
    localStorage.removeItem('dropdownOptions');
    localStorage.removeItem('empDepartmentDetails');
    
    try {
      const response = await fetch('/api/admin/dropdown-options', {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          accept: 'application/json',
        },
      });
      if (response.status === 401) {
        onLogout();
        return;
      }
      const data = await response.json();
      if (data.success && data.data) {
        setDropdownOptions(data.data);
        localStorage.setItem('dropdownOptions', JSON.stringify(data.data));
      }
    } catch (err) {
      console.error('Failed to fetch dropdown options', err);
    }
    
    try {
      const response = await fetch('/api/auth/department-details', {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      if (data.success && data.data) {
        setEmpDepartmentDetails(data.data);
        localStorage.setItem('empDepartmentDetails', JSON.stringify(data.data));
      }
    } catch (err) {
      console.error(err);
    }
  };

  const isAdmin = user.role === 'admin';
  const isManager = user.role === 'manager';
  const isQaDepartment = user.department !== 'ta' && (isAdmin || user.department === 'qa');
  const isTaDepartment = user.department === 'ta';

  useEffect(() => {
    sessionStorage.setItem(TAB_STORAGE_KEY, activeTab);
  }, [activeTab]);

  const [questions, setQuestions] = useState<Question[]>([]);
  const [isLoadingQuestions, setIsLoadingQuestions] = useState(false);
  const [errorQuestions, setErrorQuestions] = useState<string | null>(null);

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(DEFAULT_PAGE_SIZE);
  const [totalQuestions, setTotalQuestions] = useState(0);
  const [employeePage, setEmployeePage] = useState(1);
  const [employeeLimit, setEmployeeLimit] = useState(DEFAULT_PAGE_SIZE);
  const [totalEmployees, setTotalEmployees] = useState(0);
  const [empSearch, setEmpSearch] = useState('');
  const [empFilterRole, setEmpFilterRole] = useState<number | ''>('');
  const [empFilterProgramme, setEmpFilterProgramme] = useState<number | ''>('');
  const [empFilterProject, setEmpFilterProject] = useState<number | ''>('');
  const [empDepartmentDetails, setEmpDepartmentDetails] = useState<any>(null);

  const [qFilterDifficulty, setQFilterDifficulty] = useState<string>('');
  const [qFilterType, setQFilterType] = useState<string>('');
  const [qFilterProgramme, setQFilterProgramme] = useState<number | ''>('');
  const [qFilterProject, setQFilterProject] = useState<number | ''>('');
  const [qFilterCategory, setQFilterCategory] = useState<string>('');

  const fetchQuestions = async (overrideParams?: any) => {
    setIsLoadingQuestions(true);
    setErrorQuestions(null);

    try {
      const currentDifficulty = overrideParams && overrideParams.hasOwnProperty('difficulty') ? overrideParams.difficulty : qFilterDifficulty;
      const currentType = overrideParams && overrideParams.hasOwnProperty('type') ? overrideParams.type : qFilterType;
      const currentProg = overrideParams && overrideParams.hasOwnProperty('prog') ? overrideParams.prog : qFilterProgramme;
      const currentProj = overrideParams && overrideParams.hasOwnProperty('proj') ? overrideParams.proj : qFilterProject;
      const currentCat = overrideParams && overrideParams.hasOwnProperty('cat') ? overrideParams.cat : qFilterCategory;
      const currentPage = overrideParams && overrideParams.hasOwnProperty('page') ? overrideParams.page : page;

      const skip = (currentPage - 1) * limit;
      let url = `/api/admin/questions?skip=${skip}&limit=${limit}`;
      if (currentDifficulty) url += `&difficulty_level=${currentDifficulty}`;
      if (currentType) url += `&question_type=${currentType}`;
      if (currentProg) url += `&programme_id=${currentProg}`;
      if (currentProj) url += `&project_id=${currentProj}`;
      if (currentCat) url += `&question_category=${currentCat}`;

      const response = await fetch(url, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          accept: 'application/json',
        },
      });
      if (response.status === 401) {
        onLogout();
        return;
      }
      const data = await response.json();
      if (data.success && data.data) {
        if (Array.isArray(data.data)) {
          setQuestions(data.data);
          setTotalQuestions(data.data.length);
        } else if (data.data.items && Array.isArray(data.data.items)) {
          setQuestions(data.data.items);
          setTotalQuestions(typeof data.data.total === 'number' ? data.data.total : data.data.items.length);
        } else {
          setQuestions([]);
          setTotalQuestions(0);
        }
      } else {
        setErrorQuestions(data.message || 'Failed to load question bank.');
      }
    } catch (err) {
      setErrorQuestions('Error connecting to server.');
      console.error('Failed to fetch questions', err);
    } finally {
      setIsLoadingQuestions(false);
    }
  }

  const [dropdownOptions, setDropdownOptions] = useState<{
    programmes: { id: number; name: string; projects: { id: number; name: string; categories?: string[] }[] }[];
    question_types: string[];
    question_catagories: string[];
    difficulty_levels: string[];
  } | null>(null);

  const [isCustomCategory, setIsCustomCategory] = useState(false);
  const [customCategory, setCustomCategory] = useState('');

  const loadDropdownOptions = useCallback(async (bypassCache = false) => {
    if (!token) return;
    if (!bypassCache) {
      const cached = localStorage.getItem('dropdownOptions');
      if (cached) {
        try {
          const parsed = JSON.parse(cached);
          if (parsed.programmes && parsed.question_types && parsed.question_catagories && parsed.difficulty_levels) {
            setDropdownOptions(parsed);
            return;
          }
        } catch {
          // ignore parsing error
        }
        localStorage.removeItem('dropdownOptions');
      }
    }
    try {
      const response = await fetch('/api/admin/dropdown-options', {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          accept: 'application/json',
        },
      });
      if (response.status === 401) {
        onLogout();
        return;
      }
      const data = await response.json();
      if (data.success && data.data) {
        setDropdownOptions(data.data);
        localStorage.setItem('dropdownOptions', JSON.stringify(data.data));
      }
    } catch (err) {
      console.error('Failed to fetch dropdown options', err);
    }
  }, [token, onLogout]);

  useEffect(() => {
    loadDropdownOptions();
  }, [loadDropdownOptions]);

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [showDetails, setShowDetails] = useState(false); // toggle extra columns
  const [isEditMode, setIsEditMode] = useState(false);
  const [editingQuestionId, setEditingQuestionId] = useState<number | null>(null);
  const [isAddingQuestion, setIsAddingQuestion] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  // New fields for category and difficulty (used in add/edit)
  const [category, setCategory] = useState<string>('');
  const [difficulty, setDifficulty] = useState<string>('');

  const [questionStatement, setQuestionStatement] = useState('');
  const [questionUrl, setQuestionUrl] = useState('');
  const [programme, setProgramme] = useState<number | ''>('');
  const [project, setProject] = useState<number | ''>('');
  const [questionType, setQuestionType] = useState<string>('');
  const [correctAnswer, setCorrectAnswer] = useState('');
  const [options, setOptions] = useState<string[]>(['', '']);
  const [marks, setMarks] = useState<number>(1);

  // State variables for bulk question upload
  const [questionCreateMode, setQuestionCreateMode] = useState<'single' | 'bulk'>('single');
  const [bulkQuestions, setBulkQuestions] = useState<any[]>([]);
  const [bulkQuestionsFileName, setBulkQuestionsFileName] = useState('');
  const [bulkQuestionsMessage, setBulkQuestionsMessage] = useState<string | null>(null);



  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [isLoadingEmployees, setIsLoadingEmployees] = useState(false);
  const [errorEmployees, setErrorEmployees] = useState<string | null>(null);
  const [isAddEmployeeOpen, setIsAddEmployeeOpen] = useState(false);

  const downloadBlob = async (url: string, filePrefix: string) => {
    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (res.status === 401) {
        onLogout();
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
      
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      a.download = `${filePrefix}_${timestamp}.csv`;
      
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(urlObj);
    } catch (err) {
      console.error('Download error', err);
    }
  };

  const downloadQuestionsCSV = () => {
    let url = '/api/admin/questions/export-csv';
    const params = new URLSearchParams();
    if (qFilterDifficulty) params.append('difficulty_level', qFilterDifficulty);
    if (qFilterType) params.append('question_type', qFilterType);
    if (qFilterProgramme) params.append('programme_id', qFilterProgramme.toString());
    if (qFilterProject) params.append('project_id', qFilterProject.toString());
    if (qFilterCategory) params.append('question_category', qFilterCategory);
    
    if (params.toString()) {
      url += '?' + params.toString();
    }
    downloadBlob(url, 'question_bank');
  };

  const downloadEmployeesCSV = () => {
    let url = '/api/auth/employees/export-csv';
    const params = new URLSearchParams();
    if (empSearch) params.append('search', empSearch);
    if (empFilterRole) params.append('role_id', empFilterRole.toString());
    if (empFilterProgramme) params.append('programme_id', empFilterProgramme.toString());
    if (empFilterProject) params.append('project_id', empFilterProject.toString());
    if (params.toString()) {
      url += '?' + params.toString();
    }
    downloadBlob(url, 'employee');
  };
  useEffect(() => {
    if (dropdownOptions) {
      if (!programme && dropdownOptions.programmes.length > 0) {
        setProgramme(dropdownOptions.programmes[0].id);
      }
      if (!project && dropdownOptions.programmes.length > 0) {
        const currentProgId = programme || dropdownOptions.programmes[0]?.id;
        if (currentProgId) {
          const prog = dropdownOptions.programmes.find(p => p.id === currentProgId);
          const progProjects = prog?.projects || [];
          if (progProjects.length > 0) {
            setProject(progProjects[0].id);
          }
        }
      }
      if (!questionType && dropdownOptions.question_types && dropdownOptions.question_types.length > 0) {
        setQuestionType(dropdownOptions.question_types[0]);
      }
      if (!category && dropdownOptions.question_catagories && dropdownOptions.question_catagories.length > 0) {
        setCategory(dropdownOptions.question_catagories[0]);
      }
      if (!difficulty && dropdownOptions.difficulty_levels && dropdownOptions.difficulty_levels.length > 0) {
        setDifficulty(dropdownOptions.difficulty_levels[0]);
      }
    }
  }, [dropdownOptions]);

  const projectCategories = useMemo(() => {
    if (project && dropdownOptions?.programmes) {
      const proj = dropdownOptions.programmes.flatMap(p => p.projects).find(pr => pr.id === project);
      if (proj?.categories && proj.categories.length > 0) {
        return proj.categories;
      }
    }
    return dropdownOptions?.question_catagories || [];
  }, [project, dropdownOptions]);

  const filterCategories = useMemo(() => {
    if (qFilterProject && dropdownOptions?.programmes) {
      const proj = dropdownOptions.programmes.flatMap(p => p.projects).find(pr => pr.id === Number(qFilterProject));
      if (proj?.categories && proj.categories.length > 0) {
        return proj.categories;
      }
    }
    return dropdownOptions?.question_catagories || [];
  }, [qFilterProject, dropdownOptions]);

  useEffect(() => {
    if (activeTab === 'dashboard' && isQaDepartment) {
      fetchQuestions();
    }
  }, [activeTab, limit]);

  // If user is in 'ta' department, ensure Question Bank is never visible
  useEffect(() => {
    if (user.department === 'ta' && activeTab === 'dashboard') {
      setActiveTab('overview');
    }
  }, [user.department, activeTab]);

  // Keep correctAnswer in sync when working with objective questions
  useEffect(() => {
    if (questionType !== 'objective') return;
    const validOptions = options.map(o => o.trim()).filter(o => o !== '');
    if (validOptions.length === 0) return;
    // If current correctAnswer is empty or not one of the options (and not in edit mode), set a default
    if ((!correctAnswer || correctAnswer.trim() === '') || (!validOptions.includes(correctAnswer.trim()) && !isEditMode)) {
      setCorrectAnswer(validOptions[0]);
    }
  }, [options, questionType, correctAnswer, isEditMode]);

  useEffect(() => {
    if (activeTab === 'employees' && !empDepartmentDetails) {
      const loadDeptDetails = async () => {
        try {
          const cached = localStorage.getItem('empDepartmentDetails');
          if (cached) {
            setEmpDepartmentDetails(JSON.parse(cached));
          }
          const response = await fetch('/api/auth/department-details', {
            headers: { Authorization: `Bearer ${token}` }
          });
          const data = await response.json();
          if (data.success && data.data) {
            setEmpDepartmentDetails(data.data);
            localStorage.setItem('empDepartmentDetails', JSON.stringify(data.data));
          }
        } catch (err) {
          console.error(err);
        }
      };
      loadDeptDetails();
    }
  }, [activeTab, token]);

  const fetchEmployees = async (overrideParams?: any) => {
    setIsLoadingEmployees(true);
    setErrorEmployees(null);
    try {
      const currentSearch = overrideParams && overrideParams.hasOwnProperty('search') ? overrideParams.search : empSearch;
      const currentRole = overrideParams && overrideParams.hasOwnProperty('role') ? overrideParams.role : empFilterRole;
      const currentProg = overrideParams && overrideParams.hasOwnProperty('prog') ? overrideParams.prog : empFilterProgramme;
      const currentProj = overrideParams && overrideParams.hasOwnProperty('proj') ? overrideParams.proj : empFilterProject;
      const currentPage = overrideParams && overrideParams.hasOwnProperty('page') ? overrideParams.page : employeePage;

      const skip = (currentPage - 1) * employeeLimit;
      let url = `/api/auth/employees?skip=${skip}&limit=${employeeLimit}`;
      if (currentSearch) url += `&search=${encodeURIComponent(currentSearch)}`;
      if (currentRole) url += `&role_id=${currentRole}`;
      if (currentProg) url += `&programme_id=${currentProg}`;
      if (currentProj) url += `&project_id=${currentProj}`;
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          accept: 'application/json',
        },
      });
      if (response.status === 401) {
        onLogout();
        return;
      }
      const data = await response.json();
      if (data.success && data.data) {
        const resp = data.data;
        if (Array.isArray(resp)) {
          setEmployees(resp as Employee[]);
          setTotalEmployees(resp.length);
        } else if (resp.employees && Array.isArray(resp.employees)) {
          setEmployees(resp.employees as Employee[]);
          setTotalEmployees(typeof resp.total === 'number' ? resp.total : resp.employees.length);
        } else {
          setErrorEmployees('No employees found in response.');
        }
      } else if (data.success && data.data && Array.isArray(data.data)) {
        // fallback if backend returns array directly
        setEmployees(data.data);
        setTotalEmployees(data.data.length);
      } else {
        setErrorEmployees(data.message || 'Failed to load employees.');
      }
    } catch (err) {
      setErrorEmployees('Error connecting to server.');
      console.error('Failed to fetch employees', err);
    } finally {
      setIsLoadingEmployees(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'employees') fetchEmployees();
  }, [activeTab, employeeLimit]);

  const handleAddOption = () => {
    setOptions([...options, '']);
  };

  const handleRemoveOption = (index: number) => {
    if (options.length <= 2) return;
    const newOptions = [...options];
    newOptions.splice(index, 1);
    setOptions(newOptions);
  };

  const handleOptionChange = (index: number, value: string) => {
    const newOptions = [...options];
    newOptions[index] = value;
    setOptions(newOptions);
  };

  const handleAddClick = () => {
    setAddError(null);

    setIsEditMode(false);
    setEditingQuestionId(null);

    setQuestionStatement('');
    setQuestionUrl('');
    setQuestionCreateMode('single');
    setBulkQuestions([]);
    setBulkQuestionsFileName('');
    setBulkQuestionsMessage(null);
    setIsCustomCategory(false);
    setCustomCategory('');

    // Since backend already filters dropdowns
    // first available values are correct for current user

    const defaultProg =
      dropdownOptions?.programmes?.[0]?.id || '';

    const defaultProject =
      defaultProg && dropdownOptions?.programmes
        ? dropdownOptions.programmes.find(p => p.id === defaultProg)?.projects?.[0]?.id || ''
        : '';

    setProgramme(defaultProg);
    setProject(defaultProject);

    setQuestionType(
      dropdownOptions?.question_types?.[0] || ''
    );

    setOptions(['', '']);

    setCorrectAnswer('');

    const targetProjObj = dropdownOptions?.programmes?.flatMap(p => p.projects).find(pr => pr.id === defaultProject);
    const initialCat = targetProjObj?.categories?.[0] || dropdownOptions?.question_catagories?.[0] || '';

    setCategory(initialCat);

    setDifficulty(
      dropdownOptions?.difficulty_levels?.[0] || ''
    );

    setIsAddModalOpen(true);
  };

  const handleEditClick = (question: Question) => {
    setIsEditMode(true);
    setEditingQuestionId(question.id);
    setQuestionCreateMode('single');
    setIsCustomCategory(false);
    setCustomCategory('');
    // Populate all fields for edit mode
    setCategory(question.question_category || '');
    setDifficulty(question.difficulty_level);
    setQuestionStatement(question.question);
    setQuestionUrl(question.question_url);
    setProgramme(question.programme_id);
    setProject(question.project_id);
    setQuestionType(question.question_type);
    setOptions(question.options && question.options.length > 0 ? question.options : ['', '']);
    setCorrectAnswer(question.correct_answer || '');
    setMarks(question.marks ?? 1);
    setIsAddModalOpen(true);
  };

  const handleToggleActive = async (id: number) => {
    try {
      const response = await fetch(`/api/admin/questions/toggle-active/${id}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          accept: 'application/json',
        },
      });
      if (response.status === 401) {
        onLogout();
        return;
      }
      const data = await response.json();
      if (data.success) {
        fetchQuestions();
      }
    } catch (err) {
      console.error('Toggle active error', err);
    }
  };

  const SPREADSHEET_ERROR_STRINGS: Record<number, string> = {
    0x00: '#NULL!',
    0x07: '#DIV/0!',
    0x0F: '#VALUE!',
    0x17: '#REF!',
    0x1D: '#NAME?',
    0x24: '#NUM!',
    0x2A: '#N/A',
    0x2B: '#GETTING_DATA',
    0xFF: '#WTF?',
  };

  const normalizeSpreadsheetWorksheet = (worksheet: any): void => {
    if (!worksheet || typeof worksheet !== 'object') return;

    const normalizeCell = (cell: any) => {
      if (!cell || typeof cell !== 'object') return;
      if (cell.t === 'e') {
        let errVal = cell.w;
        if (!errVal && typeof cell.v === 'number' && cell.v in SPREADSHEET_ERROR_STRINGS) {
          errVal = SPREADSHEET_ERROR_STRINGS[cell.v];
        }
        if (!errVal && cell.v != null) {
          errVal = String(cell.v);
        }
        const finalVal = errVal || '';
        cell.t = 's';
        cell.v = finalVal;
        cell.w = finalVal;
      }
    };

    const denseData = worksheet['!data'];
    if (Array.isArray(denseData)) {
      for (const row of denseData) {
        if (Array.isArray(row)) {
          for (const cell of row) {
            normalizeCell(cell);
          }
        }
      }
    }

    for (const key of Object.keys(worksheet)) {
      if (key.startsWith('!')) continue;
      normalizeCell(worksheet[key]);
    }
  };

  const resolveCorrectAnswer = (
    finalOptions: string[],
    rawCorrect: string
  ): { resolvedCorrect?: string; error?: string } => {
    const trimmedCorrect = rawCorrect.trim();
    if (!trimmedCorrect) {
      return { error: 'Correct answer is required for objective questions.' };
    }

    // 1. Exact string match (case-sensitive, trimmed)
    const exactMatches = finalOptions.filter(o => o.trim() === trimmedCorrect);
    if (exactMatches.length === 1) {
      return { resolvedCorrect: exactMatches[0] };
    }
    if (exactMatches.length > 1) {
      return {
        error: `Correct answer "${rawCorrect}" is ambiguous — it matches multiple options (${exactMatches.join(', ')}). Please make the correct answer identical to one option.`,
      };
    }

    // 2. Case-insensitive and whitespace-normalized match
    const normalizeWhitespace = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
    const normAns = normalizeWhitespace(trimmedCorrect);
    const ciMatches = finalOptions.filter(o => normalizeWhitespace(o) === normAns);

    if (ciMatches.length === 1) {
      return { resolvedCorrect: ciMatches[0] };
    }
    if (ciMatches.length > 1) {
      return {
        error: `Correct answer "${rawCorrect}" is ambiguous — it matches multiple options (${ciMatches.join(', ')}). Please make the correct answer identical to one option.`,
      };
    }

    // 3. Positional option reference: e.g. "A", "B", "C", "D" or "Option A", "Option 1", "1", etc.
    const cleanRef = trimmedCorrect.toLowerCase().replace(/[\s_-]+/g, '');
    const refMatch = cleanRef.match(/^(?:option|opt)?([a-z])$|^(?:option|opt)?([0-9]+)$/);
    if (refMatch) {
      const letter = refMatch[1];
      const num = refMatch[2];
      let optIdx = -1;
      if (letter) {
        optIdx = letter.charCodeAt(0) - 97;
      } else if (num) {
        optIdx = parseInt(num, 10) - 1;
      }
      if (optIdx >= 0 && optIdx < finalOptions.length) {
        return { resolvedCorrect: finalOptions[optIdx] };
      }
    }

    // 4. No match found
    return {
      error: `Correct answer "${rawCorrect}" does not match any of the options provided (${finalOptions.join(', ')}).`,
    };
  };

  const handleSubmitQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!questionStatement.trim()) {
      setAddError('Question statement is required.');
      return;
    }
    if (questionType === 'objective' && !correctAnswer.trim()) {
      setAddError('Correct answer is required for objective questions.');
      return;
    }
    let finalOptions: string[] = [];
    let resolvedCorrectAnswer = correctAnswer.trim();
    if (questionType === 'objective') {
      const filteredOptions = options.map(o => o.trim()).filter(o => o !== '');
      if (filteredOptions.length < 2) {
        setAddError('Objective questions require at least 2 options.');
        return;
      }
      const matchResult = resolveCorrectAnswer(filteredOptions, correctAnswer);
      if (matchResult.error) {
        setAddError(matchResult.error);
        return;
      }
      finalOptions = filteredOptions;
      resolvedCorrectAnswer = matchResult.resolvedCorrect!;
    }
    const resolvedCategory = (isCustomCategory ? customCategory.trim() : category).toLowerCase().replace(/[\s-]+/g, '_');
    if (!resolvedCategory) {
      setAddError('Question category is required.');
      return;
    }

    setIsAddingQuestion(true);
    setAddError(null);
    const payloadData = {
      question: questionStatement.trim(),
      question_url: questionUrl.trim(),
      question_category: resolvedCategory,
      programme_id:
        programme === '' ? null : programme,
      project_id: project === '' ? null : project,
      question_type: questionType,
      options: finalOptions,
      correct_answer: resolvedCorrectAnswer,
      difficulty_level: difficulty,
      marks: marks || 1,
    };

    const payload = isEditMode ? payloadData : [payloadData];
    try {
      const url = isEditMode && editingQuestionId ? `/api/admin/questions/${editingQuestionId}` : '/api/admin/add-question';
      const method = isEditMode && editingQuestionId ? 'PUT' : 'POST';
      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          accept: 'application/json'
        },
        body: JSON.stringify(payload)
      });
      if (response.status === 401) {
        onLogout();
        return;
      }
      const data = await response.json();
      if (data.success) {
        setQuestionStatement('');
        setQuestionUrl('');
        setCorrectAnswer('');
        setOptions(['', '']);
        setCategory('');
        setIsCustomCategory(false);
        setCustomCategory('');
        setDifficulty('');
        setMarks(1);
        setIsAddModalOpen(false);
        setIsEditMode(false);
        setEditingQuestionId(null);
        fetchQuestions();
        loadDropdownOptions(true);
      } else {
        setAddError(data.message || 'Failed to submit question.');
      }
    } catch (err) {
      setAddError('Error connecting to server.');
      console.error(err);
    } finally {
      setIsAddingQuestion(false);
    }
  };

  const downloadQuestionTemplate = () => {
    import('xlsx').then((XLSX) => {
      const targetProj = dropdownOptions?.programmes?.flatMap(p => p.projects).find(pr => pr.id === project);
      const cats = targetProj?.categories && targetProj.categories.length > 0
        ? targetProj.categories
        : (dropdownOptions?.question_catagories || ['analytics_and_programming_logic']);
      const sampleCat1 = cats[0] || 'analytics_and_programming_logic';
      const sampleCat2 = cats[1] || cats[0] || 'programming_and_algorithm';
      const sampleCat3 = cats[2] || cats[0] || sampleCat1;

      const worksheet = XLSX.utils.json_to_sheet([
        {
          question_category: sampleCat1,
          question_text: 'What is the output of print(2 * 3 + 4)?',
          question_url: 'https://example.com/question-image.png',
          question_type: 'mcq',
          option_a: '10',
          option_b: '14',
          option_c: '24',
          option_d: '12',
          correct_answer: '10',
          difficulty_level: 'easy',
          marks: 2
        },
        {
          question_category: sampleCat2,
          question_text: 'Explain the difference between a list and a tuple in Python.',
          question_url: '',
          question_type: 'subjective',
          option_a: '',
          option_b: '',
          option_c: '',
          option_d: '',
          correct_answer: '',
          difficulty_level: 'medium',
          marks: 5
        },
        {
          question_category: sampleCat3,
          question_text: 'Which city is the capital of India?',
          question_url: '',
          question_type: 'mcq',
          option_a: 'New Delhi, India',
          option_b: 'Mumbai',
          option_c: 'Kolkata',
          option_d: 'Chennai',
          correct_answer: 'New Delhi, India',
          difficulty_level: 'easy',
          marks: 1
        }
      ]);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Questions');
      XLSX.writeFile(workbook, 'questions-bulk-upload-template.xlsx');
    });
  };

  const handleBulkFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    setAddError(null);
    setBulkQuestionsMessage(null);
    setBulkQuestions([]);
    setBulkQuestionsFileName('');

    if (!file) return;

    try {
      const XLSX = await import('xlsx');
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[firstSheetName];
      if (!worksheet) {
        setAddError('No worksheet found in the uploaded file.');
        return;
      }

      normalizeSpreadsheetWorksheet(worksheet);

      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
        defval: '',
        raw: false,
      });

      if (rows.length === 0) {
        setAddError('No rows found in the uploaded file.');
        return;
      }

      const parsed: any[] = [];
      const validationErrors: string[] = [];
      const newCategoriesDetected = new Set<string>();

      // Look up allowed categories for current project (fallback to global categories)
      const targetProj = dropdownOptions?.programmes?.flatMap(p => p.projects).find(pr => pr.id === project);
      const knownProjectCats = targetProj?.categories || dropdownOptions?.question_catagories || [];

      rows.forEach((row, idx) => {
        const categoryKey = Object.keys(row).find(k => ['question_category', 'category'].includes(k.trim().toLowerCase()));
        const textKey = Object.keys(row).find(k => ['question_text', 'question', 'question statement', 'statement', 'content'].includes(k.trim().toLowerCase()));
        const urlKey = Object.keys(row).find(k => ['question_url', 'url', 'image_url', 'image url', 'image reference'].includes(k.trim().toLowerCase()));
        const typeKey = Object.keys(row).find(k => ['question_type', 'type', 'question type'].includes(k.trim().toLowerCase()));
        const optionsKey = Object.keys(row).find(k => ['options', 'mcq_options', 'mcq options'].includes(k.trim().toLowerCase()));
        const correctKey = Object.keys(row).find(k => ['correct_answer', 'answer', 'correct answer', 'correct option'].includes(k.trim().toLowerCase()));
        const difficultyKey = Object.keys(row).find(k => ['difficulty_level', 'difficulty', 'difficulty level'].includes(k.trim().toLowerCase()));
        const marksKey = Object.keys(row).find(k => ['marks', 'max_marks', 'mark'].includes(k.trim().toLowerCase()));

        const rawCat = categoryKey ? String(row[categoryKey]).trim() : '';
        const rawText = textKey ? String(row[textKey]).trim() : '';
        const rawUrl = urlKey ? String(row[urlKey]).trim() : '';
        let rawType = typeKey ? String(row[typeKey]).trim().toLowerCase() : 'objective';
        if (rawType === 'mcq') {
          rawType = 'objective';
        }
        const rawOptions = optionsKey ? String(row[optionsKey]).trim() : '';
        let rawCorrect = correctKey ? String(row[correctKey]).trim() : '';
        const rawDifficulty = difficultyKey ? String(row[difficultyKey]).trim().toLowerCase() : 'easy';

        // Collect options from separate columns (option_a, option_b, option_c, option_d, etc.)
        const optionColsMap = new Map<number, string>();
        Object.keys(row).forEach(k => {
          const lowerKey = k.trim().toLowerCase();
          if (['options', 'mcq_options', 'mcq options'].includes(lowerKey)) {
            return;
          }
          const normalized = lowerKey.replace(/[\s_-]+/g, '');
          const match = normalized.match(/^(?:option|opt)([a-z])$|^(?:option|opt)([0-9]+)$/);
          if (match) {
            const letter = match[1];
            const num = match[2];
            let optIdx = 0;
            if (letter) {
              optIdx = letter.charCodeAt(0) - 97; // a -> 0
            } else if (num) {
              optIdx = parseInt(num, 10) - 1;
            }
            const val = String(row[k]).trim();
            if (val !== '' && !optionColsMap.has(optIdx)) {
              optionColsMap.set(optIdx, val);
            }
          }
        });

        const sortedOptionIndices = Array.from(optionColsMap.keys()).sort((a, b) => a - b);
        const hasOptionCols = sortedOptionIndices.length > 0;

        const rowNum = idx + 2;

        let rawMarks = 1;
        if (marksKey && String(row[marksKey]).trim() !== '') {
          rawMarks = Number(String(row[marksKey]).trim());
          if (isNaN(rawMarks) || rawMarks < 1) {
            validationErrors.push(`Row ${rowNum}: Marks must be a number of at least 1.`);
            return;
          }
          rawMarks = Math.floor(rawMarks);
        }

        const isBlankRow = !rawText && !rawUrl && !rawOptions && !rawCorrect && !rawCat && !hasOptionCols && (!marksKey || String(row[marksKey]).trim() === '');
        if (isBlankRow) {
          return;
        }

        if (!rawText) {
          validationErrors.push(`Row ${rowNum}: Question statement is required.`);
          return;
        }

        const catCleaned = rawCat.toLowerCase().replace(/[\s-]+/g, '_').trim();
        if (!catCleaned) {
          validationErrors.push(`Row ${rowNum}: Category is required.`);
          return;
        }

        const matchedCategory = knownProjectCats.find(
          c => c.toLowerCase() === catCleaned || c.toLowerCase().replace(/[\s-]+/g, '_') === catCleaned
        );
        const validCategory = matchedCategory || catCleaned;
        if (!matchedCategory) {
          newCategoriesDetected.add(catCleaned);
        }

        const validType = dropdownOptions?.question_types?.find(t => t.toLowerCase() === rawType) || 'objective';
        const validDifficulty = dropdownOptions?.difficulty_levels?.find(d => d.toLowerCase() === rawDifficulty) || 'easy';

        let finalOptions: string[] = [];
        if (validType === 'objective') {
          if (hasOptionCols) {
            // Prefer separate option columns (support commas inside option text)
            finalOptions = sortedOptionIndices.map(i => optionColsMap.get(i)!.trim()).filter(Boolean);
          } else if (rawOptions) {
            // Backward compatible: split comma/semicolon/pipe separated options
            finalOptions = rawOptions
              .split(/[,;|]/)
              .map(o => o.trim())
              .filter(Boolean);
          }
          if (finalOptions.length < 2) {
            validationErrors.push(`Row ${rowNum}: Objective questions must have at least 2 options. Use separate columns (Option A, Option B, Option C, Option D) or provide options in the "options" column.`);
            return;
          }
        }

        if (validType === 'objective') {
          const matchResult = resolveCorrectAnswer(finalOptions, rawCorrect);
          if (matchResult.error) {
            validationErrors.push(`Row ${rowNum}: ${matchResult.error}`);
            return;
          }
          rawCorrect = matchResult.resolvedCorrect!;
        }

        parsed.push({
          question: rawText,
          question_url: rawUrl,
          question_category: validCategory,
          question_type: validType,
          options: finalOptions,
          correct_answer: rawCorrect,
          difficulty_level: validDifficulty,
          marks: rawMarks,
        });
      });

      if (validationErrors.length > 0) {
        setAddError(validationErrors.slice(0, 5).join(' | ') + (validationErrors.length > 5 ? ` (+${validationErrors.length - 5} more)` : ''));
        return;
      }

      setBulkQuestions(parsed);
      setBulkQuestionsFileName(file.name);
      const newCatsList = Array.from(newCategoriesDetected);
      const newCatNotice = newCatsList.length > 0
        ? ` (${newCatsList.length} new category${newCatsList.length === 1 ? '' : 'ies'} detected: "${newCatsList.join(', ')}" — will be automatically added to project)`
        : '';
      setBulkQuestionsMessage(`${parsed.length} question${parsed.length === 1 ? '' : 's'} successfully parsed and ready for upload.${newCatNotice}`);
    } catch (error) {
      setAddError('Unable to read or parse the file.');
      console.error('Bulk questions parse error:', error);
    } finally {
      event.target.value = '';
    }
  };

  const handleBulkSubmitQuestions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bulkQuestions.length === 0) {
      setAddError('Please upload a spreadsheet first.');
      return;
    }

    setIsAddingQuestion(true);
    setAddError(null);

    const payload = bulkQuestions.map((q) => ({
      question: q.question,
      question_url: q.question_url,
      question_category: q.question_category,
      programme_id: programme === '' ? null : Number(programme),
      project_id: project === '' ? null : Number(project),
      question_type: q.question_type,
      options: q.options,
      correct_answer: q.correct_answer,
      difficulty_level: q.difficulty_level,
      marks: q.marks || 1,
    }));

    try {
      const response = await fetch('/api/admin/add-question', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          accept: 'application/json'
        },
        body: JSON.stringify(payload)
      });

      if (response.status === 401) {
        onLogout();
        return;
      }

      const data = await response.json();
      if (data.success) {
        setBulkQuestions([]);
        setBulkQuestionsFileName('');
        setBulkQuestionsMessage(null);
        setIsAddModalOpen(false);
        fetchQuestions();
        loadDropdownOptions(true);
      } else {
        setAddError(data.message || 'Failed to bulk upload questions.');
      }
    } catch (err) {
      setAddError('Error connecting to server.');
      console.error(err);
    } finally {
      setIsAddingQuestion(false);
    }
  };




  return (
    <div className="flex h-screen bg-[var(--canvas)] font-sans text-[#0B1F3A] overflow-hidden w-full">
      <Sidebar
        user={user}
        isSidebarOpen={isSidebarOpen}
        activeTab={activeTab}
        isAdmin={isAdmin}
        isQaDepartment={isQaDepartment}
        isTaDepartment={isTaDepartment}
        isQaAdmin={isQaAdmin}
        onClose={() => setIsSidebarOpen(false)}
        onNavigate={navigateTo}
        onLogout={onLogout}
      />

      <div className="flex flex-col flex-1 overflow-hidden min-w-0">
        <header className="flex items-center justify-between px-4 sm:px-6 py-3.5 bg-white border-b border-[#E5E9F0] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setIsSidebarOpen(true)}
              className="lg:hidden p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu size={20} />
            </button>
            <h1 className="text-lg font-semibold font-heading capitalize text-[#0B1F3A] tracking-tight truncate">
              {activeTab === 'dashboard'
                ? `${user.role || 'Employee'} Dashboard`
                : activeTab === 'overview'
                  ? 'Overview'
                  : activeTab === 'verification'
                    ? 'Answer Verification'
                    : activeTab === 'results'
                      ? 'Results'
                      : activeTab === 'flagged'
                        ? 'Flagged Candidates'
                        : activeTab === 'programs'
                          ? 'Programmes & Projects'
                          : activeTab}
            </h1>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="chip chip-blue font-mono font-semibold">
              {user.department?.toUpperCase()} DEPT
            </span>
            <span className="chip chip-grey capitalize hidden sm:inline-flex">
              {user.role}
            </span>
            <button
              type="button"
              onClick={() => alert('VERIFICATION SUCCESS: Latest build v2.0 is live!')}
              className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md border border-[#E5E9F0] bg-[#F8FAFC] hover:bg-slate-100 text-slate-500 cursor-pointer transition-colors"
              title="Deployment build test button v2.0"
            >
              v2.0
            </button>
          </div>
        </header>

        <main className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden p-4 sm:p-6">
          {/* Tab-content transition: remounts on tab switch for fade+rise.
              Opacity-only animation on purpose: a fill-mode transform
              animation here becomes a containing block for fixed children,
              which clips fixed slide-overs (e.g. Add candidate) to the tab
              content's height when it is shorter than the viewport. */}
          <div key={activeTab} className="animate-fade-in">
          {/* TAB: TA OVERVIEW */}
          {user.department === 'ta' && activeTab === 'overview' && (
            <TaOverview
              user={user}
              token={token}
              onLogout={onLogout}
              onAddCandidate={() => {
                setAddCandidateSignal((n) => n + 1);
                navigateTo('candidates');
              }}
              onNavigateTab={(tab) => {
                if (tab === 'candidates' || tab === 'verification') {
                  navigateTo(tab as any);
                }
              }}
            />
          )}

          {/* TAB: ANSWER VERIFICATION */}
          {isQaDepartment && activeTab === 'verification' && (
            <AnswerVerification
              user={user}
              token={token}
              onLogout={onLogout}
            />
          )}

          {activeTab === 'dashboard' && (
            <div className="space-y-6">
              {isQaDepartment ? (
                <>
                  <div className="card-surface overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-[#E5E9F0]">
                      <div>
                        <h2 className="font-heading font-semibold text-[#0B1F3A] text-base">Question Bank Management</h2>
                        <p className="text-xs text-slate-500 mt-0.5">Manage assessment questions, edit configuration, and input new criteria</p>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <button
                          onClick={downloadQuestionsCSV}
                          className="btn-secondary !py-2 !px-3.5 !text-xs"
                        >
                          <Download size={14} />
                          Download CSV
                        </button>
                        <button
                          onClick={handleAddClick}
                          className="btn-primary !py-2 !px-3.5 !text-xs"
                        >
                          <Plus size={15} />
                          Add Question
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 px-6 py-3.5 bg-[#F8FAFC] border-b border-[#E5E9F0]">
                      {dropdownOptions?.difficulty_levels && (
                        <select
                          className="input-base !w-auto min-w-[140px] !py-1.5 !text-xs"
                          value={qFilterDifficulty}
                          onChange={(e) => setQFilterDifficulty(e.target.value)}
                        >
                          <option value="">All Difficulties</option>
                          {dropdownOptions.difficulty_levels.map((d: string) => (
                            <option key={d} value={d}>{d}</option>
                          ))}
                        </select>
                      )}
                      {dropdownOptions?.question_types && (
                        <select
                          className="input-base !w-auto min-w-[130px] !py-1.5 !text-xs"
                          value={qFilterType}
                          onChange={(e) => setQFilterType(e.target.value)}
                        >
                          <option value="">All Types</option>
                          {dropdownOptions.question_types.map((t: string) => (
                            <option key={t} value={t}>{t}</option>
                          ))}
                        </select>
                      )}
                      {filterCategories && filterCategories.length > 0 && (
                        <select
                          className="input-base !w-auto min-w-[145px] !py-1.5 !text-xs"
                          value={qFilterCategory}
                          onChange={(e) => setQFilterCategory(e.target.value)}
                        >
                          <option value="">All Categories</option>
                          {filterCategories.map((c: string) => (
                            <option key={c} value={c}>{c}</option>
                          ))}
                        </select>
                      )}
                      {dropdownOptions?.programmes && (
                        <select
                          className="input-base !w-auto min-w-[155px] !py-1.5 !text-xs"
                          value={qFilterProgramme}
                          onChange={(e) => { 
                            const val = e.target.value ? Number(e.target.value) : ''; 
                            setQFilterProgramme(val); 
                            setQFilterProject('');
                          }}
                        >
                          <option value="">All Programmes</option>
                          {dropdownOptions.programmes.map((p: any) => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                          ))}
                        </select>
                      )}
                      {dropdownOptions?.programmes && qFilterProgramme && (
                        <select
                          className="input-base !w-auto min-w-[145px] !py-1.5 !text-xs"
                          value={qFilterProject}
                          onChange={(e) => setQFilterProject(e.target.value ? Number(e.target.value) : '')}
                        >
                          <option value="">All Projects</option>
                          {dropdownOptions.programmes.find(p => p.id === qFilterProgramme)?.projects.map((proj: any) => (
                            <option key={proj.id} value={proj.id}>{proj.name}</option>
                          ))}
                        </select>
                      )}
                      <div className="flex items-center gap-2 ml-auto">
                        <button
                          onClick={() => { setPage(1); fetchQuestions({ page: 1 }); }}
                          className="btn-primary !py-1.5 !px-3.5 !text-xs"
                        >
                          Apply Filters
                        </button>
                        <button
                          onClick={() => { 
                            setQFilterDifficulty(''); 
                            setQFilterType(''); 
                            setQFilterProgramme(''); 
                            setQFilterProject(''); 
                            setQFilterCategory(''); 
                            setPage(1); 
                            fetchQuestions({ difficulty: '', type: '', prog: '', proj: '', cat: '', page: 1 }); 
                          }}
                          className="btn-ghost !py-1.5 !px-3 !text-xs"
                        >
                          Clear
                        </button>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      {isLoadingQuestions && questions.length === 0 ? (
                        <div role="status" aria-label="Loading question bank">
                          <TableSkeleton rows={6}>
                            <div className="flex gap-6 px-6 py-1">
                              <Skeleton className="w-10 h-4" />
                              <Skeleton className="w-80 h-4" />
                              <Skeleton className="w-48 h-4" />
                              <Skeleton className="w-28 h-4" />
                              <Skeleton className="w-20 h-4" />
                              <Skeleton className="w-20 h-4" />
                            </div>
                          </TableSkeleton>
                        </div>
                      ) : errorQuestions && questions.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-16 gap-3 text-rose-500">
                          <AlertCircle size={32} />
                          <p className="text-sm font-semibold">{errorQuestions}</p>
                          <button
                            onClick={fetchQuestions}
                            className="text-xs bg-slate-100 hover:bg-slate-200 text-slate-600 px-3 py-1.5 rounded-md border border-slate-200 transition-colors mt-2"
                          >
                            Try Again
                          </button>
                        </div>
                      ) : questions.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-20 text-slate-400 gap-3">
                          <HelpCircle size={40} className="text-slate-300" />
                          <p className="text-sm">No questions found in this view.</p>
                        </div>
                      ) : (
                        <>
                          {errorQuestions && (
                            <div className="flex items-center justify-between px-6 py-2.5 bg-rose-50 border-b border-rose-200 text-rose-700 text-xs font-medium">
                              <span className="inline-flex items-center gap-2">
                                <AlertCircle size={14} />
                                {errorQuestions}
                              </span>
                              <button
                                type="button"
                                onClick={fetchQuestions}
                                className="px-2.5 py-1 rounded-md bg-white border border-rose-200 text-rose-700 hover:bg-rose-100 transition-colors cursor-pointer"
                              >
                                Try Again
                              </button>
                            </div>
                          )}
                          <div className="flex items-center gap-4 px-6 py-3 border-b border-slate-100 bg-slate-50/50">
                            <button
                              onClick={() => setShowDetails(!showDetails)}
                              className="flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 transition-colors"
                              title={showDetails ? 'Hide Details' : 'Show Details'}
                            >
                              {showDetails ? <EyeOff size={13} /> : <Eye size={13} />}
                              {showDetails ? 'Hide Details' : 'Show Details'}
                            </button>
                          </div>
                          <QuestionTable
                            questions={questions}
                            onEdit={handleEditClick}
                            onToggleActive={handleToggleActive}
                            showDetails={showDetails}
                            isLoading={isLoadingQuestions}
                          />
                        </>
                      )}
                    </div>

                    {/* Pagination Controls */}
                    <Pagination
                      currentPage={page}
                      pageSize={limit}
                      totalItems={totalQuestions}
                      onPageChange={(newPage) => {
                        setPage(newPage);
                        fetchQuestions({ page: newPage });
                      }}
                      onPageSizeChange={(newSize) => {
                        setPage(1);
                        setLimit(newSize);
                      }}
                      isLoading={isLoadingQuestions}
                      itemLabel="questions"
                    />
                  </div>
                </>
              ) : (
                /* Non-admin view of dashboard */
                <div className="bg-white p-10 rounded-xl border border-slate-200 shadow-sm text-center max-w-2xl mx-auto mt-10">
                  <div className="mx-auto h-16 w-16 bg-blue-50 text-blue-600 rounded-full flex items-center justify-center mb-6">
                    <LayoutDashboard size={32} />
                  </div>
                  <h2 className="text-2xl font-bold text-slate-800 mb-2">Welcome to Highspring Portal</h2>
                  <p className="text-slate-500 mb-6 leading-relaxed">
                    You have successfully signed in as <span className="font-semibold text-slate-800">{user.username}</span>. Currently, the question bank features and controls are restricted to administrators.
                  </p>
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 inline-flex items-center gap-3 text-slate-600 text-sm">
                    <span className="flex-shrink-0 inline-block w-2.5 h-2.5 rounded-full bg-slate-400" />
                    <span>Your current role status is: <strong>{user.role || 'employee'}</strong></span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: CANDIDATES */}
          {user.department !== 'qa' && activeTab === 'candidates' && (
            <CandidateOnboardingForm
              user={user}
              token={token}
              onLogout={onLogout}
              autoOpenSignal={addCandidateSignal}
            />
          )}

          {/* TAB: EMPLOYEE MANAGEMENT */}
          {activeTab === 'employees' && ['admin', 'manager', 'lead'].includes(user.role || '') && (
            <div className="space-y-6">
              <section className="card-surface overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-[#E5E9F0]">
                  <div>
                    <h2 className="font-heading text-base font-semibold text-[#0B1F3A]">Portal Access</h2>
                    <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                      {totalEmployees} {totalEmployees === 1 ? 'person' : 'people'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <button
                      onClick={downloadEmployeesCSV}
                      className="btn-secondary !py-2 !px-3.5 !text-xs"
                    >
                      <Download size={14} />
                      Export list
                    </button>
                    <button
                      onClick={() => setIsAddEmployeeOpen(true)}
                      className="btn-primary !py-2 !px-3.5 !text-xs"
                    >
                      <Plus size={15} />
                      Add employee
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-3 px-6 py-3.5 bg-[#F8FAFC] border-b border-[#E5E9F0] items-end">
                  <div className="relative flex-1 min-w-[220px]">
                    <Search className="absolute left-3 top-2.5 text-slate-400" size={15} />
                    <input
                      type="text"
                      placeholder="Search name or email"
                      className="input-base pl-9 !py-1.5 !text-xs"
                      value={empSearch}
                      onChange={(e) => setEmpSearch(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          setEmployeePage(1);
                          fetchEmployees({ page: 1 });
                        }
                      }}
                    />
                  </div>
                  {empDepartmentDetails?.roles && (
                    <div className="max-w-[180px] flex-1 min-w-[140px]">
                      <label className="text-[11px] font-semibold text-slate-500 mb-1 block">Role</label>
                      <select
                        className="input-base !py-1.5 !text-xs"
                        value={empFilterRole}
                        onChange={(e) => setEmpFilterRole(e.target.value ? Number(e.target.value) : '')}
                      >
                        <option value="">All Roles</option>
                        {empDepartmentDetails.roles.map((r: any) => (
                          <option key={r.id} value={r.id}>{r.name}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  {empDepartmentDetails?.programmes && empDepartmentDetails.programmes.length > 0 && (
                    <div className="max-w-[190px] flex-1 min-w-[150px]">
                      <label className="text-[11px] font-semibold text-slate-500 mb-1 block">Programme</label>
                      <select
                        className="input-base !py-1.5 !text-xs"
                        value={empFilterProgramme}
                        onChange={(e) => { setEmpFilterProgramme(e.target.value ? Number(e.target.value) : ''); setEmpFilterProject(''); }}
                      >
                        <option value="">All Programmes</option>
                        {empDepartmentDetails.programmes.map((p: any) => (
                          <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  {empDepartmentDetails?.programmes && empDepartmentDetails.programmes.length > 0 && (
                    <div className="max-w-[190px] flex-1 min-w-[150px]">
                      <label className="text-[11px] font-semibold text-slate-500 mb-1 block">Project</label>
                      <select
                        className="input-base !py-1.5 !text-xs"
                        value={empFilterProject}
                        onChange={(e) => setEmpFilterProject(e.target.value ? Number(e.target.value) : '')}
                      >
                        <option value="">All Projects</option>
                        {(empFilterProgramme
                          ? empDepartmentDetails.programmes.find((p: any) => p.id === empFilterProgramme)?.projects || []
                          : empDepartmentDetails.programmes.flatMap((p: any) => p.projects || [])
                        ).map((prj: any) => (
                          <option key={prj.id} value={prj.id}>{prj.name}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        setEmployeePage(1);
                        fetchEmployees({ page: 1 });
                      }}
                      className="btn-primary !py-1.5 !px-3.5 !text-xs"
                    >
                      Apply
                    </button>
                    <button
                      onClick={() => {
                        setEmpSearch('');
                        setEmpFilterRole('');
                        setEmpFilterProgramme('');
                        setEmpFilterProject('');
                        setEmployeePage(1);
                        fetchEmployees({ search: '', role: '', prog: '', proj: '', page: 1 });
                      }}
                      className="btn-ghost !py-1.5 !px-3 !text-xs"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  {isLoadingEmployees && employees.length === 0 ? (
                    <div role="status" aria-label="Loading employees">
                      <TableSkeleton rows={6}>
                        <div className="flex gap-6 px-6 py-1 items-center">
                          <Skeleton className="w-8 h-8 rounded-full" />
                          <Skeleton className="w-40 h-4" />
                          <Skeleton className="w-24 h-4" />
                          <Skeleton className="w-32 h-4" />
                          <Skeleton className="w-20 h-4" />
                        </div>
                      </TableSkeleton>
                    </div>
                  ) : errorEmployees && employees.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-16 gap-3 text-rose-500">
                      <AlertCircle size={32} />
                      <p className="text-sm font-semibold">{errorEmployees}</p>
                      <button
                        onClick={fetchEmployees}
                        className="text-xs bg-slate-100 hover:bg-slate-200 text-slate-600 px-3 py-1.5 rounded-md border border-slate-200 transition-colors mt-2"
                      >
                        Try Again
                      </button>
                    </div>
                  ) : employees.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-20 text-slate-400 gap-3">
                      <HelpCircle size={40} className="text-slate-300" />
                      <p className="text-sm">No employees found in this view.</p>
                    </div>
                  ) : (
                    <>
                      {errorEmployees && (
                        <div className="flex items-center justify-between px-6 py-2.5 bg-rose-50 border-b border-rose-200 text-rose-700 text-xs font-medium">
                          <span className="inline-flex items-center gap-2">
                            <AlertCircle size={14} />
                            {errorEmployees}
                          </span>
                          <button
                            type="button"
                            onClick={fetchEmployees}
                            className="px-2.5 py-1 rounded-md bg-white border border-rose-200 text-rose-700 hover:bg-rose-100 transition-colors cursor-pointer"
                          >
                            Try Again
                          </button>
                        </div>
                      )}
                      <EmployeeTable
                        employees={employees}
                        department={user.department}
                        isLoading={isLoadingEmployees}
                      />
                    </>
                  )}
                </div>

                {/* Employee Pagination Controls */}
                <Pagination
                  currentPage={employeePage}
                  pageSize={employeeLimit}
                  totalItems={totalEmployees}
                  onPageChange={(newPage) => {
                    setEmployeePage(newPage);
                    fetchEmployees({ page: newPage });
                  }}
                  onPageSizeChange={(newSize) => {
                    setEmployeePage(1);
                    setEmployeeLimit(newSize);
                  }}
                  isLoading={isLoadingEmployees}
                  itemLabel="employees"
                />
              </section>

              {/* Slide-over for Add Employee */}
              {isAddEmployeeOpen && (
                <div className="fixed inset-0 z-[60] overflow-hidden" role="dialog" aria-modal="true">
                  <div className="absolute inset-0 overflow-hidden">
                    <div
                      className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm transition-opacity"
                      onClick={() => setIsAddEmployeeOpen(false)}
                    />
                    <div className="pointer-events-none fixed inset-y-0 right-0 flex max-w-full pl-10">
                      <div className="pointer-events-auto w-screen max-w-lg slide-panel">
                        <div className="flex h-full flex-col bg-white shadow-xl">
                          <div className="flex items-start justify-between border-b border-slate-200 px-6 py-5 bg-white">
                            <div>
                              <h2 className="text-base font-bold font-heading text-slate-900">Add employee</h2>
                              <p className="text-xs text-slate-500 mt-0.5">They receive a sign-in invite by email.</p>
                            </div>
                            <button
                              type="button"
                              className="w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-500 hover:text-slate-700 flex items-center justify-center transition-colors cursor-pointer"
                              onClick={() => setIsAddEmployeeOpen(false)}
                            >
                              <span className="sr-only">Close panel</span>
                              <X size={18} />
                            </button>
                          </div>
                          <div className="flex-1 overflow-y-auto px-6 py-6">
                            <EmployeeOnboardingForm
                              token={token}
                              onLogout={onLogout}
                              onSuccess={() => { setIsAddEmployeeOpen(false); fetchEmployees(); }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: MY PROFILE */}
          {activeTab === 'profile' && (
            <ProfileTab user={user} token={token} />
          )}

          {/* TAB 4: SETTINGS */}
          {activeTab === 'settings' && (
            <SettingsTab />
          )}

          {/* TAB: RESULTS */}
          {user.department === 'ta' && activeTab === 'results' && (
            <ResultsTab
              token={token}
              onLogout={onLogout}
            />
          )}

          {/* TAB: FLAGGED CANDIDATES */}
          {user.department === 'ta' && activeTab === 'flagged' && (
            <FlaggedCandidatesTab
              token={token}
              onLogout={onLogout}
            />
          )}

          {/* TAB: PROGRAMS & PROJECTS */}
          {isQaAdmin && activeTab === 'programs' && (
            <ProgramsTab
              token={token}
              onLogout={onLogout}
              onCatalogChanged={refreshDropdownOptions}
            />
          )}

          </div>
        </main>
      </div>

      {/* Add Question Side Modal (Slide-out panel) */}
      <AnimatePresence>
      {isAddModalOpen && (
        <div className="fixed inset-0 z-[60] overflow-hidden" aria-labelledby="slide-over-title" role="dialog" aria-modal="true">
          <div className="absolute inset-0 overflow-hidden">
            {/* Background overlay */}
            <motion.div
              className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setIsAddModalOpen(false)}
            />

            <div className="pointer-events-none fixed inset-y-0 right-0 flex max-w-full pl-10">
              <div className="pointer-events-auto w-screen max-w-lg slide-panel">
                <form
                  onSubmit={questionCreateMode === 'bulk' ? handleBulkSubmitQuestions : handleSubmitQuestion}
                  className="flex h-full flex-col bg-white shadow-xl"
                >
                  <div className="flex-1 overflow-y-auto px-6 py-6">
                    <div className="flex items-start justify-between border-b border-slate-100 pb-4">
                      <div>
                        <h2 className="text-lg font-bold text-slate-800" id="slide-over-title">
                          {isEditMode ? 'Edit Question' : 'Create New Question'}
                        </h2>
                        <p className="text-xs text-slate-500 mt-1">
                          {isEditMode ? 'Modify existing question details' : 'Add questions to the database'}
                        </p>
                      </div>
                      <div className="ml-3 flex h-7 items-center">
                        <button
                          type="button"
                          className="rounded-md text-slate-400 hover:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                          onClick={() => setIsAddModalOpen(false)}
                        >
                          <span className="sr-only">Close panel</span>
                          <X size={20} />
                        </button>
                      </div>
                    </div>

                    {!isEditMode && (
                      <div className="mt-4 grid grid-cols-2 rounded-lg border border-slate-200 bg-slate-50 p-1">
                        <button
                          type="button"
                          onClick={() => setQuestionCreateMode('single')}
                          className={`rounded-md px-3 py-2 text-sm font-semibold transition-colors ${
                            questionCreateMode === 'single'
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          Single
                        </button>
                        <button
                          type="button"
                          onClick={() => setQuestionCreateMode('bulk')}
                          className={`rounded-md px-3 py-2 text-sm font-semibold transition-colors ${
                            questionCreateMode === 'bulk'
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          Bulk Upload
                        </button>
                      </div>
                    )}

                    <div className="space-y-5 py-6">
                      {/* Error Alert */}
                      {addError && (
                        <div className="bg-rose-50 border border-rose-100 text-rose-700 p-3 rounded-lg flex items-start gap-2.5 text-sm">
                          <AlertCircle size={18} className="flex-shrink-0 mt-0.5" />
                          <span className="break-words">{addError}</span>
                        </div>
                      )}

                      {/* Bulk upload messages */}
                      {questionCreateMode === 'bulk' && bulkQuestionsMessage && (
                        <div className="bg-emerald-50 border border-emerald-100 text-emerald-700 p-3 rounded-lg flex items-start gap-2.5 text-sm">
                          <CheckCircle2 size={18} className="flex-shrink-0 mt-0.5 text-emerald-600" />
                          <span>{bulkQuestionsMessage}</span>
                        </div>
                      )}

                      {/* PROGRAMME / PROJECT (Used in both Single & Bulk) */}
                      {questionCreateMode === 'bulk' && (
                        <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-4">
                          <h3 className="text-sm font-bold text-slate-800">Target Assignment</h3>
                          {(isAdmin || isManager) && (
                            <div className="grid grid-cols-2 gap-4">
                              {/* Programme -> ONLY ADMIN */}
                              {isAdmin && (
                                <div>
                                  <label htmlFor="bulk_programme" className="block text-sm font-semibold text-slate-700">
                                    Programme
                                  </label>
                                  <select
                                    id="bulk_programme"
                                    value={programme}
                                    onChange={(e) => {
                                      const newProg = Number(e.target.value);
                                      setProgramme(newProg);
                                      setProject(
                                        dropdownOptions?.programmes?.find((p) => p.id === newProg)?.projects?.[0]?.id || ''
                                      );
                                    }}
                                    className="mt-1.5 block w-full px-3 py-2 bg-white border border-slate-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 sm:text-sm"
                                  >
                                    {dropdownOptions?.programmes.map((p) => (
                                      <option key={p.id} value={p.id}>
                                        {p.name}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              )}

                              {/* Project -> ADMIN + MANAGER */}
                              <div>
                                <label htmlFor="bulk_project" className="block text-sm font-semibold text-slate-700">
                                  Project
                                </label>
                                <select
                                  id="bulk_project"
                                  value={project}
                                  onChange={(e) => setProject(Number(e.target.value))}
                                  className="mt-1.5 block w-full px-3 py-2 bg-white border border-slate-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 sm:text-sm"
                                >
                                  {(programme !== '' && dropdownOptions?.programmes
                                    ? dropdownOptions.programmes.find((p) => p.id === programme)?.projects || []
                                    : []
                                  ).map((p) => (
                                    <option key={p.id} value={p.id}>
                                      {p.name}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          )}
                          <p className="text-xs text-slate-500">
                            Select the target Programme/Project to which all questions in the sheet will be assigned.
                          </p>
                        </div>
                      )}

                      {questionCreateMode === 'single' ? (
                        <>
                          {/* Question Statement */}
                          <div>
                            <label htmlFor="question_statement" className="block text-sm font-semibold text-slate-700">Question Statement</label>
                            <textarea
                              id="question_statement"
                              rows={3}
                              value={questionStatement}
                              onChange={(e) => setQuestionStatement(e.target.value)}
                              className="mt-1.5 block w-full px-3 py-2 border border-slate-300 rounded-lg shadow-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 sm:text-sm"
                              placeholder="e.g. Solve the equation x^2 + 5x + 6 = 0"
                              required
                            />
                          </div>

                          {/* Question URL / Image Reference */}
                          <div>
                            <label htmlFor="question_url" className="block text-sm font-semibold text-slate-700">Question URL / Image Reference</label>
                            <input
                              id="question_url"
                              type="text"
                              value={questionUrl}
                              onChange={(e) => setQuestionUrl(e.target.value)}
                              className="mt-1.5 block w-full px-3 py-2 border border-slate-300 rounded-lg shadow-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 sm:text-sm"
                              placeholder="e.g. https://example.com/question-image.png (optional)"
                            />
                          </div>

                          {/* Programme / Project */}
                          {(isAdmin || isManager) && (
                            <div className="grid grid-cols-2 gap-4">
                              {/* Programme -> ONLY ADMIN */}
                              {isAdmin && (
                                <div>
                                  <label htmlFor="programme" className="block text-sm font-semibold text-slate-700">
                                    Programme
                                  </label>
                                  <select
                                    id="programme"
                                    value={programme}
                                    onChange={(e) => {
                                      const newProg = Number(e.target.value);
                                      setProgramme(newProg);
                                      setProject(
                                        dropdownOptions?.programmes?.find(p => p.id === newProg)?.projects?.[0]?.id || ''
                                      );
                                    }}
                                    className="mt-1.5 block w-full px-3 py-2 bg-white border border-slate-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 sm:text-sm"
                                  >
                                    {dropdownOptions?.programmes.map((p) => (
                                      <option key={p.id} value={p.id}>
                                        {p.name}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              )}

                              {/* Project -> ADMIN + MANAGER */}
                              <div>
                                  <label htmlFor="project" className="block text-sm font-semibold text-slate-700">
                                    Project
                                  </label>
                                  <select
                                    id="project"
                                    value={project}
                                    onChange={(e) => setProject(Number(e.target.value))}
                                    className="mt-1.5 block w-full px-3 py-2 bg-white border border-slate-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 sm:text-sm"
                                  >
                                    {(programme !== '' && dropdownOptions?.programmes
                                      ? dropdownOptions.programmes.find(p => p.id === programme)?.projects || []
                                      : []
                                    ).map((p) => (
                                      <option key={p.id} value={p.id}>
                                        {p.name}
                                      </option>
                                    ))}
                                  </select>
                              </div>
                            </div>
                          )}

                          {/* Question Type */}
                          <div>
                            <label htmlFor="question_type" className="block text-sm font-semibold text-slate-700">Question Type</label>
                            <select
                              id="question_type"
                              value={questionType}
                              onChange={(e) => setQuestionType(e.target.value)}
                              className="mt-1.5 block w-full px-3 py-2 bg-white border border-slate-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 sm:text-sm"
                            >
                              {dropdownOptions?.question_types.map((qt) => (
                                <option key={qt} value={qt}>{qt}</option>
                              ))}
                            </select>
                          </div>

                          {/* Dynamic Options for Objective Type */}
                          {questionType === 'objective' && (
                            <div className="space-y-2 bg-slate-50 p-4 rounded-lg border border-slate-200">
                              <div className="flex items-center justify-between">
                                <span className="text-sm font-bold text-slate-700">MCQ Options</span>
                                <button
                                  type="button"
                                  onClick={handleAddOption}
                                  className="text-xs text-blue-600 hover:text-blue-700 font-semibold flex items-center gap-1 cursor-pointer"
                                >
                                  <Plus size={14} /> Add Option
                                </button>
                              </div>

                              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                                {options.map((option, idx) => (
                                  <div key={idx} className="flex items-center gap-2">
                                    <span className="text-xs font-bold text-slate-400 w-6">#{idx + 1}</span>
                                    <input
                                      type="text"
                                      value={option}
                                      onChange={(e) => handleOptionChange(idx, e.target.value)}
                                      placeholder={`Option ${idx + 1}`}
                                      className="flex-1 px-3 py-1.5 border border-slate-300 rounded-md shadow-sm focus:outline-none focus:ring-1 focus:ring-blue-500 sm:text-sm bg-white"
                                      required
                                    />
                                    {options.length > 2 && (
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveOption(idx)}
                                        className="p-1 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                                      >
                                        <Trash2 size={16} />
                                      </button>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Category */}
                          <div>
                            <div className="flex items-center justify-between">
                              <label htmlFor="add_category" className="block text-sm font-semibold text-slate-700">Category</label>
                              <button
                                type="button"
                                onClick={() => {
                                  setIsCustomCategory(!isCustomCategory);
                                  if (!isCustomCategory) {
                                    setCustomCategory(category || '');
                                  }
                                }}
                                className="text-xs text-blue-600 hover:text-blue-700 font-semibold cursor-pointer"
                              >
                                {isCustomCategory ? '← Pick from list' : '+ Add new category'}
                              </button>
                            </div>
                            {isCustomCategory ? (
                              <div className="mt-1.5">
                                <input
                                  type="text"
                                  id="custom_category"
                                  value={customCategory}
                                  onChange={(e) => {
                                    setCustomCategory(e.target.value);
                                    setCategory(e.target.value.toLowerCase().replace(/[\s-]+/g, '_'));
                                  }}
                                  placeholder="e.g. system_architecture"
                                  className="block w-full px-3 py-2 bg-white border border-blue-400 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 sm:text-sm"
                                  required
                                  autoFocus
                                />
                                <p className="mt-1 text-[11px] text-slate-400">
                                  Type the new category code (e.g. system_architecture). It will automatically register under this project.
                                </p>
                              </div>
                            ) : (
                              <select
                                id="add_category"
                                value={category}
                                onChange={(e) => {
                                  if (e.target.value === '__add_new__') {
                                    setIsCustomCategory(true);
                                    setCustomCategory('');
                                  } else {
                                    setCategory(e.target.value);
                                  }
                                }}
                                className="mt-1.5 block w-full px-3 py-2 bg-white border border-slate-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 sm:text-sm"
                              >
                                {category && !projectCategories.includes(category) && (
                                  <option value={category}>{category} (Current)</option>
                                )}
                                {projectCategories.map((c: string) => (
                                  <option key={c} value={c}>{c}</option>
                                ))}
                                <option value="__add_new__">+ Add new category...</option>
                              </select>
                            )}
                          </div>

                          {/* Difficulty */}
                          <div>
                            <label htmlFor="add_difficulty" className="block text-sm font-semibold text-slate-700">Difficulty</label>
                            <select
                              id="add_difficulty"
                              value={difficulty}
                              onChange={(e) => setDifficulty(e.target.value)}
                              className="mt-1.5 block w-full px-3 py-2 bg-white border border-slate-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 sm:text-sm"
                            >
                              {dropdownOptions?.difficulty_levels?.map((d) => (
                                <option key={d} value={d}>{d}</option>
                              ))}
                            </select>
                          </div>

                          {/* Marks */}
                          <div>
                            <label htmlFor="add_marks" className="block text-sm font-semibold text-slate-700">Marks</label>
                            <input
                              id="add_marks"
                              type="number"
                              min={1}
                              value={marks}
                              onChange={(e) => setMarks(Math.max(1, Number(e.target.value) || 1))}
                              className="mt-1.5 block w-full px-3 py-2 border border-slate-300 rounded-lg shadow-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 sm:text-sm"
                              placeholder="e.g. 2"
                              required
                            />
                          </div>

                          <div>
                            <label htmlFor="correct_answer" className="block text-sm font-semibold text-slate-700">
                              {questionType === 'objective' ? 'Correct Option' : 'Correct Answer'}
                            </label>
                            {questionType === 'objective' ? (
                              <select
                                id="correct_answer"
                                value={correctAnswer}
                                onChange={(e) => setCorrectAnswer(e.target.value)}
                                className="mt-1.5 block w-full px-3 py-2 border border-slate-300 rounded-lg shadow-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 sm:text-sm bg-white"
                                required
                              >
                                <option value="">Select correct option</option>
                                {options.map((opt, idx) => {
                                  const val = opt.trim();
                                  if (!val) return null;
                                  return (
                                    <option key={idx} value={val}>{`Option ${idx + 1} - ${val}`}</option>
                                  );
                                })}
                              </select>
                            ) : (
                              <input
                                type="text"
                                id="correct_answer"
                                value={correctAnswer}
                                onChange={(e) => setCorrectAnswer(e.target.value)}
                                className="mt-1.5 block w-full px-3 py-2 border border-slate-300 rounded-lg shadow-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 sm:text-sm"
                                placeholder={'e.g. Sample expected solution (optional)'}
                              />
                            )}
                          </div>
                        </>
                      ) : (
                        <div className="space-y-4">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Spreadsheet Upload</span>
                            <button
                              type="button"
                              onClick={downloadQuestionTemplate}
                              className="flex items-center gap-1.5 text-xs text-blue-600 hover:text-blue-700 font-semibold cursor-pointer"
                            >
                              <Download size={14} /> Download Template
                            </button>
                          </div>

                          <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-200 rounded-xl py-8 px-4 text-center cursor-pointer hover:bg-slate-50/50 hover:border-blue-400 transition-colors">
                            <div className="h-10 w-10 bg-blue-50 text-blue-600 rounded-full flex items-center justify-center mb-3">
                              <Upload size={18} />
                            </div>
                            <span className="text-sm font-semibold text-slate-800">
                              {bulkQuestionsFileName || 'Choose Spreadsheet File'}
                            </span>
                            <span className="text-xs text-slate-500 mt-1">
                              Supports .xlsx, .xls, .csv, and Google Sheets exported sheets
                            </span>
                            <span className="text-[11px] text-blue-600/90 font-medium mt-1">
                              MCQ options use separate columns: option_a, option_b, option_c, option_d (options can include commas)
                            </span>
                            <input
                              type="file"
                              accept=".xlsx,.xls,.csv"
                              onChange={handleBulkFileChange}
                              className="sr-only"
                            />
                          </label>

                          {bulkQuestions.length > 0 && (
                            <div className="border border-slate-200 rounded-lg bg-slate-50 p-4 space-y-2">
                              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                                <FileSpreadsheet size={14} className="text-blue-500" />
                                File Preview: {bulkQuestionsFileName}
                              </h4>
                              <div className="text-xs text-slate-600 space-y-1">
                                <div>Total questions detected: <strong className="text-slate-800">{bulkQuestions.length}</strong></div>
                                <div>Target Project: <strong className="text-slate-800">
                                  {project && dropdownOptions?.programmes
                                    ? dropdownOptions.programmes.flatMap((p: any) => p.projects).find((pr: any) => pr.id === project)?.name || 'Default'
                                    : 'None'}
                                </strong></div>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Sidebar Footer Buttons */}
                  <div className="flex flex-shrink-0 justify-end gap-3 border-t border-slate-100 bg-slate-50 px-6 py-4">
                    <button
                      type="button"
                      disabled={isAddingQuestion}
                      className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer disabled:opacity-50"
                      onClick={() => setIsAddModalOpen(false)}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isAddingQuestion || (questionCreateMode === 'bulk' && bulkQuestions.length === 0)}
                      className="inline-flex justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-md shadow-blue-600/15 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer disabled:opacity-50"
                    >
                      {isAddingQuestion ? (
                        <>
                          <Loader2 className="animate-spin mr-2" size={16} />
                          {questionCreateMode === 'bulk' ? 'Uploading...' : 'Saving...'}
                        </>
                      ) : questionCreateMode === 'bulk' ? (
                        `Upload ${bulkQuestions.length || ''} Questions`
                      ) : isEditMode ? (
                        'Save Changes'
                      ) : (
                        'Save Question'
                      )}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        </div>
      )}
      </AnimatePresence>
    </div>
  );
};
