export const env = {
  API_BASE_URL: (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api',
  LOGOUT_REDIRECT_URL: (import.meta.env.VITE_LOGOUT_REDIRECT_URL as string | undefined) || '/',
};
