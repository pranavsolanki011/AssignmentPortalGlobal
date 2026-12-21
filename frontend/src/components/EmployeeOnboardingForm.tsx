import { useState, useEffect } from 'react';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { decodeToken } from '../utils';

interface EmployeeOnboardingFormProps {
  token: string;
  onLogout: () => void;
  onSuccess?: () => void;
}

export const EmployeeOnboardingForm: React.FC<EmployeeOnboardingFormProps> = ({ token, onLogout, onSuccess }) => {
  const currentUser = decodeToken(token);
  const currentRoleName = currentUser?.role || '';

  const [empFirstName, setEmpFirstName] = useState('');
  const [empLastName, setEmpLastName] = useState('');
  const [empEmail, setEmpEmail] = useState('');
  const [empUsername, setEmpUsername] = useState('');
  const [empPassword, setEmpPassword] = useState('');
  const [empRole, setEmpRole] = useState<number | ''>('');
  const [empDepartment, setEmpDepartment] = useState<number | ''>('');
  const [empProgramme, setEmpProgramme] = useState<number | ''>('');
  const [empProject, setEmpProject] = useState<number | ''>('');
  const [empParent, setEmpParent] = useState<number | ''>('');

  const [departments, setDepartments] = useState<{id: number, name: string}[]>([]);
  const [roles, setRoles] = useState<{id: number, name: string}[]>([]);
  const [programmes, setProgrammes] = useState<{id: number, name: string, projects: {id: number, name: string}[]}[]>([]);
  const [managers, setManagers] = useState<{id: number, name: string}[]>([]);

  const [isSubmittingEmployee, setIsSubmittingEmployee] = useState(false);
  const [employeeSubmitError, setEmployeeSubmitError] = useState<string | null>(null);
  const [employeeSubmitSuccess, setEmployeeSubmitSuccess] = useState(false);

  // Derive the selected role name from the roles array
  const selectedRoleName = roles.find(r => r.id === empRole)?.name || '';
  const isTaDepartment = departments.find(d => d.id === empDepartment)?.name.toLowerCase() === 'ta';
  const showProgramme = !isTaDepartment && selectedRoleName !== 'admin' && programmes.length > 0;
  const showProject = !isTaDepartment && selectedRoleName !== 'admin' && selectedRoleName !== 'manager';
  const showParentSelection = isTaDepartment && selectedRoleName === 'ta' && currentRoleName === 'admin';

  const generatePassword = () => {
    const chars =
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789@#$';

    let password = '';

    for (let i = 0; i < 12; i++) {
      password += chars.charAt(Math.floor(Math.random() * chars.length));
    }

    return password;
  };

  // Auto-generate username from full email
  useEffect(() => {
    const normalizedEmail = empEmail.trim().toLowerCase();
    if (normalizedEmail.includes('@')) {
      setEmpUsername(normalizedEmail);
    } else {
      setEmpUsername('');
    }
  }, [empEmail]);

  // Generate password on first load
  useEffect(() => {
    setEmpPassword(generatePassword());
  }, []);

  // Clear programme/project when role changes based on hierarchy
  useEffect(() => {
    if (!showProgramme) {
      setEmpProgramme('');
      setEmpProject('');
    } else if (!showProject) {
      setEmpProject('');
    }
  }, [selectedRoleName]);

  // Fetch department details dynamically
  useEffect(() => {
    const fetchDepartmentDetails = async () => {
      try {
        const response = await fetch('/api/auth/department-details', {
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
          const { departments, roles, programmes, managers } = data.data;

          if (departments) {
            setDepartments(departments);
            if (departments.length > 0) setEmpDepartment(departments[0].id);
          }

          if (roles) {
            setRoles(roles);
            if (roles.length > 0) setEmpRole(roles[0].id);
          }

          if (programmes) {
            setProgrammes(programmes);
            if (programmes.length > 0) {
              setEmpProgramme(programmes[0].id);
              const firstProgProjects = programmes[0].projects || [];
              if (firstProgProjects.length > 0) {
                setEmpProject(firstProgProjects[0].id);
              } else {
                setEmpProject('');
              }
            } else {
              setEmpProject('');
            }
          } else {
            setProgrammes([]);
            setEmpProgramme('');
            setEmpProject('');
          }

          if (managers) {
            setManagers(managers);
            if (managers.length > 0) setEmpParent(managers[0].id);
            else setEmpParent('');
          } else {
            setManagers([]);
            setEmpParent('');
          }
        }
      } catch (error) {
        console.error('Error fetching department details:', error);
      }
    };

    fetchDepartmentDetails();
  }, [token, onLogout]);

  const handleEmployeeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    setIsSubmittingEmployee(true);
    setEmployeeSubmitError(null);
    setEmployeeSubmitSuccess(false);

    try {
      const payload = {
        first_name: empFirstName.trim(),
        last_name: empLastName.trim() || undefined,
        email: empEmail.trim(),
        username: empUsername.trim(),
        password: empPassword.trim(),
        role_id: empRole,
        department_id: empDepartment || undefined,
        programme_id: showProgramme && empProgramme ? empProgramme : undefined,
        project_id: showProject && empProject ? empProject : undefined,
        parent_id: showParentSelection && empParent ? empParent : undefined,
      };

      const response = await fetch(
        '/api/auth/register',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            accept: 'application/json',
          },
          body: JSON.stringify(payload),
        }
      );

      if (response.status === 401) {
        onLogout();
        return;
      }

      const data = await response.json();

      if (data.success) {
        setEmployeeSubmitSuccess(true);

        setEmpFirstName('');
        setEmpLastName('');
        setEmpEmail('');
        setEmpUsername('');
        setEmpPassword(generatePassword());

        if (roles.length > 0) setEmpRole(roles[0].id);
        if (departments.length > 0) setEmpDepartment(departments[0].id);
        if (programmes.length > 0) {
          setEmpProgramme(programmes[0].id);
          const firstProgProjects = programmes[0].projects || [];
          if (firstProgProjects.length > 0) setEmpProject(firstProgProjects[0].id);
          else setEmpProject('');
        }
        if (managers.length > 0) setEmpParent(managers[0].id);
        else setEmpParent('');

        setTimeout(() => setEmployeeSubmitSuccess(false), 3000);
        onSuccess?.();
      } else {
        setEmployeeSubmitError(
          data.message || 'Failed to register employee.'
        );
      }
    } catch (err) {
      setEmployeeSubmitError('Error connecting to server.');
      console.error(err);
    } finally {
      setIsSubmittingEmployee(false);
    }
  };

  return (
    <div className="w-full">
      <form onSubmit={handleEmployeeSubmit} className="space-y-5">
        {employeeSubmitError && (
          <div className="bg-rose-50 border border-rose-100 text-rose-700 p-3 rounded-xl flex items-start gap-2.5 text-sm">
            <AlertCircle size={18} className="flex-shrink-0 mt-0.5" />
            <span>{employeeSubmitError}</span>
          </div>
        )}

        {employeeSubmitSuccess && (
          <div className="bg-emerald-50 border border-emerald-100 text-emerald-700 p-3 rounded-xl flex items-start gap-2.5 text-sm">
            <CheckCircle2 size={18} className="flex-shrink-0 mt-0.5" />
            <span>Employee registered successfully! Invite link has been prepared.</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="emp_first_name" className="block text-xs font-semibold text-slate-600 mb-1">
              First Name <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              id="emp_first_name"
              value={empFirstName}
              onChange={(e) => setEmpFirstName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl shadow-sm text-sm focus:outline-none focus:border-blue-500 transition-colors"
              placeholder="Jane"
              required
            />
          </div>

          <div>
            <label htmlFor="emp_last_name" className="block text-xs font-semibold text-slate-600 mb-1">
              Last Name
            </label>
            <input
              type="text"
              id="emp_last_name"
              value={empLastName}
              onChange={(e) => setEmpLastName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl shadow-sm text-sm focus:outline-none focus:border-blue-500 transition-colors"
              placeholder="Smith"
            />
          </div>
        </div>

        <div>
          <label htmlFor="emp_email" className="block text-xs font-semibold text-slate-600 mb-1">
            Work Email Address <span className="text-rose-500">*</span>
          </label>
          <input
            type="email"
            id="emp_email"
            value={empEmail}
            onChange={(e) => setEmpEmail(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-xl shadow-sm text-sm focus:outline-none focus:border-blue-500 transition-colors"
            placeholder="jane.smith@highspring.com"
            required
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="emp_username" className="block text-xs font-semibold text-slate-600 mb-1">
              Username
            </label>
            <input
              type="text"
              id="emp_username"
              value={empUsername}
              readOnly
              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-100 text-slate-500 font-mono text-xs cursor-not-allowed"
              placeholder="Auto-generated from email"
            />
          </div>

          <div>
            <label htmlFor="emp_role" className="block text-xs font-semibold text-slate-600 mb-1">
              Role <span className="text-rose-500">*</span>
            </label>
            <select
              id="emp_role"
              value={empRole}
              onChange={(e) => setEmpRole(Number(e.target.value))}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-500 transition-colors"
            >
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="emp_password" className="block text-xs font-semibold text-slate-600 mb-1">
              Initial Temporary Password
            </label>
            <input
              type="text"
              id="emp_password"
              value={empPassword}
              onChange={(e) => setEmpPassword(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono text-xs focus:outline-none focus:border-blue-500 transition-colors"
            />
          </div>

          {showProgramme && (
            <div>
              <label htmlFor="emp_programme" className="block text-xs font-semibold text-slate-600 mb-1">
                Programme
              </label>
              <select
                id="emp_programme"
                value={empProgramme}
                onChange={(e) => {
                  const newProg = Number(e.target.value);
                  setEmpProgramme(newProg);
                  const prog = programmes.find((p) => p.id === newProg);
                  const progProjects = prog?.projects || [];
                  setEmpProject(progProjects.length > 0 ? progProjects[0].id : '');
                }}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-500 transition-colors"
              >
                {programmes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {showProject && (empProgramme !== '' ? (programmes.find((p) => p.id === empProgramme)?.projects || []) : [])?.length > 0 && (
          <div>
            <label htmlFor="emp_project" className="block text-xs font-semibold text-slate-600 mb-1">
              Project
            </label>
            <select
              id="emp_project"
              value={empProject}
              onChange={(e) => setEmpProject(Number(e.target.value))}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-500 transition-colors"
            >
              {((empProgramme !== '' ? programmes.find((p) => p.id === empProgramme)?.projects : []) || []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {showParentSelection && (
          <div>
            <label htmlFor="emp_parent" className="block text-xs font-semibold text-slate-600 mb-1">
              Reporting Manager <span className="text-rose-500">*</span>
            </label>
            <select
              id="emp_parent"
              value={empParent}
              onChange={(e) => setEmpParent(Number(e.target.value))}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-500 transition-colors"
              required
            >
              {managers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-1.5">
          <div className="font-semibold text-slate-800">What each role can do</div>
          <div className="text-slate-600 leading-relaxed space-y-1">
            <div><strong className="text-slate-800">TA Recruiter</strong> — add candidates, send invites and test links.</div>
            <div><strong className="text-slate-800">Reviewer</strong> — grade subjective answers and publish scores.</div>
            <div><strong className="text-slate-800">Admin</strong> — everything above, plus managing portal access.</div>
          </div>
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={isSubmittingEmployee}
            className="w-full inline-flex justify-center items-center rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-600/20 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer disabled:opacity-50 transition-all"
          >
            {isSubmittingEmployee ? (
              <>
                <Loader2 className="animate-spin mr-2" size={16} />
                Sending Invite...
              </>
            ) : (
              'Send Invite & Register'
            )}
          </button>
        </div>
      </form>
    </div>
  );
};