# DriveFlow — Hybrid Cloud Workspace & AI Document Assistant

DriveFlow is a full-stack cloud file management platform and mobile app built with **Next.js (App Router)**, **Node.js / Express / TypeScript**, **MongoDB**, **Redis**, **Backblaze B2 + Google Drive** hybrid storage, **Cloudflare Worker** 50/50 load balancing, and **Capacitor Android**.

---

## ✨ Key Features

- **Hybrid Cloud Storage:** Store, preview, organize, and stream files across **Backblaze B2** (S3-compatible) and **Google Drive**, with admin-controlled storage visibility (`b2`, `gdrive`, or `both`) and per-file/folder hiding.
- **Role-Based Workspaces:** Dedicated **User** and **Admin** dashboards with registration approval workflows, user suspension, activity logs, and storage analytics.
- **DriveFlow AI Assistant:**
  - Cloud-aware Q&A over accessible folders/files and inline content extraction for **PDF, DOCX, TXT/Code, and Google Docs**.
  - On-demand visual **Flowcharts**, **Circular Trees/Graphs**, and **Cisco-style Network Topologies** on an animated SVG grid canvas.
  - **24-hour Redis chat persistence** synced with per-user daily quota (`20/24h` for users, unlimited for admins), multi-model Gemini load balancing + NVIDIA NIM failover, and strict safety guardrails.
- **Real-Time & Push Notifications:** In-app announcement center, email alerts, and **Firebase Cloud Messaging (FCM)** Android push notifications.
- **Cloudflare Worker Edge Proxy:** 50/50 load balancing across primary & heavy Render backends, automatic failover (`502/503/504`), edge CORS preflight handling, and cron keep-alive.
- **Android Mobile App (Capacitor):** Native-style full-screen app updater, hardware back navigation, file download progress modal, and offline/reconnect handling.

---

## 🗂️ Repository Structure

```text
├── backend/              # Express + TypeScript API, MongoDB models, Redis, B2/Drive, AI, FCM
├── frontend/             # Next.js 16 static export + Capacitor Android wrapper
│   └── android/          # Android Gradle project (Capacitor 8)
└── cloudflare-worker/    # Cloudflare Worker edge proxy & 50/50 load balancer
```

---

## 🚀 Self-Hosting Setup Guide

### 1. Clone the Repository

```bash
git clone https://github.com/Rupam852/Drive_Flow.git
cd Drive_Flow
```

### 2. Backend Setup (`/backend`)

```bash
cd backend
cp .env.example .env
npm install
npm run build
npm run dev
```

Fill in `backend/.env` with your own:
- `MONGODB_URI` & `REDIS_URL`
- `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_SEED_PASSWORD`
- `ALLOWED_ORIGINS` (comma-separated frontend domains, e.g. `https://app.yourdomain.com`)
- Google OAuth / Drive credentials (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `GOOGLE_DRIVE_FOLDER_ID`)
- Backblaze B2 credentials (`B2_KEY_ID`, `B2_APPLICATION_KEY`, `B2_BUCKET_NAME`, `B2_ENDPOINT`, `B2_REGION`)
- SMTP & optional `FIREBASE_SERVICE_ACCOUNT_JSON`

*(AI API keys — Gemini & NVIDIA NIM — are configured securely inside the Admin **AI Configuration** UI.)*

### 3. Frontend Setup (`/frontend`)

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

Set `frontend/.env.local` (and your hosting provider's environment variables, e.g., Cloudflare Pages):
- `NEXT_PUBLIC_API_URL` — your backend or Cloudflare Worker `/api` URL
- `NEXT_PUBLIC_DRIVE_FOLDER_ID` — root Google Drive folder ID
- `NEXT_PUBLIC_GOOGLE_CLIENT_ID` — Google Web OAuth Client ID

For static production export (Cloudflare Pages / Capacitor):

```bash
npm run build
```

### 4. Cloudflare Worker (Optional Load Balancer)

Update `cloudflare-worker/wrangler.json` or Worker environment variables (`RENDER_BACKEND_URL`, `RENDER_HEAVY_URL`) and deploy `cloudflare-worker/index.js`:

```bash
cd cloudflare-worker
npx wrangler deploy
```

### 5. Android APK Build

```bash
cd frontend
npm run build
npx cap sync android
cd android
./gradlew assembleRelease
```

---

## 🔒 Security Note

Never commit `.env`, `.env.local`, `*-adminsdk-*.json`, `google-services.json`, or `.keystore` files. All sensitive credentials are excluded via `.gitignore`.
