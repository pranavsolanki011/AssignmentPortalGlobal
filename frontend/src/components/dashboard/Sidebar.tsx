import {
  LayoutDashboard,
  Users,
  User as UserIcon,
  Home,
  FolderKanban,
  ClipboardCheck,
  X,
  Award,
  ShieldAlert,
} from 'lucide-react';
import type { DecodedToken } from '../../types';
import { LOGO_URL } from '../../utils';
import type { TabType } from './types';

interface SidebarProps {
  user: DecodedToken;
  isSidebarOpen: boolean;
  activeTab: TabType;
  isAdmin: boolean;
  isQaDepartment: boolean;
  isTaDepartment: boolean;
  isQaAdmin: boolean;
  onClose: () => void;
  onNavigate: (tab: TabType) => void;
  onLogout: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  user,
  isSidebarOpen,
  activeTab,
  isAdmin,
  isQaDepartment,
  isTaDepartment,
  isQaAdmin,
  onClose,
  onNavigate,
  onLogout,
}) => {
  const navItem = (
    label: string,
    icon: React.ReactNode,
    tab: TabType,
    i: number,
  ) => {
    const active = activeTab === tab;
    return (
      <button
        key={tab}
        onClick={() => {
          onNavigate(tab);
          onClose();
        }}
        style={{ ['--stagger-i' as string]: i }}
        className={`stagger-item btn-press relative flex items-center gap-3 w-full px-4 py-2.5 rounded-lg text-sm font-medium transition-colors duration-200 ${
          active
            ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/25 shadow-blue-600/10'
            : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
        }`}
      >
        {/* animated active indicator bar */}
        <span
          aria-hidden
          className={`absolute left-0 top-1/2 -translate-y-1/2 w-1 rounded-r-full bg-blue-400 transition-all duration-200 ${
            active ? 'h-5 opacity-100' : 'h-0 opacity-0'
          }`}
        />
        {icon}
        {label}
      </button>
    );
  };

  return (
    <>
      {isSidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/50 backdrop-blur-sm lg:hidden"
          onClick={onClose}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex flex-col w-64 shrink-0 ${
          isTaDepartment ? 'bg-slate-800' : 'bg-slate-900'
        } text-white transform transition-transform duration-300 lg:static lg:z-auto lg:translate-x-0 ${
          isSidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-6 py-5 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <img src={LOGO_URL} alt="Highspring" className="h-9 w-9 object-contain shrink-0" />
            <div>
              <h2 className="font-semibold text-sm leading-tight">Highspring</h2>
              <span className="text-xs text-slate-400">Assessments Portal</span>
            </div>
          </div>
          <button
            onClick={onClose}
            className="lg:hidden p-1 rounded-md hover:bg-slate-800 text-slate-400 hover:text-white"
          >
            <X size={18} />
          </button>
        </div>

        <div className="px-6 py-4 border-b border-slate-800 bg-slate-950/30">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 bg-slate-800 border border-slate-700 rounded-full flex items-center justify-center font-semibold text-blue-400">
              {user.username.charAt(0).toUpperCase()}
            </div>
            <div className="overflow-hidden">
              <p className="font-medium text-sm truncate text-slate-200">{user.username}</p>
              <div className="flex items-center gap-1">
                <span
                  className={`inline-block w-1.5 h-1.5 rounded-full ${
                    isAdmin ? 'bg-indigo-400' : 'bg-slate-400'
                  }`}
                />
                <span className="text-xs text-slate-400 capitalize">{user.role || 'employee'}</span>
              </div>
            </div>
          </div>
        </div>

        <nav className="flex-1 px-4 py-4 space-y-1 overflow-y-auto">
          {user.department === 'ta' &&
            navItem('Overview', <LayoutDashboard size={18} />, 'overview', 0)}
          {isQaDepartment &&
            navItem('Question Bank', <LayoutDashboard size={18} />, 'dashboard', 0)}
          {isQaDepartment &&
            navItem('Answer Verification', <ClipboardCheck size={18} />, 'verification', 1)}
          {isQaAdmin &&
            navItem('Programs & Projects', <FolderKanban size={18} />, 'programs', 2)}
          {['admin', 'manager', 'lead'].includes(user.role || '') &&
            navItem('Employee Management', <UserIcon size={18} />, 'employees', 3)}
          {user.department !== 'qa' &&
            navItem('Candidate Onboarding', <Users size={18} />, 'candidates', 4)}
          {user.department === 'ta' &&
            navItem('Results', <Award size={18} />, 'results', 5)}
          {user.department === 'ta' &&
            navItem('Flagged Candidates', <ShieldAlert size={18} />, 'flagged', 6)}
        </nav>

        <div className="p-4 border-t border-slate-800">
          <button
            onClick={onLogout}
            className="flex items-center gap-3 w-full px-4 py-2.5 rounded-lg text-sm font-medium text-slate-300 hover:bg-slate-800/70 hover:text-white transition-colors"
          >
            <Home size={18} />
            Home
          </button>
        </div>
      </aside>
    </>
  );
};
