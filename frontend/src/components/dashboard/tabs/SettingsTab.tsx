import { Settings as SettingsIcon } from 'lucide-react';

export const SettingsTab: React.FC = () => {
  return (
    <div className="card-surface p-10 text-center max-w-xl mx-auto mt-10 animate-fade-up">
      <div className="mx-auto h-12 w-12 bg-[#E4EDFF] text-[#0F44D8] rounded-xl flex items-center justify-center mb-5">
        <SettingsIcon size={22} />
      </div>
      <h2 className="font-heading text-lg font-semibold text-[#0B1F3A] mb-1.5">Portal Settings</h2>
      <p className="text-sm text-slate-500 mb-5 leading-relaxed max-w-md mx-auto">
        Configure user account options, notifications, and environment credentials. This area is currently under development.
      </p>
      <span className="chip chip-amber">
        Coming Soon
      </span>
    </div>
  );
};
