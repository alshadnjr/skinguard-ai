# SkinGuard AI — 5-Minute Academic Presentation & Demo Script

**Project Title:** SkinGuard AI, a student demo of a skin-image app (not a health tool)  
**Course Context:** Biology for Engineers Academic Curriculum  
**Target Duration:** 5 Minutes

---

## Preparation Before Presentation
1. Ensure all three services are running:
   - React Frontend: `http://localhost:5180`
   - Express Backend: `http://localhost:5050`
   - FastAPI ML Service: `http://localhost:8000`
2. Run database seed to have realistic clinical demo data ready:
   ```bash
   cd server && npm run seed
   ```
3. Have your browser open at `http://localhost:5180`.

---

## Script & Walkthrough

### [0:00 – 0:45] Minute 1: Academic Motivation & The Clinical Problem
- **Spoken:**
  > *"Good morning/afternoon. Today I am presenting SkinGuard AI, a student engineering demo built for Biology for Engineers. It is not a health tool: in its saved test the model was right on 26.7% of 30 images and missed all 4 melanomas.*
  > *Skin cancer, particularly malignant melanoma, has cure rates exceeding 90% when identified early, but late detection is often fatal. Simultaneously, chronic non-healing wounds can mask malignant transformations such as Marjolin ulcers.*
  > *So this talk is about how the parts of such an app fit together, and what would have to be proven before anyone could rely on one."*
- **Action:**
  - Show the **Home Page** hero section with teal/blue theme and clearly visible Medical Disclaimer.

---

### [0:45 – 1:45] Minute 2: Lesion Screening & Explainable AI (Grad-CAM)
- **Spoken:**
  > *"Let's examine our lesion screening workflow. We'll sign in as our authenticated demo patient."*
- **Action:**
  - Click **Login** → enter `demo@skinguard.ai` / `DemoPassword123!`.
  - Navigate to **Detect** (`/detect`).
  - Upload a skin photograph (or use a sample from `ml-service/data/` or camera).
  - Enter diameter `5.5 mm`, leave 'recently changed' unchecked, click **Analyse Lesion**.
- **Spoken:**
  > *"Notice what happens: our Node.js backend strips EXIF metadata for privacy, validates magic bytes, and dispatches the image to our PyTorch FastAPI microservice.*
  > *Our MobileNetV2 network evaluates the image across the 7 HAM10000 diagnostic categories. But a critical principle of Responsible AI is avoiding algorithmic overconfidence.*
  > *We compute the Normalized Shannon Entropy across probabilities. If uncertainty is elevated, the system refuses to guess and outputs 'Inconclusive – see a dermatologist'.*
  > *Crucially, we also render a Grad-CAM saliency overlay, showing both clinician and patient the exact visual gradients that informed the network's focus."*
- **Action:**
  - Point to the side-by-side original image vs Grad-CAM heatmap.
  - Review the ABCDE clinical heuristics table (Asymmetry, Border, Colour, Diameter, Evolution).

---

### [1:45 – 3:00] Minute 3: Longitudinal Wound Healing Trajectory
- **Spoken:**
  > *"Now let's switch to the second half of our engineering prototype: longitudinal wound healing monitoring."*
- **Action:**
  - Navigate to **Wound** (`/wound`).
  - Select the pre-seeded tracking group: **"Right Forearm Post-Suture Healing"**.
- **Spoken:**
  > *"In biology, wound healing progresses across four classical physiological phases: Haemostasis, Inflammation, Proliferation, and Remodeling.*
  > *Here, our patient has logged 3 sequential observations across 14 days.*
  > *Our computer vision pipeline executes automated Otsu color-distance segmentation with morphological closing to measure the active wound margin. Using a calibrated coin or reference scale, it converts pixel areas to physical square centimeters.*
  > *Notice our SVG trajectory chart: the wound area has decreased from 4.8 cm² to 1.1 cm²—a 77% surface reduction, indicating an 'Accelerated' or 'Healthy' healing trajectory.*
  > *If an ulcer stalls or shows persistent erythema, the system flags warning signs that can indicate infection or pre-malignant changes."*
- **Action:**
  - Scroll through the observation timeline and show the stage tags (`INFLAMMATORY` → `PROLIFERATIVE` → `REMODELING`).

---

### [3:00 – 3:45] Minute 4: Clinical History & PDF Report Export
- **Spoken:**
  > *"The app can also save its demo output as a file."*
- **Action:**
  - Navigate to **History** (`/history`).
  - Show the screening history cards.
  - Select two records and click **Compare Selected** to demonstrate side-by-side differential analysis.
  - Open a report and click **Download PDF Report**.
- **Spoken:**
  > *"With one click, our client dynamically imports jsPDF—keeping our initial bundle under 350 kB—and makes a PDF of the demo output. Every copy says at the top that it is not a medical report."*

---

### [3:45 – 4:30] Minute 5: Responsible AI & Fairness Audit
- **Spoken:**
  > *"Finally, Responsible AI is fundamental to modern biomedical engineering."*
- **Action:**
  - Navigate to **Responsible AI** (`/responsible-ai`) from the footer.
- **Spoken:**
  > *"We document our system's ethical and technical boundaries:
  > First, dataset bias: HAM10000 was collected primarily in Austria and Australia, meaning over 85% of samples reflect Fitzpatrick phototypes I-III. We explicitly warn users that models have higher variance on darker skin tones.*
  > *Second, dermoscopy vs smartphone cameras: consumer cameras suffer from specular flash glare and compression, which differs from immersion microscopy.*
  > *And third, our transparent disclosure: our live system honestly discloses whether it is operating on a smoke-test baseline or fully-trained weights."*

---

### [4:30 – 5:00] Minute 5: Privacy Controls & Conclusion
- **Spoken:**
  > *"To protect patient privacy, we adhere strictly to GDPR principles. In the Account dashboard, patients can export their entire clinical history as machine-readable JSON, or trigger a complete cascade deletion that permanently purges their database records and unlinks raw image files from disk.*
  > *Thank you, and I look forward to your questions."*
- **Action:**
  - Show the **Account** page (`/account`), click **Export My Data (JSON)** to show the instant download, and show the type-to-confirm delete modal.

