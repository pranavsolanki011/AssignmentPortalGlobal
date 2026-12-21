import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Toaster, toast } from 'react-hot-toast'
import './index.css'
import App from './App.tsx'

// Universal fetch interceptor for toast notifications
const originalFetch = window.fetch;
window.fetch = async (input, init) => {
  let method = 'GET';
  if (init && init.method) {
    method = init.method.toUpperCase();
  } else if (input instanceof Request) {
    method = input.method.toUpperCase();
  }
  
  // Call original fetch
  const response = await originalFetch(input, init);
  
  // Show toasts for non-GET operations (POST, PUT, PATCH, DELETE)
  if (method !== 'GET') {
    try {
      // Clone response to read json without consuming it for the caller
      const clone = response.clone();
      
      const contentType = clone.headers.get('content-type');
      if (contentType && contentType.includes('application/json')) {
        const data = await clone.json();
        
        if (data && typeof data === 'object') {
          if (response.ok && data.success !== false) {
             if (data.message) {
               toast.success(data.message, { className: 'hs-toast-success' });
             }
          } else {
             const errorMsg = data.error || data.message || data.detail || 'An error occurred';
             toast.error(typeof errorMsg === 'string' ? errorMsg : 'An error occurred', { className: 'hs-toast-error' });
          }
        }
      } else if (!response.ok) {
         toast.error(`Error: ${response.status} ${response.statusText}`, { className: 'hs-toast-error' });
      }
    } catch (e) {
      // If parsing fails, do nothing
    }
  }
  
  return response;
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Toaster position="top-right" containerClassName="hs-toaster" />
    <App />
  </StrictMode>,
)
