import type { AuthPrincipal } from '../core/auth/types';

export interface AuthResponse {
  success: boolean;
  status_code: number;
  message: string;
  data: {
    access_token: string;
    token_type: string;
  } | null;
  error: string | null;
}

export interface ApiResponse<T> {
  success: boolean;
  status_code: number;
  message: string;
  data: T | null;
  error: string | null;
}

export type EmployeeRole =
  | 'ORG_ADMIN'
  | 'TA_ADMIN'
  | 'QA_ADMIN'
  | 'MANAGER'
  | 'LEAD'
  | 'TA'
  | 'EVALUATOR'
  | 'admin'
  | 'qa_admin'
  | 'ta_admin'
  | 'qa_manager'
  | 'ta_manager'
  | 'qa_lead'
  | 'ta'
  | 'user';

export interface DecodedToken extends Partial<AuthPrincipal> {
  user_id?: string;
  email?: string;
  full_name?: string;
  username?: string;
  id?: string | number;
  role?: string;
  department?: string;
  exp?: number;
  first_name?: string;
  last_name?: string;
}
