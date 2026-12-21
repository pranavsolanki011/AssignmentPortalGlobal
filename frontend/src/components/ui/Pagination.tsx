import { useMemo } from 'react';
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';

export const DEFAULT_PAGE_SIZE = 10;
export const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const;

export interface PaginationProps {
  currentPage: number;
  pageSize: number;
  totalItems: number;
  totalPages?: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  itemLabel?: string;
  pageSizeOptions?: readonly number[];
  isLoading?: boolean;
  className?: string;
}

function getPageNumbers(currentPage: number, totalPages: number): (number | 'ellipsis')[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  const pages: (number | 'ellipsis')[] = [1];
  const left = Math.max(2, currentPage - 1);
  const right = Math.min(totalPages - 1, currentPage + 1);

  if (left > 2) {
    pages.push('ellipsis');
  }

  for (let p = left; p <= right; p += 1) {
    pages.push(p);
  }

  if (right < totalPages - 1) {
    pages.push('ellipsis');
  }

  pages.push(totalPages);
  return pages;
}

export const Pagination: React.FC<PaginationProps> = ({
  currentPage,
  pageSize,
  totalItems,
  totalPages: totalPagesProp,
  onPageChange,
  onPageSizeChange,
  itemLabel = 'records',
  pageSizeOptions = PAGE_SIZE_OPTIONS,
  isLoading = false,
  className = '',
}) => {
  const computedTotalPages = Math.max(
    1,
    totalPagesProp ?? Math.ceil(totalItems / Math.max(1, pageSize))
  );
  const safePage = Math.min(Math.max(1, currentPage), computedTotalPages);
  const startItem = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endItem = totalItems === 0 ? 0 : Math.min(totalItems, safePage * pageSize);

  const pageNumbers = useMemo(
    () => getPageNumbers(safePage, computedTotalPages),
    [safePage, computedTotalPages]
  );

  if (totalItems === 0) return null;

  return (
    <div
      className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-4 sm:px-6 py-3.5 bg-slate-50/70 border-t border-[#E5E9F0] ${className}`}
    >
      {/* Left: record range, total records, and page-size selector */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5 tabular-nums">
          <span>
            Showing <span className="font-semibold text-slate-700">{startItem}</span>–
            <span className="font-semibold text-slate-700">{endItem}</span> of{' '}
            <span className="font-semibold text-slate-700">{totalItems}</span> {itemLabel}
            {' · '}Page <span className="font-semibold text-slate-700">{safePage}</span> of{' '}
            <span className="font-semibold text-slate-700">{computedTotalPages}</span>
          </span>
          {isLoading && (
            <Loader2 size={13} className="animate-spin text-blue-600 shrink-0" aria-label="Loading page" />
          )}
        </span>

        {onPageSizeChange && (
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-500">
            <span>Rows:</span>
            <select
              aria-label="Rows per page"
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 focus:outline-none focus:border-blue-500 cursor-pointer"
            >
              {pageSizeOptions.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {/* Right: Previous, numbered pages, Next */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => {
            if (!isLoading) onPageChange(Math.max(1, safePage - 1));
          }}
          disabled={safePage <= 1}
          aria-busy={isLoading}
          className="btn-secondary !px-2.5 !py-1.5 !text-xs disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <ChevronLeft size={14} />
          <span className="hidden xs:inline">Previous</span>
        </button>

        <div className="flex items-center gap-1">
          {pageNumbers.map((item, idx) =>
            item === 'ellipsis' ? (
              <span
                key={`ellipsis-${idx}`}
                className="px-1.5 text-xs text-slate-400 select-none"
                aria-hidden="true"
              >
                …
              </span>
            ) : (
              <button
                key={item}
                type="button"
                onClick={() => {
                  if (!isLoading && item !== safePage) onPageChange(item);
                }}
                aria-current={item === safePage ? 'page' : undefined}
                aria-busy={isLoading}
                className={`min-w-[28px] h-7 px-2 rounded-lg text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                  item === safePage
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {item}
              </button>
            )
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            if (!isLoading) onPageChange(Math.min(computedTotalPages, safePage + 1));
          }}
          disabled={safePage >= computedTotalPages}
          aria-busy={isLoading}
          className="btn-secondary !px-2.5 !py-1.5 !text-xs disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <span className="hidden xs:inline">Next</span>
          <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
};
