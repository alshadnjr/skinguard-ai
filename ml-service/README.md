# SkinGuard AI — ML Lesion Classification Service

A Python + FastAPI microservice providing transfer-learned MobileNetV2 inference over the 7 HAM10000 diagnostic categories, coupled with normalized Shannon entropy uncertainty estimation and Grad-CAM visual explanation heatmaps.

---

## 1. How to Download the HAM10000 Dataset

The HAM10000 dataset consists of 10,015 dermatoscopic images.

1. **Sources:**
   - **Kaggle:** [Skin Cancer MNIST: HAM10000](https://www.kaggle.com/datasets/kmader/skin-cancer-mnist-ham10000)
   - **Harvard Dataverse:** [HAM10000 Repository](https://dataverse.harvard.edu/dataset.xhtml?persistentId=doi:10.7910/DVN/DBW86T)
   - **ISIC Archive:** [ISIC Gallery](https://www.isic-archive.com/)

2. **Expected Directory Layout:**
   Extract the dataset files directly into `ml-service/data/`:
   ```
   ml-service/data/
   ├── HAM10000_metadata.csv
   ├── ISIC_0024306.jpg
   ├── ISIC_0024307.jpg
   ├── ISIC_0024308.jpg
   └── ... (all ~10,015 images)
   ```
   *(Subdirectories like `HAM10000_images_part_1/` and `HAM10000_images_part_2/` inside `data/` are also automatically searched recursively).*

---

## 2. Model Training

### A. Local Smoke Test (Verification)
Verify the complete pipeline locally on your machine on a 200-image subset for 1 epoch:
```bash
python train.py --smoke_test --epochs 1 --batch_size 16
```
This produces `models/skin_model.pt`, `models/labels.json`, `models/metrics_report.json`, and `models/confusion_matrix.png`.

### B. Full Training on Google Colab (Recommended for GPU Acceleration)
1. Open Google Colab and upload `train_colab.ipynb`.
2. Set Runtime to **GPU** (T4 or V100).
3. Follow the notebook steps: mount Google Drive, download/unzip HAM10000, and run:
   ```bash
   python train.py --data_dir /content/data --epochs 25 --batch_size 32
   ```
4. Download `skin_model.pt` and place it in `ml-service/models/skin_model.pt`.

---

## 3. Running the Prediction API Service

1. **Install requirements:**
   ```bash
   pip install -r requirements.txt
   ```

2. **Configure `.env`:**
   ```bash
   cp .env.example .env
   ```

3. **Start the API service (from the `ml-service/` directory):**
   ```bash
   cd ml-service
   uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
   ```
   *(Note: The FastAPI entry point is `app/main.py`, so the ASGI import string is `app.main:app`).*

4. **API Endpoints:**
   - `GET /health` &mdash; Returns service health, model loaded status, and taxonomy.
   - `POST /predict` &mdash; Ingests image multipart file with `x-api-key: <ML_API_KEY>` header.
     Returns JSON containing predicted label, top confidence, probabilities across all 7 classes, uncertainty score, and base64-encoded Grad-CAM heatmap overlay.

---

## 4. Honest Clinical & Dataset Limitations

1. **Dermatoscopic vs. Clinical Smartphone Images:**
   HAM10000 was collected using polarized and non-polarized dermoscopy instruments. Images taken with standard smartphone cameras under uneven lighting, perspective angles, or reflections will exhibit lower diagnostic reliability.
2. **Skin Tone & Demographic Bias:**
   Benchmark dermatology datasets (including HAM10000) predominantly represent fair skin (Fitzpatrick types I–III). The model has not been validated across darker phototypes (Fitzpatrick IV–VI) where lesion morphology, pigment contrast, and erythema presentation differ markedly (Daneshjou et al., 2022).
3. **Screening Prototype Only:**
   This system is an academic screening prototype and **cannot diagnose skin disease or confirm skin cancer**. Definitive confirmation requires direct physical examination by a dermatologist and histopathological biopsy.

