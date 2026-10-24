# Emergency Ambulance Dispatch System — Deployment Guide

> **Academic prototype. Not a real emergency service.**

---

## Architecture

```
[Patient's Phone]  ──HTTPS──►  [Vercel — React frontend]
                                        │
                                   HTTPS API calls
                                        │
                               [Render — C++ backend]
                                        │
                               [SQLite DB — Persistent Disk]
```

- **Frontend**: React 19 + Vite — hosted on **Vercel** (free)
- **Backend**: C++14 REST server — hosted on **Render** via Docker
- **Database**: SQLite3 — stored on a **Render Persistent Disk** (survives restarts)

---

## Deployment Order

> **Deploy the backend FIRST, then the frontend.**
> You need the Render URL before you can configure the frontend.

---

## Step 1 — Deploy Backend on Render

### 1.1 Create the Web Service

1. Log in to [render.com](https://render.com)
2. Click **New +** → **Web Service**
3. Click **Connect a repository** → choose `Ambulance-Dispatch`
4. Fill in the settings:

| Setting | Value |
|---------|-------|
| **Name** | `ambulance-dispatch-api` *(or any name)* |
| **Root Directory** | *(leave blank)* |
| **Runtime** | **Docker** |
| **Instance Type** | Free *(sleeps after 15 min)* or Starter \$7/mo *(always-on)* |

5. Click **Create Web Service** — do NOT deploy yet.

### 1.2 Add a Persistent Disk (REQUIRED — prevents data loss)

After creating the service, go to its **Disks** tab:

1. Click **Add Disk**
2. Set:
   - **Name**: `ambulance-data`
   - **Mount Path**: `/app/data`
   - **Size**: `1 GB`
3. Click **Save**

> Without this disk, the SQLite database is wiped on every redeploy.

### 1.3 Set Environment Variables

In the **Environment** tab, add:

| Key | Value |
|-----|-------|
| `SMS_ENABLED` | `0` |
| `JWT_SECRET` | *(any long random string, e.g. 32+ random characters)* |

### 1.4 Deploy and Copy the URL

1. Click **Deploy**
2. Watch the build logs — the first build takes 3–5 minutes (compiling C++)
3. When it says `==> Your service is live`, copy the URL:
   - It looks like: `https://ambulance-dispatch-api.onrender.com`
4. Test the health endpoint in your browser:
   - `https://ambulance-dispatch-api.onrender.com/api/health`
   - Should return: `{"status":"ok","server":"C++ WinSock2",...}`

---

## Step 2 — Deploy Frontend on Vercel

### 2.1 Import the Repository

1. Log in to [vercel.com](https://vercel.com)
2. Click **Add New Project**
3. Import `wakankarprajwal-sys/Ambulance-Dispatch`
4. Set **Root Directory** to `frontend`
5. **Build Command**: `npm run build` *(auto-detected)*
6. **Output Directory**: `dist` *(auto-detected)*

### 2.2 Set Environment Variables

In the **Environment Variables** section, add:

| Key | Value |
|-----|-------|
| `VITE_API_BASE_URL` | `https://ambulance-dispatch-api.onrender.com/api` *(your Render URL + /api)* |
| `VITE_GOOGLE_MAPS_API_KEY` | *(your Google Maps API key — see below)* |
| `VITE_GOOGLE_MAPS_MAP_ID` | `DEMO_MAP_ID` *(or your real Map ID)* |

> **Important**: Use `VITE_API_BASE_URL` — not `VITE_API_URL`. The code reads `VITE_API_BASE_URL`.

### 2.3 Google Maps API Key (required for map features)

1. Go to [console.cloud.google.com](https://console.cloud.google.com)
2. Create a project → enable these 4 APIs:
   - Maps JavaScript API
   - Places API (New)
   - Geocoding API
   - Directions API
3. Go to **Credentials** → **Create API Key**
4. Restrict the key to your Vercel domain: `https://*.vercel.app/*`
5. Paste the key into Vercel's `VITE_GOOGLE_MAPS_API_KEY` env var

> Map features will show an error without billing enabled. The \$200/month free credit is enough for a course project.

### 2.4 Deploy

1. Click **Deploy**
2. Build takes ~1 minute
3. Your public URLs:
   - **Patient App**: `https://your-project.vercel.app/?mode=patient`
   - **Dispatcher**: `https://your-project.vercel.app/?mode=dispatch`
   - **Driver App**: `https://your-project.vercel.app/?mode=driver`

---

## Step 3 — End-to-End Test

1. Open the patient URL on your Android phone
2. Press the red **SOS** button
3. Fill in location and emergency details → confirm
4. Open the dispatcher URL in another browser tab
5. The emergency should appear in the dispatcher queue within ~4 seconds
6. Log in as dispatcher: username `dispatch`, password `dispatch123`

---

## Updating the App

After pushing code changes to GitHub:

- **Frontend**: Vercel auto-deploys on every push to `master`
- **Backend**: Render auto-deploys on every push to `master` (if auto-deploy is on)

To trigger a manual redeploy: go to Render/Vercel dashboard → click **Manual Deploy**.

---

## Demo Login Credentials

| Role | Username | Password |
|------|----------|----------|
| Dispatcher | `dispatch` | `dispatch123` |
| Admin | `admin` | `admin123` |
| Driver | `driver_rahul` | `driver123` |

> These are demo credentials for an academic prototype. Do not use in a real system.

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| Backend says "sleeping" | Free tier sleeps; first request takes ~30s to wake up. Upgrade to Starter to avoid. |
| CORS error in browser | Verify `VITE_API_BASE_URL` on Vercel matches exact Render URL (no trailing slash) |
| Map shows billing error | Enable billing in Google Cloud Console; \$200/month free credit applies |
| Emergency not reaching dispatcher | Check backend is awake; open `/api/health` in browser first |
| Data lost after redeploy | Persistent Disk not configured — see Step 1.2 above |
| Build fails on Render | Check Render build logs; ensure `SmsService.cpp` is in the Dockerfile compile command |

---

## Local Development

```powershell
# Terminal 1 — C++ backend (Windows)
cd backend_cpp
build.bat
build\server.exe

# Terminal 2 — React frontend
cd frontend
npm install
npm run dev

# Open: http://localhost:5173/?mode=patient    (patient app)
# Open: http://localhost:5173/?mode=dispatch   (dispatcher)
```

Copy `frontend/.env.example` to `frontend/.env` and fill in your Google Maps API key for local dev.
