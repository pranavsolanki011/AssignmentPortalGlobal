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

export type EmployeeRole = 'admin' | 'qa_admin' | 'ta_admin' | 'qa_manager' | 'ta_manager' | 'qa_lead' | 'ta' | 'user';

export interface DecodedToken {
  username: string;
  id: number;
  role?: string;
  department?: string;
  exp?: number;
  first_name?: string;
  last_name?: string;
  email?: string;
}
