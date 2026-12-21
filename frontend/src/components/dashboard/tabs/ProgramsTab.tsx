import { useEffect, useMemo, useRef, useState } from 'react';
import { CountUp } from '../../candidate-test/ResultScreen';
import {
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  FolderKanban,
  Layers,
  Pencil,
  Plus,
  Trash2,
  Tag,
  X,
  Percent,
  Check,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import { Modal, Badge, LoadingSpinner } from '../../ui';

interface CategoryDetail {
  id: number;
  category_name: string;
  weightage?: number | null;
}

interface ProjectItem {
  id: number;
  name: string;
  pass_mark?: number;
  test_duration_minutes?: number;
  total_questions?: number;
  categories?: string[];
  category_details?: CategoryDetail[];
  has_weightage_configured?: boolean;
}

interface ProgrammeItem {
  id: number;
  name: string;
  projects: ProjectItem[];
}

interface ProgramsTabProps {
  token: string;
  onLogout: () => void;
  onCatalogChanged?: () => void;
}

export const ProgramsTab: React.FC<ProgramsTabProps> = ({
  token,
  onLogout,
  onCatalogChanged,
}) => {
  const [programsList, setProgramsList] = useState<ProgrammeItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [isProgModalOpen, setIsProgModalOpen] = useState(false);
  const [editingProg, setEditingProg] = useState<ProgrammeItem | null>(null);
  const [progNameInput, setProgNameInput] = useState('');
  const [progError, setProgError] = useState<string | null>(null);
  const [isSavingProg, setIsSavingProg] = useState(false);

  const [isProjModalOpen, setIsProjModalOpen] = useState(false);
  const [editingProj, setEditingProj] = useState<(ProjectItem & { programme_id: number; programme_name: string }) | null>(null);
  const [projNameInput, setProjNameInput] = useState('');
  const [projProgIdInput, setProjProgIdInput] = useState<number | ''>('');
  const [projPassMarkInput, setProjPassMarkInput] = useState<number | ''>(60);
  const [projDurationInput, setProjDurationInput] = useState<number | ''>(15);
  const [projQuestionsInput, setProjQuestionsInput] = useState<number | ''>(10);
  const [projError, setProjError] = useState<string | null>(null);
  const [isSavingProj, setIsSavingProj] = useState(false);

  const [expandedProgs, setExpandedProgs] = useState<Record<number, boolean>>({});
  const [isProjDetailsOpen, setIsProjDetailsOpen] = useState(false);
  const [selectedProjDetails, setSelectedProjDetails] = useState<(ProjectItem & { programme_id: number; programme_name: string }) | null>(null);

  const [isCatModalOpen, setIsCatModalOpen] = useState(false);
  const [catModalProj, setCatModalProj] = useState<ProjectItem | null>(null);

  const [projectCats, setProjectCats] = useState<{ id: number; category_name: string; weightage?: number | null; available_questions?: number }[]>([]);
  const [catWeights, setCatWeights] = useState<Record<number, number | ''>>({});
  const [isLoadingCats, setIsLoadingCats] = useState(false);
  const catCacheRef = useRef<Record<number, { id: number; category_name: string; weightage?: number | null; available_questions?: number }[]>>({});
  const activeCatProjectIdRef = useRef<number | null>(null);
  const [newCatInput, setNewCatInput] = useState('');
  const [isAddingCat, setIsAddingCat] = useState(false);
  const [isSavingWeightage, setIsSavingWeightage] = useState(false);
  const [catError, setCatError] = useState<string | null>(null);
  const [weightSuccessMsg, setWeightSuccessMsg] = useState<string | null>(null);

  const seedProjectCategories = (project: ProjectItem) => {
    activeCatProjectIdRef.current = project.id;
    const cached = catCacheRef.current[project.id];
    const initialCats =
      cached ??
      (project.category_details || []).map((c) => ({
        id: c.id,
        category_name: c.category_name,
        weightage: c.weightage ?? null,
      }));
    setProjectCats(initialCats);
    const weightsMap: Record<number, number | ''> = {};
    initialCats.forEach((c) => {
      weightsMap[c.id] = c.weightage !== undefined && c.weightage !== null ? c.weightage : '';
    });
    setCatWeights(weightsMap);
    setIsLoadingCats(initialCats.length === 0);
  };

  const openManageCategories = (project: ProjectItem) => {
    setCatModalProj(project);
    setCatError(null);
    setWeightSuccessMsg(null);
    setNewCatInput('');
    seedProjectCategories(project);
    fetchProjectCategories(project.id, true);
    setIsCatModalOpen(true);
  };

  const fetchProjectCategories = async (projectId: number, preserveLocalWeights = false) => {
    try {
      const res = await fetch(`/api/admin/projects/${projectId}/categories`, {
        headers: {
          Authorization: `Bearer ${token}`,
          accept: 'application/json',
        },
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        catCacheRef.current[projectId] = data.data;
        if (activeCatProjectIdRef.current !== null && activeCatProjectIdRef.current !== projectId) {
          return;
        }
        setProjectCats(data.data);
        setCatWeights((prev) => {
          const weightsMap: Record<number, number | ''> = {};
          data.data.forEach((c: { id: number; weightage?: number | null }) => {
            if (preserveLocalWeights && Object.prototype.hasOwnProperty.call(prev, c.id)) {
              weightsMap[c.id] = prev[c.id];
            } else {
              weightsMap[c.id] = c.weightage !== undefined && c.weightage !== null ? c.weightage : '';
            }
          });
          return weightsMap;
        });
      }
    } catch (err) {
      console.error('Failed to fetch project categories', err);
    } finally {
      if (activeCatProjectIdRef.current === null || activeCatProjectIdRef.current === projectId) {
        setIsLoadingCats(false);
      }
    }
  };

  const handleWeightChange = (catId: number, val: string) => {
    setWeightSuccessMsg(null);
    setCatError(null);
    if (val === '') {
      setCatWeights((prev) => ({ ...prev, [catId]: '' }));
      return;
    }
    const num = Math.min(100, Math.max(0, Number(val)));
    setCatWeights((prev) => ({ ...prev, [catId]: isNaN(num) ? '' : num }));
  };

  const totalWeight = useMemo(() => {
    return projectCats.reduce((sum, cat) => {
      const w = catWeights[cat.id];
      return sum + (typeof w === 'number' && !isNaN(w) ? w : 0);
    }, 0);
  }, [projectCats, catWeights]);

  const isWeightageValid = Math.abs(totalWeight - 100) < 0.01;

  const shortageCategories = useMemo(() => {
    if (!catModalProj) return [];
    const totalQs = catModalProj.total_questions ?? 10;
    return projectCats
      .map((cat) => {
        const weightVal = catWeights[cat.id];
        const numWeight = typeof weightVal === 'number' ? weightVal : 0;
        const needed = Math.round((totalQs * numWeight) / 100);
        const available = cat.available_questions ?? 0;
        return {
          ...cat,
          weightage: numWeight,
          needed,
          available,
          isShortage: numWeight > 0 && available < needed,
        };
      })
      .filter((cat) => cat.isShortage);
  }, [projectCats, catWeights, catModalProj]);
  const hasConfiguredWeights = useMemo(() => {
    return projectCats.some((cat) => catWeights[cat.id] !== '' && catWeights[cat.id] !== undefined);
  }, [projectCats, catWeights]);

  const handleDistributeEqually = () => {
    if (!projectCats.length) return;
    setWeightSuccessMsg(null);
    setCatError(null);
    const count = projectCats.length;
    const baseVal = Math.floor(100 / count);
    const remainder = 100 - baseVal * count;

    const newWeights: Record<number, number | ''> = {};
    projectCats.forEach((cat, index) => {
      newWeights[cat.id] = baseVal + (index < remainder ? 1 : 0);
    });
    setCatWeights(newWeights);
  };

  const handleSaveWeightage = async (projectId: number) => {
    if (!isWeightageValid) {
      setCatError(`Total weightage must equal exactly 100%. Current total: ${totalWeight.toFixed(1)}%`);
      return;
    }
    setIsSavingWeightage(true);
    setCatError(null);
    setWeightSuccessMsg(null);
    try {
      const payload = {
        categories: projectCats.map((cat) => ({
          category_id: cat.id,
          weightage: Number(catWeights[cat.id] || 0),
        })),
        clear: false,
      };

      const res = await fetch(`/api/admin/projects/${projectId}/categories/weightage`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          accept: 'application/json',
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.success) {
        setWeightSuccessMsg('Category weightages saved successfully! Assessment questions will follow this distribution.');
        await fetchProjectCategories(projectId);
        await fetchPrograms();
        onCatalogChanged?.();
      } else {
        setCatError(data.message || 'Failed to save weightages');
      }
    } catch {
      setCatError('Error connecting to server.');
    } finally {
      setIsSavingWeightage(false);
    }
  };

  const handleClearWeightage = async (projectId: number) => {
    if (!window.confirm('Reset to equal distribution? This will remove configured percentages.')) return;
    setIsSavingWeightage(true);
    setCatError(null);
    setWeightSuccessMsg(null);
    try {
      const res = await fetch(`/api/admin/projects/${projectId}/categories/weightage`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          accept: 'application/json',
        },
        body: JSON.stringify({ categories: [], clear: true }),
      });
      const data = await res.json();
      if (data.success) {
        setWeightSuccessMsg('Weightages cleared. Questions will now be distributed equally.');
        await fetchProjectCategories(projectId);
        await fetchPrograms();
        onCatalogChanged?.();
      } else {
        setCatError(data.message || 'Failed to clear weightages');
      }
    } catch {
      setCatError('Error connecting to server.');
    } finally {
      setIsSavingWeightage(false);
    }
  };

  const handleAddProjectCategory = async (projectId: number) => {
    const trimmed = newCatInput.trim();
    if (!trimmed) return;
    setIsAddingCat(true);
    setCatError(null);
    try {
      const res = await fetch(`/api/admin/projects/${projectId}/categories`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          accept: 'application/json',
        },
        body: JSON.stringify({ category_name: trimmed }),
      });
      const data = await res.json();
      if (data.success) {
        setNewCatInput('');
        fetchProjectCategories(projectId);
        fetchPrograms();
        localStorage.removeItem('dropdownOptions');
      } else {
        setCatError(data.message || 'Failed to add category');
      }
    } catch {
      setCatError('Error connecting to server');
    } finally {
      setIsAddingCat(false);
    }
  };

  const handleDeleteProjectCategory = async (projectId: number, categoryId: number) => {
    if (!categoryId) return;
    try {
      const res = await fetch(`/api/admin/projects/${projectId}/categories/${categoryId}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
          accept: 'application/json',
        },
      });
      const data = await res.json();
      if (data.success) {
        fetchProjectCategories(projectId);
        fetchPrograms();
        localStorage.removeItem('dropdownOptions');
      }
    } catch (err) {
      console.error('Failed to delete category', err);
    }
  };

  const totalProjects = useMemo(
    () => programsList.reduce((sum, p) => sum + (p.projects?.length || 0), 0),
    [programsList],
  );

  const selectedProjectProgramme = programsList.find((prog) => prog.id === projProgIdInput);

  const fetchPrograms = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/admin/programmes', {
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
        setProgramsList(data.data);
      } else {
        setError(data.message || 'Failed to fetch programmes.');
      }
    } catch {
      setError('Error connecting to server.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchPrograms();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const toggleProgExpand = (progId: number) => {
    setExpandedProgs((prev) => ({ ...prev, [progId]: !prev[progId] }));
  };

  const openAddProgramme = () => {
    setEditingProg(null);
    setProgNameInput('');
    setProgError(null);
    setIsProgModalOpen(true);
  };

  const openEditProgramme = (prog: ProgrammeItem) => {
    setEditingProg(prog);
    setProgNameInput(prog.name);
    setProgError(null);
    setIsProgModalOpen(true);
  };

  const openAddProject = (programmeId: number | '' = programsList[0]?.id ?? '') => {
    setEditingProj(null);
    setProjNameInput('');
    setProjProgIdInput(programmeId);
    setProjPassMarkInput(60);
    setProjDurationInput(15);
    setProjQuestionsInput(10);
    setProjError(null);
    setIsProjModalOpen(true);
  };

  const handleSaveProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!progNameInput.trim()) {
      setProgError('Programme name is required.');
      return;
    }
    setProgError(null);
    setIsSavingProg(true);
    try {
      const url = editingProg
        ? `/api/admin/programmes/${editingProg.id}`
        : '/api/admin/programmes';
      const method = editingProg ? 'PUT' : 'POST';
      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          accept: 'application/json',
        },
        body: JSON.stringify({ name: progNameInput.trim() }),
      });
      if (response.status === 401) {
        onLogout();
        return;
      }
      const data = await response.json();
      if (data.success) {
        setIsProgModalOpen(false);
        setEditingProg(null);
        setProgNameInput('');
        await fetchPrograms();
        onCatalogChanged?.();
      } else {
        setProgError(data.message || 'Failed to save programme.');
      }
    } catch {
      setProgError('Error connecting to server.');
    } finally {
      setIsSavingProg(false);
    }
  };

  const handleDeleteProgram = async (id: number) => {
    if (!window.confirm('Are you sure you want to delete this programme?')) return;
    try {
      const response = await fetch(`/api/admin/programmes/${id}`, {
        method: 'DELETE',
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
        await fetchPrograms();
        onCatalogChanged?.();
      } else {
        alert(data.message || 'Failed to delete programme.');
      }
    } catch {
      alert('Error connecting to server.');
    }
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projNameInput.trim()) {
      setProjError('Project name is required.');
      return;
    }
    if (!projProgIdInput) {
      setProjError('Programme association is required.');
      return;
    }
    const passMark = Number(projPassMarkInput);
    if (projPassMarkInput === '' || Number.isNaN(passMark) || passMark < 0 || passMark > 100) {
      setProjError('Pass mark must be a number between 0 and 100.');
      return;
    }
    const duration = Number(projDurationInput);
    if (projDurationInput === '' || Number.isNaN(duration) || duration < 1 || duration > 180) {
      setProjError('Test duration must be between 1 and 180 minutes.');
      return;
    }
    const questionsCount = Number(projQuestionsInput);
    if (projQuestionsInput === '' || Number.isNaN(questionsCount) || questionsCount < 1 || questionsCount > 100) {
      setProjError('Total questions must be between 1 and 100.');
      return;
    }
    setProjError(null);
    setIsSavingProj(true);
    try {
      const url = editingProj
        ? `/api/admin/projects/${editingProj.id}`
        : '/api/admin/projects';
      const method = editingProj ? 'PUT' : 'POST';
      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          accept: 'application/json',
        },
        body: JSON.stringify({
          name: projNameInput.trim(),
          programme_id: Number(projProgIdInput),
          pass_mark: passMark,
          test_duration_minutes: duration,
          total_questions: questionsCount,
        }),
      });
      if (response.status === 401) {
        onLogout();
        return;
      }
      const data = await response.json();
      if (data.success) {
        setIsProjModalOpen(false);
        setEditingProj(null);
        setProjNameInput('');
        setProjProgIdInput('');
        setProjPassMarkInput(60);
        setProjDurationInput(15);
        setProjQuestionsInput(10);
        setExpandedProgs((prev) => ({ ...prev, [Number(projProgIdInput)]: true }));
        await fetchPrograms();
        onCatalogChanged?.();
      } else {
        setProjError(data.message || 'Failed to save project.');
      }
    } catch {
      setProjError('Error connecting to server.');
    } finally {
      setIsSavingProj(false);
    }
  };

  const handleDeleteProject = async (id: number) => {
    if (!window.confirm('Are you sure you want to delete this project?')) return;
    try {
      const response = await fetch(`/api/admin/projects/${id}`, {
        method: 'DELETE',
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
        if (selectedProjDetails?.id === id) {
          setIsProjDetailsOpen(false);
          setSelectedProjDetails(null);
        }
        await fetchPrograms();
        onCatalogChanged?.();
      } else {
        alert(data.message || 'Failed to delete project.');
      }
    } catch {
      alert('Error connecting to server.');
    }
  };

  return (
    <div className="flex flex-col gap-5 max-w-[1560px] w-full">
      {/* Header */}
      <section className="card-surface overflow-hidden animate-fade-up">
        <div className="p-5 sm:p-6 flex items-center justify-between gap-4 flex-wrap bg-white">
          <div className="min-w-[240px] flex-1">
            <h1 className="text-lg font-semibold text-[#0B1F3A] font-heading">
              Programmes &amp; Projects
            </h1>
            <p className="mt-1 text-slate-500 text-sm">
              Add and maintain assessment programmes and the projects under them.
            </p>
          </div>
          <div className="flex gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={openAddProgramme}
              className="btn-primary !py-2 !px-3.5 !text-xs"
            >
              <Plus size={15} />
              Add programme
            </button>
            <button
              type="button"
              onClick={() => openAddProject()}
              disabled={programsList.length === 0}
              className="btn-secondary !py-2 !px-3.5 !text-xs"
            >
              <Plus size={15} />
              Add project
            </button>
          </div>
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
          <div className="tile-fig">{programsList.length}</div>
          <div className="tile-label">Programmes</div>
          <div className="tile-delta">Assessment catalogues</div>
        </div>
        <div className="tile stagger-item" style={{ ['--stagger-i' as string]: 1 }}>
          <div className="tile-top">
            <span className="tile-icon i-cyan">
              <FolderKanban size={17} />
            </span>
          </div>
          <div className="tile-fig">
            <CountUp value={totalProjects} />
          </div>
          <div className="tile-label">Projects</div>
          <div className="tile-delta">Across all programmes</div>
        </div>
        <div className="tile stagger-item" style={{ ['--stagger-i' as string]: 2 }}>
          <div className="tile-top">
            <span className="tile-icon i-green">
              <Layers size={17} />
            </span>
          </div>
          <div className="tile-fig">
            {programsList.filter((p) => (p.projects?.length || 0) > 0).length}
          </div>
          <div className="tile-label">With projects</div>
          <div className="tile-delta">Ready for assignment</div>
        </div>
        <div className="tile stagger-item" style={{ ['--stagger-i' as string]: 3 }}>
          <div className="tile-top">
            <span className="tile-icon i-amber">
              <FolderKanban size={17} />
            </span>
          </div>
          <div className="tile-fig">
            {programsList.filter((p) => !p.projects?.length).length}
          </div>
          <div className="tile-label">Empty programmes</div>
          <div className="tile-delta">Need a project next</div>
        </div>
      </div>

      {/* Catalogue card */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="flex items-center justify-between px-6 py-5 border-b border-slate-200 flex-wrap gap-3">
          <div>
            <h2 className="font-heading font-bold text-slate-900 text-lg">Catalogue</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Expand a programme to view, edit, or remove its projects
            </p>
          </div>
        </div>

        {isLoading ? (
          <div className="py-10">
            <LoadingSpinner label="Loading programmes..." />
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3 text-rose-500">
            <AlertCircle size={32} />
            <p className="text-sm font-semibold">{error}</p>
            <button
              type="button"
              onClick={fetchPrograms}
              className="text-xs bg-slate-100 hover:bg-slate-200 text-slate-600 px-3 py-1.5 rounded-md border border-slate-200 transition-colors mt-2 cursor-pointer"
            >
              Try again
            </button>
          </div>
        ) : programsList.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3 text-slate-400">
            <Layers size={32} className="text-slate-300" />
            <p className="text-sm font-medium text-slate-600">No programmes configured yet</p>
            <p className="text-xs text-slate-400">Create a programme, then add projects under it.</p>
            <button
              type="button"
              onClick={openAddProgramme}
              className="mt-2 inline-flex items-center gap-2 h-9 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 text-white font-semibold text-xs shadow-md shadow-blue-500/25 hover:brightness-105 transition-all cursor-pointer"
            >
              <Plus size={16} />
              Add programme
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {programsList.map((prog, progIdx) => {
              const expanded = !!expandedProgs[prog.id];
              const projectCount = prog.projects?.length || 0;
              return (
                <div key={prog.id} className="stagger-item px-6 py-5 hover:bg-slate-50/40 transition-colors" style={{ ['--stagger-i' as string]: progIdx }}>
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
                        <Badge tone="grey" className="mono">
                          ID {prog.id}
                        </Badge>
                        <Badge tone="blue">
                          {projectCount} project{projectCount === 1 ? '' : 's'}
                        </Badge>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleProgExpand(prog.id)}
                        className="mt-2 ml-9 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                      >
                        {expanded ? 'Hide projects' : 'View projects'}
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => openAddProject(prog.id)}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 transition-colors cursor-pointer"
                      >
                        <Plus size={14} />
                        Add project
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditProgramme(prog)}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 transition-colors cursor-pointer"
                      >
                        <Pencil size={14} />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteProgram(prog.id)}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 transition-colors cursor-pointer"
                      >
                        <Trash2 size={14} />
                        Delete
                      </button>
                    </div>
                  </div>

                  {expanded && (
                    <div className="mt-4 ml-9 space-y-2">
                      {projectCount > 0 ? (
                        prog.projects.map((project, projIdx) => (
                          <div
                            key={project.id}
                            className="stagger-item flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60"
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
                                <p className="text-[11px] text-slate-400 mono flex items-center gap-1.5 flex-wrap">
                                  <span>ID {project.id} · Pass mark {project.pass_mark ?? 60}% · {project.total_questions ?? 10} Qs · {project.test_duration_minutes ?? 15} mins</span>
                                  {project.has_weightage_configured ? (
                                    <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-purple-700 bg-purple-50 border border-purple-200/80 rounded px-1.5 py-0.5" title="Category-wise weightage is active">
                                      <Percent size={10} /> Weighted
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center text-[10px] font-medium text-slate-500 bg-slate-100 rounded px-1.5 py-0.5" title="Default equal distribution">
                                      Equal split
                                    </span>
                                  )}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => openManageCategories(project)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100/80 rounded-lg transition-colors cursor-pointer border border-blue-100"
                                title="Manage question categories for this project"
                              >
                                <Tag size={12} />
                                Categories
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedProjDetails({
                                    ...project,
                                    programme_id: prog.id,
                                    programme_name: prog.name,
                                  });
                                  setCatError(null);
                                  setNewCatInput('');
                                  seedProjectCategories(project);
                                  fetchProjectCategories(project.id, true);
                                  setIsProjDetailsOpen(true);
                                }}
                                className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-white rounded-lg transition-colors cursor-pointer"
                              >
                                View
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingProj({
                                    ...project,
                                    programme_id: prog.id,
                                    programme_name: prog.name,
                                  });
                                  setProjNameInput(project.name);
                                  setProjProgIdInput(prog.id);
                                  setProjPassMarkInput(project.pass_mark ?? 60);
                                  setProjDurationInput(project.test_duration_minutes ?? 15);
                                  setProjQuestionsInput(project.total_questions ?? 10);
                                  setProjError(null);
                                  setIsProjModalOpen(true);
                                }}
                                className="px-2.5 py-1.5 text-xs font-semibold text-blue-600 hover:bg-white rounded-lg transition-colors cursor-pointer"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteProject(project.id)}
                                className="px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-white rounded-lg transition-colors cursor-pointer"
                              >
                                Delete
                              </button>
                            </div>
                          </div>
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

      {/* Programme modal */}
      <Modal
        open={isProgModalOpen}
        onClose={() => setIsProgModalOpen(false)}
        title={editingProg ? 'Edit programme' : 'Add programme'}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveProgram} className="space-y-4 -mt-1">
          {progError && (
            <div className="bg-rose-50 border border-rose-100 text-rose-700 p-3 rounded-xl text-xs font-medium">
              {progError}
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              Programme name
            </label>
            <input
              type="text"
              value={progNameInput}
              onChange={(e) => setProgNameInput(e.target.value)}
              className="w-full h-10 px-3 border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 transition-colors"
              placeholder="e.g. PSE"
              autoFocus
            />
          </div>
          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setIsProgModalOpen(false)}
              className="h-9 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSavingProg}
              className="h-9 px-4 text-sm font-semibold text-white bg-gradient-to-r from-blue-600 to-blue-500 rounded-xl shadow-md shadow-blue-500/20 hover:brightness-105 transition-all cursor-pointer disabled:opacity-50"
            >
              {isSavingProg ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Project modal */}
      <Modal
        open={isProjModalOpen}
        onClose={() => setIsProjModalOpen(false)}
        title={editingProj ? 'Edit project' : 'Add project'}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveProject} className="space-y-4 -mt-1">
          {projError && (
            <div className="bg-rose-50 border border-rose-100 text-rose-700 p-3 rounded-xl text-xs font-medium">
              {projError}
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              Project name
            </label>
            <input
              type="text"
              value={projNameInput}
              onChange={(e) => setProjNameInput(e.target.value)}
              className="w-full h-10 px-3 border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 transition-colors"
              placeholder="e.g. HITL"
              autoFocus
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              Programme
            </label>
            {editingProj ? (
              <div className="w-full h-10 px-3 border border-slate-200 rounded-xl text-sm bg-slate-50 text-slate-700 font-medium flex items-center capitalize">
                {selectedProjectProgramme?.name || editingProj.programme_name}
              </div>
            ) : (
              <select
                value={projProgIdInput}
                onChange={(e) =>
                  setProjProgIdInput(e.target.value ? Number(e.target.value) : '')
                }
                className="w-full h-10 px-3 border border-slate-300 rounded-xl text-sm bg-white focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 transition-colors"
              >
                <option value="">Select programme</option>
                {programsList.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              Pass mark (%)
            </label>
            <input
              type="number"
              min={0}
              max={100}
              value={projPassMarkInput}
              onChange={(e) =>
                setProjPassMarkInput(e.target.value === '' ? '' : Number(e.target.value))
              }
              className="w-full h-10 px-3 border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 transition-colors"
              placeholder="e.g. 60"
            />
            <p className="mt-1.5 text-[11px] text-slate-400">
              Candidates scoring at least this percentage pass the assessment.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                Total Questions
              </label>
              <input
                type="number"
                min={1}
                max={100}
                value={projQuestionsInput}
                onChange={(e) =>
                  setProjQuestionsInput(e.target.value === '' ? '' : Number(e.target.value))
                }
                className="w-full h-10 px-3 border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 transition-colors"
                placeholder="e.g. 10"
              />
              <p className="mt-1 text-[11px] text-slate-400">
                Number of questions fetched.
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                Duration (Minutes)
              </label>
              <input
                type="number"
                min={1}
                max={180}
                value={projDurationInput}
                onChange={(e) =>
                  setProjDurationInput(e.target.value === '' ? '' : Number(e.target.value))
                }
                className="w-full h-10 px-3 border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 transition-colors"
                placeholder="e.g. 15"
              />
              <p className="mt-1 text-[11px] text-slate-400">
                Time limit for candidate test.
              </p>
            </div>
          </div>
          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setIsProjModalOpen(false)}
              className="h-9 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSavingProj}
              className="h-9 px-4 text-sm font-semibold text-white bg-gradient-to-r from-blue-600 to-blue-500 rounded-xl shadow-md shadow-blue-500/20 hover:brightness-105 transition-all cursor-pointer disabled:opacity-50"
            >
              {isSavingProj ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Project details modal */}
      <Modal
        open={isProjDetailsOpen && !!selectedProjDetails}
        onClose={() => {
          setIsProjDetailsOpen(false);
          setSelectedProjDetails(null);
        }}
        title="Project details"
        maxWidth="max-w-md"
      >
        {selectedProjDetails && (
          <div className="space-y-1 -mt-1">
            {[
              { label: 'Project ID', value: String(selectedProjDetails.id), mono: true },
              { label: 'Project name', value: selectedProjDetails.name },
              { label: 'Programme', value: selectedProjDetails.programme_name || 'None' },
              {
                label: 'Programme ID',
                value: String(selectedProjDetails.programme_id || 'N/A'),
                mono: true,
              },
              { label: 'Pass mark', value: `${selectedProjDetails.pass_mark ?? 60}%` },
              { label: 'Total Questions', value: `${selectedProjDetails.total_questions ?? 10}` },
              { label: 'Test Duration', value: `${selectedProjDetails.test_duration_minutes ?? 15} minutes` },
            ].map((row) => (
              <div
                key={row.label}
                className="flex justify-between items-center py-3 border-b border-slate-100 last:border-0"
              >
                <span className="text-sm text-slate-500 font-medium">{row.label}</span>
                <span
                  className={`text-sm text-slate-800 font-semibold capitalize ${
                    row.mono ? 'mono' : ''
                  }`}
                >
                  {row.value}
                </span>
              </div>
            ))}

            {/* Project Categories Section */}
            <div className="pt-3 pb-1 border-b border-slate-100">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-slate-600 font-bold uppercase tracking-wider flex items-center gap-1.5">
                  <Tag size={13} className="text-blue-500" /> Question Categories
                </span>
                <span className="text-[11px] text-slate-400 font-medium">{projectCats.length} configured</span>
              </div>
              {catError && (
                <div className="text-xs text-rose-600 bg-rose-50 border border-rose-100 rounded-lg p-2 mb-2 font-medium">
                  {catError}
                </div>
              )}
              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto mb-2.5 p-1 bg-slate-50/50 rounded-xl border border-slate-100">
                {projectCats.length > 0 ? (
                  projectCats.map((cat, i) => (
                    <span
                      key={cat.id || i}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-blue-50 text-blue-700 border border-blue-100/80 shadow-2xs"
                    >
                      <span>{cat.category_name}</span>
                      {cat.weightage !== null && cat.weightage !== undefined && (
                        <span className="text-[10px] font-bold text-purple-700 bg-purple-100/70 px-1.5 py-0.2 rounded">
                          {cat.weightage}%
                        </span>
                      )}
                      {cat.id > 0 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteProjectCategory(selectedProjDetails.id, cat.id)}
                          className="hover:text-rose-600 ml-0.5 cursor-pointer transition-colors"
                          title="Delete category"
                        >
                          <X size={12} />
                        </button>
                      )}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-slate-400 italic p-1">No custom categories yet.</span>
                )}
              </div>
              <div className="flex gap-2 mt-1">
                <input
                  type="text"
                  value={newCatInput}
                  onChange={(e) => setNewCatInput(e.target.value)}
                  placeholder="New category name (e.g. sql_queries)"
                  className="flex-1 h-8 px-2.5 border border-slate-300 rounded-lg text-xs focus:outline-none focus:border-blue-500 transition-colors"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddProjectCategory(selectedProjDetails.id);
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => handleAddProjectCategory(selectedProjDetails.id)}
                  disabled={isAddingCat || !newCatInput.trim()}
                  className="h-8 px-3 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg cursor-pointer transition-colors"
                >
                  {isAddingCat ? 'Adding...' : '+ Add'}
                </button>
              </div>
            </div>
            <div className="flex justify-between gap-3 pt-4">
              <button
                type="button"
                onClick={() => handleDeleteProject(selectedProjDetails.id)}
                className="h-9 px-4 text-sm font-semibold text-rose-600 bg-white border border-rose-100 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer"
              >
                Delete project
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsProjDetailsOpen(false);
                  setSelectedProjDetails(null);
                }}
                className="h-9 px-4 text-sm font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Dedicated Project Categories & Weightage modal */}
      <Modal
        open={isCatModalOpen && !!catModalProj}
        onClose={() => {
          setIsCatModalOpen(false);
          setCatModalProj(null);
          setWeightSuccessMsg(null);
          setCatError(null);
        }}
        title={`Question Categories & Weightage: ${catModalProj?.name || ''}`}
        maxWidth="max-w-xl"
      >
        {catModalProj && (
          <div className="space-y-4 -mt-1">
            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 text-xs text-slate-600 flex items-start gap-2.5">
              <SlidersHorizontal size={16} className="text-blue-500 mt-0.5 shrink-0" />
              <div>
                Configure question categories and their percentage distribution for <strong className="text-slate-900 capitalize">{catModalProj.name}</strong>.
                Total assessment length is <strong>{catModalProj.total_questions ?? 10} questions</strong>.
                The total weightage across all categories must equal exactly <strong>100%</strong>.
              </div>
            </div>

            {weightSuccessMsg && (
              <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl p-3 font-medium flex items-center gap-2">
                <Check size={15} className="text-emerald-600 shrink-0" />
                <span>{weightSuccessMsg}</span>
              </div>
            )}

            {catError && (
              <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3 font-medium flex items-center gap-2">
                <AlertCircle size={15} className="text-rose-500 shrink-0" />
                <span>{catError}</span>
              </div>
            )}

            {/* Shortage Warning Banner */}
            {shortageCategories.length > 0 && (
              <div className="bg-amber-50 border border-amber-200/90 rounded-xl p-3 text-xs text-amber-900 flex items-start gap-2.5">
                <AlertTriangle size={16} className="text-amber-600 mt-0.5 shrink-0" />
                <div className="space-y-1">
                  <p className="font-bold text-amber-900">
                    Not enough questions in bank for configured weightage:
                  </p>
                  {shortageCategories.map((c) => (
                    <p key={c.id} className="text-[11px] text-amber-800">
                      • Category <strong className="capitalize">{c.category_name}</strong> has only <strong>{c.available_questions ?? 0}</strong> questions in bank, but <strong>{c.needed}</strong> are needed for {c.weightage}% weightage.
                    </p>
                  ))}
                  <p className="text-[10px] text-amber-700 italic pt-0.5">
                    Note: If a category is short, candidate assessments will automatically fetch all available questions and redistribute the remaining questions among other eligible categories.
                  </p>
                </div>
              </div>
            )}

            {/* Categories & Weightage Table */}
            <div className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-2xs">
              <div className="bg-slate-50/80 px-3.5 py-2 border-b border-slate-200 flex items-center justify-between text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                <span className="flex-1">Category &amp; Bank</span>
                <span className="w-28 text-center">Weightage (%)</span>
                <span className="w-24 text-center">Needed / Bank</span>
                <span className="w-8 text-right"></span>
              </div>

              <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
                {isLoadingCats && projectCats.length === 0 ? (
                  <div className="py-6">
                    <LoadingSpinner label="Loading categories..." />
                  </div>
                ) : projectCats.length > 0 ? (
                  projectCats.map((cat) => {
                    const weightVal = catWeights[cat.id];
                    const numWeight = typeof weightVal === 'number' ? weightVal : 0;
                    const totalQs = catModalProj.total_questions ?? 10;
                    const estQs = Math.round((totalQs * numWeight) / 100);
                    const availQs = cat.available_questions ?? 0;
                    const isShort = numWeight > 0 && availQs < estQs;

                    return (
                      <div key={cat.id} className="px-3.5 py-2.5 flex items-center gap-2 hover:bg-slate-50/50 transition-colors">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="text-xs font-semibold text-slate-800 truncate" title={cat.category_name}>
                              {cat.category_name}
                            </p>
                            {isShort && (
                              <span className="inline-flex items-center gap-0.5 text-[9px] font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded px-1.5 py-0.5">
                                <AlertTriangle size={9} className="text-rose-500" />
                                Not enough questions
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-slate-400 mono">
                            {availQs} available in bank · ID {cat.id}
                          </p>
                        </div>

                        {/* Weightage input */}
                        <div className="w-28 flex items-center justify-center">
                          <div className="relative flex items-center">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step={1}
                              value={weightVal ?? ''}
                              onChange={(e) => handleWeightChange(cat.id, e.target.value)}
                              placeholder="0"
                              className={`w-18 h-8 px-2 pr-6 border rounded-lg text-xs font-semibold text-right focus:outline-none focus:ring-1 ${
                                isShort
                                  ? 'border-amber-300 bg-amber-50/30 text-amber-900 focus:border-amber-500 focus:ring-amber-500/20'
                                  : 'border-slate-300 text-slate-800 focus:border-blue-500 focus:ring-blue-500/20'
                              }`}
                            />
                            <span className="absolute right-2 text-xs font-semibold text-slate-400 pointer-events-none">%</span>
                          </div>
                        </div>

                        {/* Estimated questions & Bank status */}
                        <div className="w-24 text-center">
                          <span
                            className={`text-xs font-semibold mono px-2 py-0.5 rounded block ${
                              numWeight > 0
                                ? isShort
                                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                  : 'bg-blue-50 text-blue-700'
                                : 'text-slate-400'
                            }`}
                          >
                            {numWeight > 0 ? `~${estQs} Qs` : '0 Qs'}
                          </span>
                          <span className="text-[9px] text-slate-400 block mono mt-0.5">
                            {availQs} in bank
                          </span>
                        </div>

                        {/* Delete action */}
                        <div className="w-8 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteProjectCategory(catModalProj.id, cat.id)}
                            className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer transition-colors"
                            title="Remove category"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="p-4 text-center text-xs text-slate-400 italic">
                    No categories configured for this project yet. Add one below.
                  </div>
                )}
              </div>

              {/* Total Summary Footer */}
              {projectCats.length > 0 && (
                <div className="bg-slate-50 p-3 border-t border-slate-200 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">Total Weightage:</span>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm mono text-slate-900">{totalWeight.toFixed(1)}%</span>
                      {isWeightageValid ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-100/70 border border-emerald-200 px-2 py-0.5 rounded-full">
                          <Check size={11} /> 100% (Valid)
                        </span>
                      ) : totalWeight < 100 ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 bg-amber-100/70 border border-amber-200 px-2 py-0.5 rounded-full">
                          {(100 - totalWeight).toFixed(1)}% remaining
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 bg-rose-100/70 border border-rose-200 px-2 py-0.5 rounded-full">
                          Exceeds by {(totalWeight - 100).toFixed(1)}%
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Visual Progress Bar */}
                  <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        isWeightageValid
                          ? 'bg-emerald-500'
                          : totalWeight > 100
                          ? 'bg-rose-500'
                          : 'bg-amber-500'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(0, totalWeight))}%` }}
                    />
                  </div>

                  {/* Quick Action Toolbar */}
                  <div className="flex items-center justify-between pt-1 gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleDistributeEqually}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer transition-colors"
                        title="Distribute 100% equally among all categories"
                      >
                        <Percent size={11} />
                        Distribute equally
                      </button>
                      <button
                        type="button"
                        onClick={() => handleClearWeightage(catModalProj.id)}
                        disabled={isSavingWeightage || !hasConfiguredWeights}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                        title="Reset to default equal round-robin"
                      >
                        <RotateCcw size={11} />
                        Reset (Equal split)
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSaveWeightage(catModalProj.id)}
                      disabled={isSavingWeightage || !isWeightageValid}
                      className="inline-flex items-center gap-1.5 h-8 px-3.5 text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-blue-500 hover:brightness-105 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg cursor-pointer transition-all shadow-sm shadow-blue-500/20"
                    >
                      {isSavingWeightage ? 'Saving...' : 'Save weightage'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Add New Category */}
            <div className="bg-slate-50/70 p-3 rounded-xl border border-slate-200/80">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Add New Question Category
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCatInput}
                  onChange={(e) => setNewCatInput(e.target.value)}
                  placeholder="e.g. data_structures"
                  className="flex-1 h-8.5 px-3 border border-slate-300 rounded-lg text-xs bg-white focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20 transition-colors"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddProjectCategory(catModalProj.id);
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => handleAddProjectCategory(catModalProj.id)}
                  disabled={isAddingCat || !newCatInput.trim()}
                  className="h-8.5 px-3.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg cursor-pointer transition-colors shrink-0"
                >
                  {isAddingCat ? 'Adding...' : '+ Add category'}
                </button>
              </div>
              <p className="mt-1 text-[10px] text-slate-400">
                Names are stored in snake_case (spaces and dashes become underscores).
              </p>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setIsCatModalOpen(false);
                  setCatModalProj(null);
                  setWeightSuccessMsg(null);
                  setCatError(null);
                }}
                className="h-9 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
