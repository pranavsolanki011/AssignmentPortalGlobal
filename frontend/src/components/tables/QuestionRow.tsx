import type { Question } from '../../types';
import { Edit, Eye, EyeOff, Code2 } from 'lucide-react';
import { Badge } from '../ui';

interface QuestionRowProps {
  question: Question;
  index?: number;
  onEdit: (question: Question) => void;
  onToggleActive: (id: number) => void;
  showDetails: boolean;
}

export const QuestionRow: React.FC<QuestionRowProps> = ({
  question,
  index = 0,
  onEdit,
  onToggleActive,
  showDetails
}) => (
  <tr
    className="stagger-item hover:bg-slate-50/55 transition-colors whitespace-nowrap"
    style={{ ['--stagger-i' as string]: index }}
  >
    <td className="px-6 py-4 font-mono font-bold text-slate-400">
      #{question.id}
    </td>

    <td className="px-6 py-4 min-w-[320px]">
      <div
        className="font-medium text-slate-800 break-words whitespace-normal"
        title={question.question}
      >
        {question.question}
      </div>
    </td>

    <td className="px-6 py-4 min-w-[220px]">
      {question.question_url ? (
        /^https?:\/\//i.test(question.question_url) ? (
          <a
            href={question.question_url}
            target="_blank"
            rel="noreferrer"
            className="text-blue-600 hover:text-blue-800 underline break-all"
            title={question.question_url}
          >
            {question.question_url}
          </a>
        ) : (
          <span className="text-slate-500 break-words whitespace-normal" title={question.question_url}>
            {question.question_url}
          </span>
        )
      ) : (
        <span className="text-slate-300">—</span>
      )}
    </td>

    <td className="px-6 py-4 text-sm text-slate-700 capitalize min-w-[180px]">
      {question.question_category?.split('_').join(' ')}
    </td>

    <td className="px-6 py-4 min-w-[140px]">
      <Badge
        tone={
          question.difficulty_level === 'easy'
            ? 'green'
            : question.difficulty_level === 'medium'
            ? 'amber'
            : 'red'
        }
        withDot
      >
        {question.difficulty_level?.toUpperCase()}
      </Badge>
    </td>

    <td className="px-6 py-4 min-w-[140px]">
      <Badge
        tone={
          question.question_type === 'objective'
            ? 'blue'
            : question.question_type === 'code'
            ? 'cyan'
            : 'amber'
        }
      >
        {question.question_type === 'code' && <Code2 size={12} />}
        <span className="capitalize">{question.question_type}</span>
      </Badge>
    </td>

    <td className="px-6 py-4 min-w-[100px]">
      <Badge tone="grey" className="mono font-bold">
        {question.marks ?? 1} mark{(question.marks ?? 1) !== 1 ? 's' : ''}
      </Badge>
    </td>

    <td className="px-6 py-4 min-w-[140px]">
      <span className="inline-flex font-mono text-xs bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md text-slate-600 uppercase">
        {question.project_name}
      </span>
    </td>

    <td className="px-6 py-4 font-semibold text-xs text-slate-500 min-w-[120px]">
      {question.programme_name}
    </td>

    {showDetails && (
      <>
        <td className="px-6 py-4 text-slate-500 font-medium min-w-[250px] whitespace-normal">
          {question.options && question.options.length > 0 ? (
            <div className="space-y-1">
              {question.options.map((option, index) => (
                <div
                  key={index}
                  className="bg-slate-100 border border-slate-200 rounded px-2 py-1 text-xs"
                >
                  {option}
                </div>
              ))}
            </div>
          ) : (
            '0 options'
          )}
        </td>

        <td className="px-6 py-4 min-w-[250px] whitespace-normal">
          <div
            className="font-medium text-emerald-600 bg-emerald-50 border border-emerald-100 px-2 py-1 rounded text-xs inline-block break-words"
            title={question.correct_answer || undefined}
          >
            {question.correct_answer}
          </div>
        </td>
      </>
    )}

    <td className="px-6 py-3.5 min-w-[120px]">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onEdit(question)}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#E5E9F0] bg-white text-slate-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-600 transition-colors cursor-pointer"
          title="Edit"
          aria-label="Edit question"
        >
          <Edit size={14} />
        </button>

        <button
          type="button"
          onClick={() => onToggleActive(question.id)}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#E5E9F0] bg-white text-slate-600 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer"
          title={question.is_active ? 'Deactivate' : 'Activate'}
          aria-label={question.is_active ? 'Deactivate question' : 'Activate question'}
        >
          {question.is_active ? (
            <EyeOff size={14} />
          ) : (
            <Eye size={14} />
          )}
        </button>
      </div>
    </td>
  </tr>
);
