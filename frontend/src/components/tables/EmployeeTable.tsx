import type { Employee } from '../../types';

import { EmployeeRow } from './EmployeeRow';

interface EmployeeTableProps {
  employees: Employee[];
  department?: string;
  isLoading?: boolean;
}

export const EmployeeTable: React.FC<EmployeeTableProps> = ({
  employees,
  department,
  isLoading = false,
}) => {
  const isQa = department?.toLowerCase() === 'qa';
  const isTa = department?.toLowerCase() === 'ta';

  return (
    <div className="w-full overflow-x-auto">
      <table className="min-w-[1000px] w-full text-left border-collapse">
        <thead>
          <tr className="bg-[#F8FAFC] text-slate-500 text-[11px] font-semibold border-b border-[#E5E9F0] uppercase tracking-wider whitespace-nowrap">
            <th scope="col" className="px-6 py-3">Employee</th>
            <th scope="col" className="px-6 py-3 min-w-[140px]">Role</th>
            {!isTa && <th scope="col" className="px-6 py-3 min-w-[160px]">Programme / Project</th>}
            {!isQa && <th scope="col" className="px-6 py-3 min-w-[160px]">Reporting Manager</th>}
            <th scope="col" className="px-6 py-3 min-w-[120px]">Status</th>
            <th scope="col" className="px-6 py-3 min-w-[140px]">Created</th>
            <th scope="col" className="px-6 py-3 text-right min-w-[100px]">Actions</th>
          </tr>
        </thead>

        <tbody className={`divide-y divide-[#E5E9F0] text-sm transition-opacity duration-150 ${isLoading ? 'opacity-60 pointer-events-none' : ''}`}>
          {employees.map((e, i) => (
            <EmployeeRow key={e.id} index={i} employee={e} department={department} />
          ))}
        </tbody>
      </table>
    </div>
  );
};

