import { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import type { DecodedToken } from '../../../types';

interface ProfileTabProps {
  user: DecodedToken;
  token: string;
}

export const ProfileTab: React.FC<ProfileTabProps> = ({ user, token }) => {
  const [copied, setCopied] = useState(false);

  const copyToClipboard = () => {
    navigator.clipboard.writeText(token);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="max-w-xl mx-auto mt-6">
      <div className="card-surface p-7 sm:p-8 animate-fade-up">
        <div className="flex items-center gap-4 pb-6 border-b border-[#E5E9F0]">
          <div className="h-12 w-12 bg-emerald-50 text-emerald-600 rounded-xl flex items-center justify-center border border-emerald-200 shrink-0">
            <CheckCircle2 size={24} />
          </div>
          <div>
            <h2 className="font-heading text-lg font-semibold text-[#0B1F3A]">Authenticated Session</h2>
            <p className="text-slate-500 text-sm">Active session details and access credentials</p>
          </div>
        </div>

        <div className="mt-6 space-y-5">
          <div className="bg-[#F8FAFC] rounded-lg px-4 py-1 text-sm border border-[#E5E9F0] divide-y divide-[#E5E9F0]">
            <div className="flex justify-between items-center py-3">
              <span className="text-slate-500 font-medium">Username</span>
              <span className="text-[#0B1F3A] font-semibold">{user.username}</span>
            </div>
            <div className="flex justify-between items-center py-3">
              <span className="text-slate-500 font-medium">User ID</span>
              <span className="text-slate-800 font-mono text-xs">{user.id}</span>
            </div>
            <div className="flex justify-between items-center py-3">
              <span className="text-slate-500 font-medium">User Role</span>
              <span className="text-slate-800 font-medium capitalize">{user.role || 'employee'}</span>
            </div>
            <div className="flex justify-between items-center py-3">
              <span className="text-slate-500 font-medium">Session Status</span>
              <span className="chip chip-green">
                <span className="dot" />
                Active
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Access JWT Token</label>
              <button
                onClick={copyToClipboard}
                className="text-xs text-[#1B5CFF] hover:text-[#0F44D8] transition-colors font-medium cursor-pointer"
              >
                {copied ? 'Copied!' : 'Copy Token'}
              </button>
            </div>
            <div className="bg-slate-900 rounded-lg p-3.5 font-mono text-xs text-slate-300 break-all select-all max-h-28 overflow-y-auto border border-slate-800">
              {token}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
