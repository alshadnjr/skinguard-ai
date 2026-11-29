import React from 'react';
import { NavLink } from 'react-router-dom';

export default function ResponsibleAI() {
  return (
    <div style={{ maxWidth: '820px', margin: '0 auto' }}>
      <h1>Responsible AI &amp; Algorithmic Fairness</h1>
      <p className="mut" style={{ fontSize: '15px', lineHeight: '1.6', marginBottom: '24px' }}>
        Ethical disclosure, dataset limitations, and clinical safety guardrails for the SkinGuard AI
        academic research project.
      </p>

      {/* Primary Caution Banner */}
      <div className="card" style={{ borderColor: 'var(--amber, #f59e0b)', backgroundColor: 'rgba(245, 158, 11, 0.05)', marginBottom: '24px' }}>
        <h3 style={{ color: 'var(--amber, #d97706)', margin: '0 0 8px 0', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span>⚠️</span> Non-Diagnostic Research Prototype
        </h3>
        <p style={{ margin: 0, fontSize: '13.5px', lineHeight: '1.6' }}>
          SkinGuard AI is developed exclusively for educational and computational triage research
          (Biology for Engineers curriculum). It does not provide medical diagnoses, formulate treatment
          plans, or replace clinical pathology. A definitive diagnosis of skin malignancy requires
          in-person dermoscopic examination, histological evaluation, and tissue biopsy by a licensed dermatologist.
        </p>
      </div>

      {/* Section 1: Dataset Bias & Fitzpatrick Skintypes */}
      <div className="card" style={{ marginBottom: '20px' }}>
        <h2 style={{ fontSize: '18px', marginTop: 0 }}>1. Dataset Representation &amp; Phototype Bias</h2>
        <p style={{ fontSize: '14px', lineHeight: '1.6' }}>
          The convolutional neural network backbone was trained on the benchmark <strong>HAM10000</strong> dataset
          (ViDIR Group, Medical University of Vienna and Cliff Rosendahl, Queensland).
        </p>
        <div style={{ backgroundColor: 'var(--bg-card-subtle, rgba(0,0,0,0.02))', padding: '12px 16px', borderRadius: '8px', marginBottom: '12px', borderLeft: '4px solid var(--teal, #0d9488)' }}>
          <h4 style={{ margin: '0 0 6px 0', fontSize: '14px' }}>Known Demographic Limitations:</h4>
          <ul style={{ margin: 0, paddingLeft: '20px', fontSize: '13.5px', lineHeight: '1.5' }}>
            <li><strong>Geographic origin:</strong> Images were collected almost exclusively from European and Australian clinical populations.</li>
            <li><strong>Skin Phototype Distribution:</strong> Over 85% of cases correspond to Fitzpatrick phototypes I, II, and III (fair to light skin). Phototypes IV, V, and VI (brown, deeply pigmented, and Black skin) are substantially under-represented in the corpus.</li>
            <li><strong>Clinical Consequence:</strong> The model may exhibit degraded sensitivity or false classifications on deeply pigmented skin or non-Caucasian presentations of acral lentiginous melanoma.</li>
          </ul>
        </div>
        <p style={{ fontSize: '13.5px', lineHeight: '1.5', margin: 0 }} className="mut">
          We explicitly warn all users that predictions on darker skin phototypes carry higher systemic variance.
        </p>
      </div>

      {/* Section 2: Dermoscopy vs Smartphone Imaging */}
      <div className="card" style={{ marginBottom: '20px' }}>
        <h2 style={{ fontSize: '18px', marginTop: 0 }}>2. Dermoscopic Imaging vs. Smartphone Cameras</h2>
        <p style={{ fontSize: '14px', lineHeight: '1.6' }}>
          Standard training datasets use <strong>epiluminescence dermoscopy</strong>—specialized clinical optical devices
          with cross-polarized lighting and liquid immersion that eliminate surface skin reflections to visualize sub-epidermal melanin patterns.
        </p>
        <p style={{ fontSize: '14px', lineHeight: '1.6' }}>
          In contrast, consumer smartphone photographs suffer from:
        </p>
        <ul style={{ fontSize: '13.5px', lineHeight: '1.6', margin: '0 0 12px 0', paddingLeft: '20px' }}>
          <li>Variable ambient illumination and uncalibrated white balance.</li>
          <li>Specular flash glares and shadows that distort color variation.</li>
          <li>Out-of-focus blurs, camera compression artifacts, and inconsistent distance-to-lesion scale.</li>
        </ul>
        <p style={{ fontSize: '13.5px', lineHeight: '1.6', margin: 0 }} className="mut">
          To mitigate this discrepancy, our pipeline implements automatic circular crop heuristics, high-resolution Lanczos resampling,
          and normalized edge gradient inspections. However, consumer camera capture can never match dermoscopic diagnostic fidelity.
        </p>
      </div>

      {/* Section 3: Shannon Entropy & Uncertainty */}
      <div className="card" style={{ marginBottom: '20px' }}>
        <h2 style={{ fontSize: '18px', marginTop: 0 }}>3. Uncertainty Quantification (Normalized Shannon Entropy)</h2>
        <p style={{ fontSize: '14px', lineHeight: '1.6' }}>
          Conventional classifiers often output confident mispredictions when faced with ambiguous images.
          SkinGuard AI computes the <strong>Normalized Shannon Entropy</strong> across all 7 lesion probability classes:
        </p>
        <div style={{ backgroundColor: 'var(--bg-card-subtle, rgba(0,0,0,0.03))', padding: '10px 14px', borderRadius: '6px', fontFamily: 'monospace', fontSize: '13px', marginBottom: '12px' }}>
          H(P) = - ∑ [ p_i * log2(p_i) ] / log2(7)
        </div>
        <p style={{ fontSize: '13.5px', lineHeight: '1.6' }}>
          When classification entropy is high (uncertainty &gt; 0.50) or top-class confidence is low (&lt; 0.45),
          the system <strong>refuses to guess</strong>. Instead, it categorizes the result as:
        </p>
        <div style={{ padding: '10px 14px', borderRadius: '6px', backgroundColor: 'rgba(13, 148, 136, 0.1)', color: 'var(--teal-dark, #0f766e)', fontWeight: 600, fontSize: '14px', marginBottom: '12px' }}>
          "Inconclusive — Visual presentation is ambiguous. Please consult a dermatologist."
        </div>
        <p style={{ fontSize: '13px', lineHeight: '1.5', margin: 0 }} className="mut">
          Grad-CAM saliency heatmaps are generated simultaneously so clinicians and patients can see exactly which visual regions
          informed the neural network's activation.
        </p>
      </div>

      {/* Section 4: Current Model Status */}
      <div className="card" style={{ marginBottom: '24px' }}>
        <h2 style={{ fontSize: '18px', marginTop: 0 }}>4. Transparent Disclosure of Current Model Checkpoint</h2>
        <p style={{ fontSize: '14px', lineHeight: '1.6' }}>
          The active instance of the ML service is currently loaded with an <strong>experimental placeholder smoke-test model</strong>
          (fine-tuned MobileNetV2 architecture with verified pipeline integration, Grad-CAM activation, and Shannon entropy estimation).
        </p>
        <p style={{ fontSize: '14px', lineHeight: '1.6' }}>
          Because this is a demonstration environment, inference predictions are intended to validate the full-stack
          engineering workflow (React, Express, PyTorch FastAPI) and should <strong>never be interpreted as clinical truth</strong>.
          To prevent misleading statistical indications, <strong>mathematical cancer possibility percentages and likelihood bands appear ONLY when the model prediction confidence is &ge; 60% (&ge; 0.60)</strong>.
          When confidence is below 60%, the possibility indicator is explicitly marked as unestimable and the user is directed to the clinical ABCDE findings and professional dermatological consultation.
        </p>
      </div>

      {/* Section 5: Cancer Categories, Language Rules & Non-Lesion Gate */}
      <div className="card" style={{ marginBottom: '24px' }}>
        <h2 style={{ fontSize: '18px', marginTop: 0 }}>5. Cancer Categories, 3-State Lesion Gate &amp; Language Standards</h2>
        <p style={{ fontSize: '14px', lineHeight: '1.6' }}>
          To prevent alarmism and protect patient safety, SkinGuard AI enforces strict communication and screening guardrails:
        </p>
        <div style={{ backgroundColor: 'var(--bg-card-subtle, rgba(0,0,0,0.02))', padding: '12px 16px', borderRadius: '8px', marginBottom: '12px', borderLeft: '4px solid #0d9488' }}>
          <h4 style={{ margin: '0 0 6px 0', fontSize: '14px' }}>Diagnostic Categories:</h4>
          <ul style={{ margin: 0, paddingLeft: '20px', fontSize: '13.5px', lineHeight: '1.5' }}>
            <li><strong>Malignant-type patterns:</strong> Melanoma pattern, Basal cell carcinoma pattern.</li>
            <li><strong>Pre-cancerous patterns:</strong> Actinic keratosis / Bowen's disease pattern.</li>
            <li><strong>Benign-type patterns:</strong> Melanocytic nevus (mole), Benign keratosis, Dermatofibroma, Vascular lesion.</li>
            <li><strong>Healthy skin:</strong> No lesion or wound detected / healthy-looking skin surface (Risk: NONE).</li>
            <li><strong>Unable to assess:</strong> Insufficient contrast or border ambiguity without confirmed lesion (Risk: NOT ASSESSED).</li>
          </ul>
        </div>
        <p style={{ fontSize: '14px', lineHeight: '1.6' }}>
          <strong>Strict Linguistic Standards:</strong> The platform uses phrases such as <em>"pattern consistent with"</em>, <em>"model suggests"</em>, and <em>"mathematical possibility estimate"</em>. The system is strictly forbidden from asserting <em>"you have cancer"</em>, <em>"diagnosed"</em>, or <em>"confirmed"</em>.
        </p>
        <p style={{ fontSize: '14px', lineHeight: '1.6', margin: 0 }}>
          <strong>3-State Lesion-Presence Gate:</strong> Before computing risk or running ABCDE checks, an automated gate categorizes inputs as <code>LESION_PRESENT</code>, <code>NO_LESION_CONFIDENT</code> (healthy skin, Risk NONE), or <code>CANNOT_ASSESS</code> (Risk NOT ASSESSED). Unlesioned body parts and ambiguous non-lesions do not trigger false high-risk alerts.
        </p>
      </div>

      {/* Action CTA */}
      <div style={{ textAlign: 'center', marginBottom: '32px' }}>
        <NavLink to="/detect" className="btn p" style={{ textDecoration: 'none', display: 'inline-block' }}>
          Proceed to Lesion Screening Tool →
        </NavLink>
      </div>
    </div>
  );
}

