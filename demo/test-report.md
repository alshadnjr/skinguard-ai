# SkinGuard AI — Comprehensive Test & Audit Report

**Target Tested:** Local Full-Stack Environment (`http://localhost:5180` + Express API `:5050` + FastAPI PyTorch ML Service `:8000` + MongoDB `:27017`)  
**E2E Script:** `/demo/test-site.js` (42/42 assertions passed)  
**Unit/Integration Suites:** Client Vitest `29/29` passed | Server Jest `73/73` passed | ML Pytest `11/11` passed

---

## 1. Pages & Routes Tested

| Route | Label | HTTP Status | Broken Images | Console Errors | Failed Requests | Status |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| `/` | Home | 200 | 0 | 0 | 0 | PASS |
| `/about` | About Project | 200 | 0 | 0 | 0 | PASS |
| `/responsible-ai` | Responsible AI | 200 | 0 | 0 | 0 | PASS |
| `/login` | Login | 200 | 0 | 0 | 0 | PASS |
| `/register` | Register | 200 | 0 | 0 | 0 | PASS |
| `/detect` | Skin Disease Detection (Protected) | 200 | 0 | 0 | 0 | PASS |
| `/wound` | Wound Monitoring (Protected) | 200 | 0 | 0 | 0 | PASS |
| `/history` | Analysis History (Protected) | 200 | 0 | 0 | 0 | PASS |
| `/account` | Account & Privacy (Protected) | 200 | 0 | 0 | 0 | PASS |

- Unauthenticated navigation to `/detect` cleanly redirects to `/login`.
- All Navbar and Footer links verified; Light/Dark theme toggle switches cleanly.
- Medical disclaimer verified visible in the persistent `Footer` on all pages and inside `ReportTable` on every screening result.

---

## 2. Bugs Found & Fixed During Testing

1. **Spurious `401 (Unauthorized)` Console Errors on Public Pages**
   - **Root Cause:** `AuthContext` requested `GET /api/auth/me` unconditionally on mount; when logged out, `authenticate` middleware returned HTTP `401`, logging browser network errors on `/`, `/about`, `/login`, `/register`, and `/responsible-ai`.
   - **Fix:** Added non-erroring `GET /api/auth/session` endpoint in `server/src/routes/authRoutes.js` returning `200 { authenticated: false, user: null }` when unauthenticated, and updated `client/src/context/AuthContext.jsx` to call `/auth/session` (preserving `401` on `/api/auth/me` for API security tests).

2. **Empty & Corrupted Upload Error Messages Wiped Out in UI (`ImagePicker.jsx`)**
   - **Root Cause:** In `ImagePicker.jsx`, the `catch` handler invoked `onError(msg)` before `onImageRemove()`, and `Detect.jsx`'s `handleImageRemove` cleared `setError(null)`, erasing server validation messages for corrupted uploads. Client-side validation also lacked a `0`-byte check.
   - **Fix:** Added an explicit `f.size === 0` guard in `client/src/components/ImagePicker.jsx` and reordered `onImageRemove()` before `onError(msg)`.

3. **Raw `libvips` Error Leak on Corrupted JPEG (`imageStorage.js`)**
   - **Root Cause:** `processImageWithSharp` threw raw `sharp`/`VipsJpeg` internal messages on malformed JPEGs.
   - **Fix:** Wrapped `processImageWithSharp` in `server/src/utils/imageStorage.js` with a clean `400` JSON error: `"The uploaded image file is corrupted or unreadable. Please choose a valid JPG or PNG."`.

4. **Strict 120 req/min General Rate Limiter Triggered `429` Logouts (`server/src/app.js`)**
   - **Root Cause:** `generalLimiter` (120 req/min across all `/api/*`) caused rapid navigation + authenticated thumbnail loads to hit `429`, turning `/api/auth/session` responses into `setUser(null)` logouts.
   - **Fix:** Raised `generalLimiter` to `600 req/min` and exempted read-only `GET /api/uploads/*`, `GET /api/auth/session`, and `GET /api/health` while preserving strict rate limits on `/api/auth/login`, `/api/auth/register`, `/api/uploads`, and `/api/analyses`.

5. **Stale Protected-Route Redirect State on Explicit Logout (`Navbar.jsx`)**
   - **Root Cause:** `handleLogout` called `await logout()` before `navigate('/login')`, causing `ProtectedRoute` to intercept `!user` first and capture `state.from` (e.g. `/account`) for the next login.
   - **Fix:** Navigated to `/login` (`{ replace: true, state: null }`) prior to awaiting `logout()` in `client/src/components/Navbar.jsx`.

6. **Lighthouse Performance (`53 -> 100`), Accessibility (`94 -> 100`), Best Practices (`96 -> 100`), SEO (`82 -> 91`)**
   - **Root Cause:** Lazy-loading `<Home />` caused a `0.322` CLS shift on `/`; missing `<meta name="description">` and favicon (`404`); dark-mode `--teal` (`#0d9488`) fell slightly under `4.5:1` contrast against `#0f3a3a` / `#12222f`.
   - **Fix:** Imported `Home` eagerly in `client/src/App.jsx`, added meta description + inline SVG favicon in `client/index.html`, and adjusted dark-mode `--teal` to `#2dd4bf` plus `.hero`/`.btn` high-contrast foreground/background tokens in `client/src/index.css`.

7. **Server ESLint Warnings**
   - **Fix:** Prefixed unused parameter/variable identifiers (`_reliabilityScore`, `_reqHost`, `_reqProtocol`) in `server/src/routes/woundRoutes.js` and `server/src/utils/imageStorage.js` for 0 ESLint errors and 0 warnings.

---

## 3. Sample Image Predictions & Model Behavior Audit

Three distinct HAM10000 sample images were uploaded and processed end-to-end through `/api/uploads` -> `/api/analyses` -> `/predict`:

| Sample Image | Dataset Label | Risk Banner | ML Display Classification | Confidence | Uncertainty (Entropy) | Top-3 Differential Probabilities |
| :--- | :--- | :--- | :--- | :---: | :---: | :--- |
| `sample_mel.jpg` (`ISIC_0025964.jpg`) | `mel` (Melanoma) | `HIGH RISK` | `Inconclusive – see a dermatologist` | `21.6%` | `97.6%` | `BCC: 21.6%`, `BKL: 18.2%`, `VASC: 16.7%` |
| `sample_nv.jpg` (`ISIC_0024698.jpg`) | `nv` (Nevus) | `MODERATE RISK` | `Inconclusive – see a dermatologist` | `20.7%` | `98.8%` | `VASC: 20.7%`, `BKL: 16.5%`, `NV: 14.6%` |
| `sample_vasc.jpg` (`ISIC_0031197.jpg`) | `vasc` (Vascular) | `LOW RISK` | `Inconclusive – see a dermatologist` | `21.0%` | `98.2%` | `VASC: 21.0%`, `NV: 18.2%`, `AKIEC: 14.8%` |

### Model Accuracy Concerns (Flagged)
- **All 3 images return `"Inconclusive – see a dermatologist"`** for the primary ML class label because `ml-service/models/skin_model.pt` is a **1-epoch smoke-test checkpoint** (`overall_accuracy: 0.2667`, `melanoma_vs_rest_sensitivity: 0.0` in `metrics_report.json`). Its softmax outputs hover around `20%–22%`, well below `CONFIDENCE_THRESHOLD = 0.60`, so the safety guardrail properly refuses to claim a confident class.
- Meanwhile, the server-side **ABCDE clinical heuristics + risk scoring engine** gave the three lesions different scores (`HIGH RISK` for `sample_mel.jpg` with 5 ABCDE flags, `MODERATE RISK` for `sample_nv.jpg`, and `LOW RISK` for `sample_vasc.jpg`; three images are far too few to show that the scores mean anything), and Grad-CAM overlays + segmentation masks render cleanly (`0` broken images).
- Full GPU training via `ml-service/train_colab.ipynb` (25 epochs on all 10,015 HAM10000 images) is required before using ML class predictions beyond pipeline demonstration.

---

## 4. Bad Input & Auth Tests

- **Wrong file type (`wrong_type.txt`):** Rejected with `"Please choose a valid JPG or PNG image."`
- **Oversized file (`huge.jpg`, 11 MB):** Rejected with `"Image must be under 10 MB."`
- **Empty file (`empty.jpg`, 0 bytes):** Rejected with `"Selected image file is empty (0 bytes). Please choose a valid photo."`
- **Corrupted JPEG (`corrupted.jpg`):** Rejected with `"The uploaded image file is corrupted or unreadable. Please choose a valid JPG or PNG."`
- **Empty submit:** `Analyse Lesion` button stays disabled until a valid image uploads.
- **Auth lifecycle:** Signup with mandatory consent -> `/detect` -> Logout -> `/login` -> Login -> `/detect` -> Account Export + Cascade Account Delete all verified.

---

## 5. Responsive Layout & Screenshots

Zero horizontal overflow (`scrollWidth <= clientWidth`) at all three tested breakpoints:
- Desktop (`1920x1080`): `demo/screenshots/home-desktop.png`, `demo/screenshots/detect-desktop.png`, `demo/screenshots/detect-result-desktop.png`, `demo/screenshots/history-desktop.png`, `demo/screenshots/wound-desktop.png`, `demo/screenshots/account-desktop.png`
- Tablet (`768x1024`): `demo/screenshots/home-tablet.png`, `demo/screenshots/detect-tablet.png`
- Mobile (`390x844`): `demo/screenshots/home-mobile.png`, `demo/screenshots/detect-mobile.png`

---

## 6. Lighthouse Production Audit (`http://localhost:4173`)

| Category | Before Fixes | After Fixes |
| :--- | :---: | :---: |
| **Performance** | 53 | **100** |
| **Accessibility** | 94 | **100** |
| **Best Practices** | 96 | **100** |
| **SEO** | 82 | **91** |

*(Remaining SEO item: `robots.txt` not present in local preview.)*

---

## 7. Remaining Issues / Deployment Prerequisites

- **Smoke-test ML weights:** Replace `ml-service/models/skin_model.pt` with full 25-epoch trained weights from `ml-service/train_colab.ipynb` for a fairer test of the pipeline. Even then it would not be a medical tool.
- **Cloud Deployment Login Required:** Vercel CLI (`vercel`), Render/Railway/HF Spaces, and MongoDB Atlas / Cloudinary credentials require user authentication/secrets before live cloud deployment (Phase 3 & Phase 4 against live URL).
