import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, FileSpreadsheet, Download, CheckCircle2, Clock, Mail, AlertCircle, Search } from 'lucide-react';
import { toast } from 'react-hot-toast';

export interface ProgrammeProjectItem {
  id: number;
  name: string;
}

export interface CandidateLinkStatusRow {
  cid: number;
  name: string;
  google_id: string;
  highspring_id: string;
  registration_status: string;
  project_statuses: Record<string, string>;
}

export interface ProgrammeSummaryData {
  programme: {
    id: number;
    name: string;
  };
  projects: ProgrammeProjectItem[];
  candidates: CandidateLinkStatusRow[];
  total_records: number;
}

interface ProgrammeSummaryModalProps {
  data: ProgrammeSummaryData;
  onClose: () => void;
}

export const ProgrammeSummaryModal: React.FC<ProgrammeSummaryModalProps> = ({ data, onClose }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);

    const scrollContainers = Array.from(
      document.querySelectorAll<HTMLElement>('main, #root, body')
    );
    const prevOverflows = scrollContainers.map((el) => ({
      el,
      overflow: el.style.overflow,
    }));
    scrollContainers.forEach((el) => {
      el.style.overflow = 'hidden';
    });

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      prevOverflows.forEach(({ el, overflow }) => {
        el.style.overflow = overflow;
      });
    };
  }, [onClose]);

  // Filter candidates by search term
  const filteredCandidates = data.candidates.filter((c) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      c.name.toLowerCase().includes(q) ||
      c.google_id.toLowerCase().includes(q) ||
      c.highspring_id.toLowerCase().includes(q) ||
      c.registration_status.toLowerCase().includes(q)
    );
  });

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'Test Completed':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 size={12} className="text-emerald-600" />
            Test Completed
          </span>
        );
      case 'Test Link Sent':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
            <Mail size={12} className="text-blue-600" />
            Test Link Sent
          </span>
        );
      case 'Test In Progress':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-purple-50 text-purple-700 border border-purple-200">
            <Clock size={12} className="text-purple-600" />
            Test In Progress
          </span>
        );
      case 'Registration Link Sent':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
            <Mail size={12} className="text-amber-600" />
            Registration Link Sent
          </span>
        );
      case 'Registration Link Pending':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-orange-50 text-orange-700 border border-orange-200">
            <AlertCircle size={12} className="text-orange-600" />
            Registration Link Pending
          </span>
        );
      case 'Test Link Pending':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
            <Clock size={12} className="text-slate-500" />
            Test Link Pending
          </span>
        );
      default:
        return (
          <span className="text-slate-400 text-xs italic">
            Not Assigned
          </span>
        );
    }
  };

  const handleExportExcel = async () => {
    try {
      setIsExporting(true);
      const XLSX = await import('xlsx');
      const workbook = XLSX.utils.book_new();

      // Exactly formatted:
      // Name, Highspring ID, Registration status, <Project 1>, <Project 2>, ...
      const exportRows = data.candidates.map((c) => {
        const row: Record<string, string> = {
          'Name': c.name,
          'Highspring ID': c.highspring_id,
          'Registration Status': c.registration_status,
        };

        // Each project will have a separate column indicating link status
        data.projects.forEach((proj) => {
          row[proj.name] = c.project_statuses[String(proj.id)] || 'Not Assigned';
        });

        return row;
      });

      const worksheet = XLSX.utils.json_to_sheet(exportRows);
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Participants');

      const safeProgName = data.programme.name.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
      const filename = `${safeProgName}_participant_link_status_${new Date().toISOString().slice(0, 10)}.xlsx`;
      XLSX.writeFile(workbook, filename);
      toast.success(`Exported ${exportRows.length} rows to ${filename}`);
    } catch (err) {
      console.error(err);
      toast.error('Failed to export Excel file');
    } finally {
      setIsExporting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-6 bg-slate-900/60 backdrop-blur-xs animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={`${data.programme.name} — Project Summary`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-[calc(100vw-1.5rem)] sm:max-w-6xl max-h-[90vh] bg-white rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-slate-200">
        
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-slate-200 bg-gradient-to-r from-blue-50/70 via-white to-white flex-wrap shrink-0">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shadow-xs">
              <FileSpreadsheet size={20} />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-slate-900 font-heading capitalize">
                  {data.programme.name} — Project Summary
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-xs font-semibold mono">
                  ID: {data.programme.id}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Track whether participants have been sent a registration link or test link across each project.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleExportExcel}
              disabled={isExporting}
              className="btn-primary !h-9 !px-4 !text-xs"
            >
              <Download size={15} />
              {isExporting ? 'Downloading...' : 'Download'}
            </button>
            <button
              onClick={onClose}
              className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="flex items-center justify-between px-6 py-3 bg-slate-50 border-b border-slate-200 flex-wrap gap-3">
          <div className="relative w-72">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search by name, ID, or email..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 bg-white placeholder:text-slate-400 focus:outline-hidden focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div className="flex items-center gap-4 text-xs text-slate-500">
            <span>
              Total Participants: <strong className="text-slate-800">{filteredCandidates.length}</strong>
            </span>
            <span>
              Projects in Programme: <strong className="text-slate-800">{data.projects.length}</strong>
            </span>
          </div>
        </div>

        {/* Modal Table Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6">
          {filteredCandidates.length === 0 ? (
            <div className="text-center py-16 text-slate-400 text-sm">
              No participants found matching the criteria.
            </div>
          ) : (
            <div className="border border-slate-200 rounded-xl overflow-x-auto shadow-xs">
              <table className="min-w-full w-max text-left text-xs border-collapse">
                <thead className="bg-slate-50 text-slate-600 uppercase font-semibold border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 sticky top-0 left-0 bg-slate-50 z-20 border-r border-slate-200 min-w-[200px]">
                      Name
                    </th>
                    <th className="px-4 py-3 sticky top-0 bg-slate-50 z-10 min-w-[120px] whitespace-nowrap">Highspring ID</th>
                    <th className="px-4 py-3 sticky top-0 bg-slate-50 z-10 min-w-[140px] whitespace-nowrap">Registration Status</th>
                    {data.projects.map((proj) => (
                      <th key={proj.id} className="px-4 py-3 sticky top-0 bg-slate-50 z-10 capitalize min-w-[180px] whitespace-nowrap">
                        {proj.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCandidates.map((cand) => (
                    <tr key={cand.cid} className="group hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-3.5 sticky left-0 bg-white group-hover:bg-slate-50 z-10 border-r border-slate-200 transition-colors">
                        <div className="font-semibold text-slate-900 text-[13px]">{cand.name}</div>
                        <div className="text-[11px] text-slate-400 font-mono">{cand.google_id}</div>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-slate-700 font-semibold">
                        {cand.highspring_id}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                            cand.registration_status === 'Registered'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-amber-50 text-amber-700 border border-amber-200'
                          }`}
                        >
                          {cand.registration_status}
                        </span>
                      </td>
                      {data.projects.map((proj) => {
                        const status = cand.project_statuses[String(proj.id)] || 'Not Assigned';
                        return (
                          <td key={proj.id} className="px-4 py-3.5 whitespace-nowrap">
                            {getStatusBadge(status)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-500">
          <span>
            Columns indicate whether a <strong>Registration Link</strong> (if not registered) or <strong>Test Link</strong> (if registered) has been sent for each project.
          </span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl border border-slate-200 bg-white font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>

      </div>
    </div>,
    document.body
  );
};
