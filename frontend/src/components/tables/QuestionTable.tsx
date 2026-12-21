import type { Question } from '../../types';
import { QuestionRow } from './QuestionRow';

interface QuestionTableProps {
  questions: Question[];
  onEdit: (question: Question) => void;
  onToggleActive: (id: number) => void;
  showDetails: boolean;
  isLoading?: boolean;
}

export const QuestionTable: React.FC<QuestionTableProps> = ({
  questions,
  onEdit,
  onToggleActive,
  showDetails,
  isLoading = false,
}) => {
  return (
    <div className="w-full overflow-x-auto">
      <table className="min-w-[1600px] w-full text-left border-collapse">
        <thead>
          <tr className="bg-[#F8FAFC] text-slate-500 text-[11px] font-semibold uppercase tracking-wider border-b border-[#E5E9F0] whitespace-nowrap">
            <th scope="col" className="px-6 py-3">ID</th>
            <th scope="col" className="px-6 py-3 min-w-[320px]">
              Question Statement
            </th>
            <th scope="col" className="px-6 py-3 min-w-[220px]">Question URL</th>
            <th scope="col" className="px-6 py-3 min-w-[180px]">Category</th>
            <th scope="col" className="px-6 py-3 min-w-[140px]">Difficulty</th>
            <th scope="col" className="px-6 py-3 min-w-[140px]">Type</th>
            <th scope="col" className="px-6 py-3 min-w-[100px]">Marks</th>
            <th scope="col" className="px-6 py-3 min-w-[140px]">Project</th>
            <th scope="col" className="px-6 py-3 min-w-[120px]">Programme</th>

            {showDetails && (
              <>
                <th scope="col" className="px-6 py-3 min-w-[250px]">Options</th>
                <th scope="col" className="px-6 py-3 min-w-[250px]">
                  Correct Answer
                </th>
              </>
            )}

            <th scope="col" className="px-6 py-3 min-w-[120px]">Actions</th>
          </tr>
        </thead>

        <tbody className={`divide-y divide-[#E5E9F0] text-sm transition-opacity duration-150 ${isLoading ? 'opacity-60 pointer-events-none' : ''}`}>
          {(Array.isArray(questions) ? questions : []).map((q, i) => (
            <QuestionRow
              key={q.id}
              index={i}
              question={q}
              onEdit={onEdit}
              onToggleActive={onToggleActive}
              showDetails={showDetails}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
};
