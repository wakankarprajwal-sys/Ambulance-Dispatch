# ResQGrid — Production Deployment & Operations Guide

## 1. Architecture Overview
- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS. Deploys to **Vercel** as a static SPA.
- **Backend**: High-performance C++14 REST server with WinSock2/POSIX sockets, SQLite3 database, and custom Dijkstra road routing engine. Deploys to **Render / Railway** via Docker.

---

## 2. Environment Variables Reference

### Frontend (`frontend/.env`)
| Variable | Description | Example / Note |
|---|---|---|
| `VITE_API_URL` | Base URL of deployed backend server | `https://resqgrid-backend.onrender.com/api` (Leave blank on localhost) |
| `VITE_GOOGLE_MAPS_API_KEY` | Google Maps JavaScript API Key | Maps JS API, Places API, Directions API enabled |
| `VITE_GOOGLE_MAPS_MAP_ID` | Google Maps Vector Map ID | Create in Google Cloud Console -> Map Management |
| `VITE_DISPATCH_WEBHOOK_URL` | Optional Twilio/Slack Webhook for SMS/alerts | `https://api.twilio.com/...` or custom notification webhook |

---

## 3. Deploy Frontend to Vercel

1. Push your repository to **GitHub**.
2. Log in to [Vercel Dashboard](https://vercel.com).
3. Click **"Add New Project"** and import your repository.
4. Set **Root Directory** to `frontend`.
5. Under **Environment Variables**, add:
   - `VITE_API_URL`: Your deployed backend URL + `/api`
   - `VITE_GOOGLE_MAPS_API_KEY`: Your key restricted to `https://*.vercel.app/*`
   - `VITE_GOOGLE_MAPS_MAP_ID`: Your Map ID
6. Click **Deploy**. Vercel will build and serve your app globally with free SSL/HTTPS!

---

## 4. Deploy Backend to Render (Always-on Host)

1. Log in to [Render.com](https://render.com).
2. Click **New +** -> **Web Service**.
3. Connect your GitHub repository.
4. Select **Docker** as the Runtime environment.
5. In **Root Directory**, keep it as `/` (Render will build via root `Dockerfile`).
6. Port: `8080`.
7. Choose the **Starter / Standard** tier (avoids sleeping instances).
8. Click **Create Web Service**.
9. Note down the public URL: `https://your-app-name.onrender.com`.

---

## 5. Health Check & Uptime Monitoring

Your backend includes a native health check endpoint:
- **Endpoint**: `GET /api/health`
- **Response**: `{"status":"OK","system":"EmergencyAmbulanceDispatch","version":"1.0.0"}`

### Connecting Uptime Monitoring (Better Stack or UptimeRobot):
1. Sign up for free at [Better Stack](https://betterstack.com) or [UptimeRobot](https://uptimerobot.com).
2. Create a new HTTP Monitor:
   - **URL**: `https://your-backend.onrender.com/api/health`
   - **Monitoring Interval**: 3 or 5 minutes.
   - **Alert via**: Email / SMS / WhatsApp on downtime.
