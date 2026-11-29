# SkinGuard AI — Cloud Deployment Guide

This guide details the complete deployment workflow for **SkinGuard AI** across production cloud infrastructure (Vercel, Render, MongoDB Atlas, and Cloudinary).

---

## 1. System Architecture

```mermaid
flowchart TD
    User([Browser / Mobile Client])
    Vercel["Frontend: Vercel (React + Vite SPA)\nhttps://skinguard-ai.vercel.app"]
    RenderAPI["Backend: Render Web Service (Node.js Express)\nhttps://skinguard-api.onrender.com"]
    RenderML["ML Microservice: Render Docker (FastAPI + PyTorch)\nhttps://skinguard-ml.onrender.com"]
    Atlas[(MongoDB Atlas Database)]
    Cloudinary[(Cloudinary Media Storage)]

    User -->|HTTPS| Vercel
    Vercel -->|Rewrite Proxy /api/*| RenderAPI
    RenderAPI -->|Mongoose Queries| Atlas
    RenderAPI -->|Uploads / Fetches| Cloudinary
    RenderAPI -->|Internal HTTP + API-Key| RenderML
```

---

## 2. Environment Variables Specification

### Server (`server/.env` / Render Backend Service)

| Variable | Required | Description / Example |
| :--- | :---: | :--- |
| `NODE_ENV` | Yes | `production` |
| `PORT` | Yes | `10000` (Render default) or `5050` (local) |
| `MONGO_URI` | Yes | `mongodb+srv://user:pass@cluster.mongodb.net/skinguard?retryWrites=true&w=majority` |
| `JWT_SECRET` | Yes | High-entropy random string (minimum 32 characters) |
| `ML_SERVICE_URL` | Yes | Internal or public URL of ML service: `https://skinguard-ml.onrender.com` |
| `ML_API_KEY` | Yes | Shared API key matching `ML_API_KEY` in ML service |
| `CLIENT_ORIGIN` | Yes | Production frontend URL: `https://skinguard-ai.vercel.app` |
| `STORAGE_TYPE` | Yes | `cloudinary` (for cloud deployment) or `local` (for local development) |
| `CLOUDINARY_CLOUD_NAME` | If cloud | Your Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | If cloud | Your Cloudinary API key |
| `CLOUDINARY_API_SECRET` | If cloud | Your Cloudinary API secret |

### ML Service (`ml-service/.env` / Render Docker Service)

| Variable | Required | Description / Example |
| :--- | :---: | :--- |
| `PORT` | Yes | `8000` |
| `HOST` | Yes | `0.0.0.0` |
| `ML_API_KEY` | Yes | Shared secret key required in `x-api-key` header (min 32 chars) |
| `PYTHONUNBUFFERED` | Optional | `1` (ensures logs stream in real time) |

### Client (`client/.env` / Vercel Environment)

| Variable | Required | Description / Example |
| :--- | :---: | :--- |
| `VITE_API_URL` | Optional | Empty `/api` when using Vercel rewrites (recommended), or explicit backend URL |

---

## 3. Step-by-Step Deployment Procedure

### Step 1: MongoDB Atlas Database Setup
1. Log in to [MongoDB Atlas](https://www.mongodb.com/atlas).
2. Create a free shared cluster (M0 tier in your nearest AWS/GCP region, e.g. `us-east-1`).
3. Under **Database Access**, create a user `skinguard_app` with read/write privileges to `skinguard`.
4. Under **Network Access**, add `0.0.0.0/0` (Allow Access from Anywhere) to permit connections from dynamic cloud IPs.
5. In your cluster dashboard, click **Connect** → **Drivers** (Node.js) and copy the connection string.

### Step 2: Cloudinary Media Storage Setup
1. Register a free account at [Cloudinary](https://cloudinary.com/).
2. On your dashboard, note down:
   - **Cloud Name**
   - **API Key**
   - **API Secret**
3. Uploaded medical photos will be stored privately with signed access and automatic thumbnail generation.

### Step 3: Deploy ML Service (FastAPI) to Render
1. Log in to [Render](https://render.com/).
2. Click **New +** → **Web Service**.
3. Connect your GitHub repository.
4. Configure service parameters:
   - **Name:** `skinguard-ml`
   - **Root Directory:** (leave blank or select `ml-service`)
   - **Environment:** `Docker`
   - **Docker Command / Path:** `./ml-service/Dockerfile`
   - **Docker Context:** `./ml-service`
   - **Instance Type:** `Free`
5. In **Environment Variables**, add:
   - `ML_API_KEY`: Generate a random 32+ character hex string (e.g. `openssl rand -hex 24`).
   - `PYTHONUNBUFFERED`: `1`
6. Click **Deploy Web Service**.
7. Once deployed, note down the service URL: `https://skinguard-ml.onrender.com`.

### Step 4: Deploy Express Backend to Render
1. In Render, click **New +** → **Web Service**.
2. Connect your repository.
3. Configure settings:
   - **Name:** `skinguard-api`
   - **Root Directory:** `server`
   - **Environment:** `Node`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
4. In **Environment Variables**, add:
   - `NODE_ENV`: `production`
   - `PORT`: `10000`
   - `MONGO_URI`: Your MongoDB Atlas URI from Step 1.
   - `JWT_SECRET`: Random 32+ character hex string.
   - `ML_SERVICE_URL`: `https://skinguard-ml.onrender.com`
   - `ML_API_KEY`: Exact same key configured in Step 3.
   - `CLIENT_ORIGIN`: `https://skinguard-ai.vercel.app`
   - `STORAGE_TYPE`: `cloudinary`
   - `CLOUDINARY_CLOUD_NAME`: From Step 2.
   - `CLOUDINARY_API_KEY`: From Step 2.
   - `CLOUDINARY_API_SECRET`: From Step 2.
5. Click **Deploy Web Service**. Note the backend URL: `https://skinguard-api.onrender.com`.

> **Automated Alternative (Render Blueprint):**
> You can alternatively use the included `render.yaml` Blueprint file at the repository root to provision both services with a single click.

### Step 5: Deploy React Frontend to Vercel
1. Log in to [Vercel](https://vercel.com/).
2. Click **Add New...** → **Project** and import your Git repository.
3. In **Framework Preset**, select **Vite**.
4. Set **Root Directory** to `client`.
5. Ensure `client/vercel.json` contains the rewrite configuration pointing `/api/:match*` to your Render API (`https://skinguard-api.onrender.com/api/:match*`).
6. Click **Deploy**.
7. Once deployed, ensure the production URL (e.g. `https://skinguard-ai.vercel.app`) matches the `CLIENT_ORIGIN` variable in your Render backend.

---

## 4. Handling Cold Starts (Free-Tier Optimization)

Render free web services automatically spin down into hibernation after 15 minutes of inactivity. When a new request arrives, a container cold start requires 30 to 50 seconds to initialize.

### Built-in Client Mitigation
- SkinGuard AI features automatic cold-start detection: if an inference request takes longer than 3.5 seconds, an informative alert displays to reassure the user that the neural network instance is initializing.
- Route-level code splitting ensures initial page loads remain instantaneous (&lt; 350 kB) regardless of backend state.

### Preventing Cold Starts (Optional)
To keep the free-tier services continuously active for live academic demonstrations:
1. Register a free account at [cron-job.org](https://cron-job.org) or [UptimeRobot](https://uptimerobot.com).
2. Set up a recurring HTTP GET monitor every 14 minutes targeting:
   - `https://skinguard-api.onrender.com/api/health`
   - `https://skinguard-ml.onrender.com/health`
3. This maintains both containers in active memory during evaluation windows.

---

## 5. Post-Deployment Verification Checklist

- [ ] `GET https://skinguard-api.onrender.com/api/health` returns `{"status":"ok","db":"connected"}`.
- [ ] `GET https://skinguard-ml.onrender.com/health` returns `{"status":"healthy","model_loaded":true}`.
- [ ] Register a new test user account with privacy consent.
- [ ] Run a test lesion upload on the `/detect` page and verify Grad-CAM overlay renders properly.
- [ ] Create a wound group on the `/wound` page, log an observation entry, and verify the SVG healing trend renders.
- [ ] Navigate to `/account`, trigger **Export My Data (JSON)**, and verify the exported file.
- [ ] Trigger **Delete My Account**, confirming all clinical records are cascaded.

