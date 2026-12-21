export interface Question {
  id: number;
  question: string;
  question_url: string;
  question_category: string;
  programme_id: number;
  project_id: number;
  programme_name: string;
  project_name: string;
  question_type: 'objective' | 'subjective' | 'code';
  marks: number;
  options: string[] | null;
  correct_answer: string | null;
  difficulty_level: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}
