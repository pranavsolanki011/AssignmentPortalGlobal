export type Question = {
  id: number;
  question: string;
  question_url?: string;
  question_type: string;
  difficulty_level?: string;
  options: string[] | Record<string, string> | string | null;
  answer?: string;
};

export interface CandidateTestProps {
  cid: number | null;
  token: string | null;
}

export interface TestConfig {
  total_questions: number;
  duration_minutes: number;
  duration_seconds: number;
  programme_id?: number | null;
  programme_name?: string | null;
  project_id?: number | null;
  project_name?: string | null;
}