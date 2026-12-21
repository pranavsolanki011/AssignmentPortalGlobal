import type { DecodedToken } from '../../types';

export type TabType =
  | 'overview'
  | 'dashboard'
  | 'candidates'
  | 'employees'
  | 'profile'
  | 'settings'
  | 'programs'
  | 'verification'
  | 'results'
  | 'flagged';

export interface DashboardProps {
  user: DecodedToken;
  token: string;
  onLogout: () => void;
}
