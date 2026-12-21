import { useState } from 'react';
import type { Employee } from '../../types';
import { Check, Copy } from 'lucide-react';
import { Badge } from '../ui';

const formatDate = (value?: string | null) => {
  if (!value) return '—';
  return new Date(value).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};

interface EmployeeRowProps {
  employee: Employee;
  index?: number;
  department?: string;
}

export const EmployeeRow: React.FC<EmployeeRowProps> = ({ employee, index = 0, department }) => {
  const isQa = department?.toLowerCase() === 'qa';
  const isTa = department?.toLowerCase() === 'ta';
  const [copied, setCopied] = useState(false);
  const fullName = [employee.first_name, employee.last_name].filter(Boolean).join(' ') || employee.username || '—';
  const initials = fullName
    .split(' ')
    .map((part) => part.charAt(0))
    .join('')
    .toUpperCase()
    .slice(0, 2) || 'E';

  const copyEmail = async () => {
    if (employee.email) {
      await navigator.clipboard.writeText(employee.email);
      setCopied(true);
      setTimeout(() => setCopied(false), 800);
    }
  };

  return (
    <tr
      className="stagger-item hover:bg-[#F8FAFC] transition-colors whitespace-nowrap"
      style={{ ['--stagger-i' as string]: index }}
    >
      <td className="px-6 py-3.5">
        <div className="flex items-center gap-3">
          <span
            className="w-8 h-8 rounded-full flex items-center justify-center font-semibold text-xs text-[#0F44D8] bg-[#E4EDFF] border border-[#CFDDFB] shrink-0 font-heading"
          >
            {initials}
          </span>
          <div>
            <div className="font-medium text-[#0B1F3A]">{fullName}</div>
            <div className="mono text-xs text-slate-500">{employee.email}</div>
          </div>
        </div>
      </td>

      <td className="px-6 py-4">
        <Badge tone="blue" className="font-semibold">
          {employee.role_name || '—'}
        </Badge>
      </td>

      {!isTa && (
        <td className="px-6 py-4">
          <div className="font-semibold text-slate-800">{employee.programme_name || '—'}</div>
          <div className="text-slate-400 text-xs font-mono">{employee.project_name || 'No project'}</div>
        </td>
      )}

      {!isQa && (
        <td className="px-6 py-4">
          <Badge tone="grey">
            {employee.parent_name || '—'}
          </Badge>
        </td>
      )}

      <td className="px-6 py-4">
        <Badge tone="green" withDot>
          Active
        </Badge>
      </td>

      <td className="px-6 py-4 text-slate-500 text-xs font-medium">
        {formatDate(employee.created_at)}
      </td>

      <td className="px-6 py-4 text-right">
        <div className="row-actions flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={copyEmail}
            className={`act relative w-8 h-8 rounded-lg border bg-white inline-flex items-center justify-center cursor-pointer shadow-sm transition-colors ${
              copied
                ? 'border-emerald-300 bg-emerald-50 text-emerald-600'
                : 'border-slate-200 hover:bg-slate-50 hover:text-blue-600 text-slate-500'
            }`}
            title={copied ? 'Email copied' : 'Copy email'}
          >
            {copied ? <Check size={15} /> : <Copy size={15} />}
            {copied && (
              <span className="absolute right-full mr-2 top-1/2 -translate-y-1/2 z-20 px-2 py-1 rounded bg-slate-900 text-white text-[10px] font-semibold whitespace-nowrap shadow-lg">
                Email copied
              </span>
            )}
          </button>
        </div>
      </td>
    </tr>
  );
};

