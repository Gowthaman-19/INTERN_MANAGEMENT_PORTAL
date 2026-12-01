# SpireX Foundation — Internship Management Portal (Foundation + Core Task Loop)

This is the initial foundation (Phase 1 & Phase 2) of the **SpireX Foundation Internship Management Portal**, built with:
- **Backend**: Node.js, Express, JWT Authentication, Role-Based Access Control (Admin / Mentor / Student), and built-in SQLite (`node:sqlite`).
- **Frontend**: React, Vite, and Tailwind CSS.

## Running Locally

### 1. Start the Backend API
```bash
cd server
npm run dev
```
The API runs on `http://localhost:5000` and automatically initializes & seeds `server/data/spirex.db`.

### 2. Start the Frontend
```bash
cd client
npm run dev
```
The app runs on `http://localhost:5173` (proxying `/api` to `http://localhost:5000`).

## Demo Accounts (Seeded Automatically)
- **Admin**: `admin@spirex.org` / `Admin@123`
- **Mentor**: `mentor@spirex.org` / `Mentor@123`
- **Student 1**: `aarav@spirex.org` / `Student@123` (`SPX-2026-001`)
- **Student 2**: `diya@spirex.org` / `Student@123` (`SPX-2026-002`)
- **Student 3**: `rohan@spirex.org` / `Student@123` (`SPX-2026-003`)
