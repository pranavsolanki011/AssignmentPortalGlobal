export interface Employee {
  id: number;
  first_name: string | null;
  last_name: string | null;
  email: string;
  username?: string;
  department_id?: number | null;
  department_name?: string | null;
  programme_id?: number | null;
  programme_name?: string | null;
  project_id?: number | null;
  project_name?: string | null;
  role_id?: number | null;
  role_name?: string | null;
  parent_id?: number | null;
  parent_name?: string | null;
  is_active?: boolean;
  created_at?: string | null;
}
