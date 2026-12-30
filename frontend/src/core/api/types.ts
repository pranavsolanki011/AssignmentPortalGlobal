export interface ApiEnvelope<T = unknown> {
  success: boolean;
  status_code: number;
  message: string;
  data: T | null;
  error: string | null;
}

export class ApiError extends Error {
  statusCode: number;
  detail: string | null;

  constructor(message: string, statusCode: number, detail: string | null = null) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.detail = detail;
  }
}
