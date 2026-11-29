# SkinGuard AI

**"Smart Wound Healing Monitor for Identifying Skin Cancer Symptoms using AI"**  
*Biology for Engineers Academic Project*

---

## ⚠️ Important Medical Disclaimer
> **NON-DIAGNOSTIC RESEARCH PROTOTYPE:** This project is not a medical device and does not provide medical diagnosis. SkinGuard AI is developed exclusively as an educational, screening, and monitoring prototype. It **cannot diagnose skin diseases, detect skin cancer, or formulate clinical treatment plans**. AI results may be inaccurate, and serious conditions may be missed. Skin cancer can only be confirmed through appropriate clinical examination, dermatoscopy, and histopathological biopsy by a licensed physician or dermatologist.

---

## System Architecture

```mermaid
flowchart TD
    subgraph Frontend["React 19 + Vite SPA (Port 5180)"]
        UI["Pages: Detect, Wound, History, Account, Responsible AI"]
        AuthContext["Auth Context & Protected Routes"]
        APIAxios["Axios Client (withCredentials, CSRF headers)"]
    end

    subgraph Backend["Express + Node.js REST API (Port 5050)"]
        AuthMid["JWT Auth & CSRF Middleware"]
        UploadPipe["Sharp Image Pipeline (EXIF strip, magic bytes)"]
        ABCDE["ABCDE Clinical Heuristics Engine"]
        MLClient["ML Client (HTTP + Secret Key)"]
        MeController["GDPR Export & Cascade Delete Controller"]
    end

    subgraph MLService["FastAPI + PyTorch Service (Port 8000)"]
        MobileNet["MobileNetV2 Backbone (HAM10000 7-Class)"]
        GradCAM["Grad-CAM Saliency Activation Generator"]
        Entropy["Normalized Shannon Entropy Estimator"]
        Segmenter["Otsu Wound Color-Distance Segmenter"]
    end

    subgraph Storage["Persistence Layer"]
        MongoDB[(MongoDB Atlas / Local)]
        Media[(Local / Cloudinary Storage)]
    end

    UI --> AuthContext
    AuthContext --> APIAxios
    APIAxios -->|REST API Requests| AuthMid
    AuthMid --> UploadPipe
    AuthMid --> ABCDE
    AuthMid --> MeController
    UploadPipe --> Media
    ABCDE --> MongoDB
    MeController --> MongoDB
    MeController --> Media
    AuthMid --> MLClient
    MLClient -->|x-api-key| MobileNet
    MobileNet --> GradCAM
    MobileNet --> Entropy
    MLClient --> Segmenter
```

---

## Key Features

1. **7-Class Lesion Classification (HAM10000):** Fine-tuned MobileNetV2 architecture classifying dermatological lesions across `akiec`, `bcc`, `bkl`, `df`, `mel`, `nv`, and `vasc`.
2. **Clinical ABCDE Heuristics Engine:** Server-side Sharp-powered image analysis estimating Asymmetry index, Border irregularity, Colour variation, Diameter threshold, and Evolution reporting.
3. **Explainable AI (Grad-CAM):** Gradient-weighted Class Activation Mapping generates visual heatmaps highlighting exact pixel regions informing neural network predictions.
4. **Shannon Entropy Uncertainty Guardrail:** Calculates normalized entropy across class probabilities; if ambiguity exceeds the threshold or confidence is low, system outputs *"Inconclusive – see a dermatologist"*.
5. **Wound Healing Segmentation & Longitudinal Tracking:** Automated color-distance segmentation and morphological closing computes surface area in cm² (with coin/ruler scale calibration) or relative percentage.
6. **SVG Longitudinal Healing Trend Analysis:** Interactive visual vector chart tracking surface area reduction, healing trajectory (Accelerated, Healing Normally, Stalled, Regressing), and warning signs.
7. **Clinical PDF Report Generation:** Standardized single-page clinical screening reports formatted with jsPDF (dynamically imported to minimize initial bundle size).
8. **GDPR Compliance & Privacy Hardening:**
   - Cascade account deletion (`DELETE /api/me`) wiping database documents and physically unlinking disk files.
   - Machine-readable data export (`GET /api/me/export`).
   - CSRF protection via custom headers + SameSite cookies.
   - NoSQL injection defense with `express-mongo-sanitize`.
   - Production boot guard checking secret entropy.

---

## Repository Structure

```
skinguard-ai/
├── client/                 # React 19 + Vite frontend application
│   ├── src/
│   │   ├── components/     # ImagePicker, Modal, ReportTable, RiskBanner, TrendChart
│   │   ├── context/        # AuthContext (JWT cookie session)
│   │   ├── pages/          # Home, Detect, Wound, History, Account, ResponsibleAI, About, Login, Register
│   │   └── utils/          # API helper, constants, dynamic jsPDF generator
│   ├── vercel.json         # Vercel deployment rewrite proxy
│   └── package.json
├── server/                 # Express backend REST API
│   ├── src/
│   │   ├── config/         # Database and production security validation
│   │   ├── middleware/     # Auth, CSRF, rate limiters, error handler, validators
│   │   ├── models/         # User, Analysis, WoundGroup, WoundRecord, UserUpload
│   │   ├── routes/         # auth, analyses, wounds, wound-groups, uploads, me, model-info
│   │   ├── services/       # abcde heuristics, mlClient
│   │   └── utils/          # sharp image processor, storage adapter
│   ├── scripts/            # seed.js (safe demo data seeder)
│   └── tests/              # Jest test suite (73 tests across 12 suites)
├── ml-service/             # FastAPI PyTorch inference microservice
│   ├── app/                # main.py, model.py, gradcam.py, segmentation.py
│   ├── models/             # skin_model.pt, labels.json, metrics_report.json
│   ├── train.py            # CLI training pipeline with lesion_id split
│   ├── train_colab.ipynb   # GPU Google Colab training notebook
│   ├── Dockerfile          # Optimized CPU-only Docker image (< 1GB)
│   └── tests/              # Pytest test suite (11 tests)
├── render.yaml             # Render infrastructure Blueprint
├── DEPLOY.md               # Cloud deployment walkthrough
└── DEMO_SCRIPT.md          # 5-minute academic presentation script
```

---

## API Reference

| Endpoint | Method | Auth | Description |
| :--- | :---: | :---: | :--- |
| `/api/health` | `GET` | No | Server status and database health check |
| `/api/auth/register` | `POST` | No | Create account with mandatory patient privacy consent |
| `/api/auth/login` | `POST` | No | Authenticate user and issue `httpOnly` JWT cookie |
| `/api/auth/logout` | `POST` | Yes | Invalidate session and clear auth cookies |
| `/api/uploads` | `POST` | Yes | Upload image (multipart/form-data, EXIF stripped, validated) |
| `/api/uploads/:filename` | `GET` | Yes | Privately serve uploaded image to authorized owner only |
| `/api/analyses` | `POST` | Yes | Execute ABCDE + ML classification and record analysis |
| `/api/analyses` | `GET` | Yes | List authenticated user's historical lesion screenings |
| `/api/analyses/:id` | `GET` | Yes | Retrieve individual screening report with Grad-CAM base64 |
| `/api/analyses/:id` | `DELETE` | Yes | Delete screening record and associated assets |
| `/api/analyses/compare` | `GET` | Yes | Compare two analyses (`?a=ID&b=ID`) with side-by-side diff |
| `/api/wound-groups` | `POST` | Yes | Create named tracking group (e.g. "Left Arm Burn") |
| `/api/wound-groups` | `GET` | Yes | List active wound tracking groups with latest entry metadata |
| `/api/wound-groups/:id/trend` | `GET` | Yes | Calculate rate of healing (%/day), trajectory, and timeline |
| `/api/wounds` | `POST` | Yes | Log wound observation with automated segmentation |
| `/api/wounds` | `GET` | Yes | List wound observation records (filterable by `woundGroupId`) |
| `/api/me` | `GET` | Yes | Retrieve authenticated user profile |
| `/api/me/export` | `GET` | Yes | Export complete clinical dataset in machine-readable JSON |
| `/api/me` | `DELETE` | Yes | Cascade delete user account, observations, and physical files |
| `/api/model-info` | `GET` | No | Public inspection of model architecture, metrics, and demo mode |

---

## Local Development Setup

### Prerequisites
- Node.js >= 18
- Python >= 3.10
- MongoDB (running locally or MongoDB Atlas connection URI)

### 1. Backend REST API (`/server`)
```bash
cd server
cp .env.example .env
npm install
npm test            # Run 73-test Jest suite across 12 suites
npm run seed        # Seed demo user (demo@skinguard.ai / DemoPassword123!)
npm run dev         # Starts on http://localhost:5050
```

### 2. ML Inference Microservice (`/ml-service`)
```bash
cd ml-service
cp .env.example .env
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
pytest              # Run 11-test Pytest suite
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### 3. Frontend Application (`/client`)
```bash
cd client
cp .env.example .env
npm install
npm test            # Run 29-test Vitest suite across 5 files
npm run build       # Verify optimized production bundle
npm run dev         # Starts on http://localhost:5180
```

## Environment Variables

See `.env.example`, `server/.env.example`, `ml-service/.env.example`, and `client/.env.example`:

- **Server (`server/.env`):** `PORT`, `NODE_ENV`, `CLIENT_ORIGIN`, `MONGODB_URI`, `JWT_SECRET`, `ML_SERVICE_URL`, `ML_API_KEY`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
- **ML Service (`ml-service/.env`):** `PORT`, `HOST`, `ALLOWED_ORIGIN`, `ML_API_KEY`, `MODEL_PATH`, `LABELS_PATH`, `CONFIDENCE_THRESHOLD`
- **Client (`client/.env`):** `VITE_API_URL`

## Dataset & Model Placement (Ignored by Git)

- **Model Checkpoint:** `ml-service/models/*.pt` is excluded by `ml-service/.gitignore`. `ml-service/models/labels.json` is included; train or copy `skin_model.pt` into `ml-service/models/skin_model.pt` before calling `POST /predict` (without it, the ML service boots and returns `503` on `/predict`).
- **Training Dataset:** Place HAM10000 images (`HAM10000_images_part_1/`, `HAM10000_images_part_2/`, `HAM10000_metadata.csv`) under `ml-service/data/` (excluded from Git).
- **Segmentation Benchmark Dataset:** Place ISIC 2018 Task 1 files under `data/isic2018_task1_expert/` (excluded from Git).
- **Runtime Uploads:** Local uploads are saved under `server/uploads/` (excluded from Git).

---

## How to Replace the Smoke-Test Model with Fully-Trained Weights

The active repository includes an honest **smoke-test checkpoint** trained for pipeline verification. To train and deploy diagnostic-grade weights:

1. Open `ml-service/train_colab.ipynb` in [Google Colab](https://colab.research.google.com).
2. Connect a GPU runtime (T4 or A100).
3. Download the full HAM10000 dataset via Kaggle API (`kaggle datasets download -d kmader/skin-cancer-mnist-ham10000`).
4. Execute training cells (25 epochs with MobileNetV2 transfer learning, class weighting, and data augmentation).
5. Download the resulting `skin_model.pt` and `metrics_report.json`.
6. Copy both files to `ml-service/models/` and restart the FastAPI server:
   ```bash
   cp /path/to/downloaded/skin_model.pt ml-service/models/skin_model.pt
   cp /path/to/downloaded/metrics_report.json ml-service/models/metrics_report.json
   ```
7. Verify `/api/model-info` reflects the new metrics and disables the smoke-test warning banner automatically.

---

## Ethical & Responsible AI Disclosures
- **Phototype Representation:** The HAM10000 benchmark dataset predominantly consists of Fitzpatrick phototypes I–III. Performance on darker skin phototypes (IV–VI) carries higher uncertainty.
- **Dermoscopy Discrepancy:** Training data utilizes epiluminescence microscopy. Smartphone cameras exhibit lighting variability, compression, and reflections.
- **Uncertainty Quantification:** The system explicitly categorizes ambiguous predictions as inconclusive to prevent algorithmic overconfidence.
