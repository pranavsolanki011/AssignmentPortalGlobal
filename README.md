# Assignment Portal

Welcome to the **Assignment Portal** project repository. This guide provides step-by-step instructions to set up, configure, and run both the **Backend** (FastAPI) and **Frontend** (React + Vite) on your local machine.

---

## 🛠️ Prerequisites

Before running the application, make sure you have the following installed:
- **Python** (v3.11 or higher)
- **Node.js** (v20+ or v22+ / LTS v24+)
- **PostgreSQL** database service running locally

---

## ⚙️ Environment Setup (.env)

Ensure you have a `.env` file created in the `backend/` directory with your required environment variables (database credentials, secret keys, SMTP settings, etc.).

### Environment & Outbound Email Handling
Outbound email delivery is strictly governed by the `ENVIRONMENT` setting:
- **`ENVIRONMENT=local`** (Default): Outbound emails are **never** sent under any circumstance, completely preventing accidental notifications during local testing. Emails are safely suppressed and logged to the console.
- **`ENVIRONMENT=testing`** (or `staging`): Emails are dispatched using testing environment configuration (with optional `TESTING_SMTP_*` overrides and `TESTING_BASE_URL`).
- **`ENVIRONMENT=production`** (or `prod`): Emails are dispatched normally using production configuration (`SMTP_*` and `PRODUCTION_BASE_URL`).
- **`EMAIL_SENDING_ENABLED`**: In testing and production, setting this to `false` serves as an emergency kill-switch to temporarily disable mail dispatch.

---

## 🚀 How to Run

### 1. Running the Backend (FastAPI)

1. Open a terminal and navigate to the `backend` directory:
   ```bash
   cd backend
   ```

2. Activate the Python virtual environment:
   ```bash
   source venv/bin/activate
   ```

3. Start the FastAPI backend server:
   ```bash
   uvicorn main:app --reload --port 8000
   ```

   - **Backend API URL**: `http://127.0.0.1:8000`
   - **Interactive API Docs (Swagger)**: `http://127.0.0.1:8000/docs`

---

### 2. Running the Frontend (React + Vite)

1. Open a **new** terminal tab or window and navigate to the `frontend` directory:
   ```bash
   cd frontend
   ```

2. (Optional) Install dependencies if running for the first time:
   ```bash
   npm install
   ```

3. Start the Vite development server:
   ```bash
   npm run dev -- --port 5174
   ```

   - **Frontend Application URL**: `http://127.0.0.1:5174`

---

## 🛑 Stopping the Servers

To stop either server, press `CTRL + C` in the corresponding terminal window.