import React from 'react';
import { useNavigate } from 'react-router-dom';

export default function Home() {
  const navigate = useNavigate();

  const steps = [
    ["1 Preprocess", "Images are resized and normalised."],
    ["2 Analyse", "A CNN (or visual feature analysis in demo mode) examines asymmetry, border, colour, diameter and texture."],
    ["3 Classify", "With a trained model, lesions map to HAM10000 categories."],
    ["4 Estimate risk", "Low, moderate or high, with a recommended next step."]
  ];

  const conditions = [
    "Melanoma",
    "Melanocytic nevus (mole)",
    "Basal cell carcinoma",
    "Actinic keratosis",
    "Benign keratosis",
    "Dermatofibroma",
    "Vascular lesions"
  ];

  return (
    <div>
      <div className="hero">
        <span className="tag">AI-Powered Skin Disease Identification and Wound Healing Monitor</span>
        <h1>Look after your skin with SkinGuard AI</h1>
        <p>
          Upload a skin photograph for experimental visual screening, or track how a wound heals over
          time with charts and side-by-side comparison.
        </p>
        <div className="row">
          <button type="button" className="btn" onClick={() => navigate('/detect')}>
            Analyse Skin Image
          </button>
          <button type="button" className="btn o" onClick={() => navigate('/wound')}>
            Monitor Wound Healing
          </button>
        </div>
      </div>

      <h2>How AI-based skin analysis works</h2>
      <div className="grid">
        {steps.map(([title, desc], i) => (
          <div key={i} className="card">
            <b>{title}</b>
            <div className="mut">{desc}</div>
          </div>
        ))}
      </div>

      <h2>Conditions assessed</h2>
      <div>
        {conditions.map((c) => (
          <span key={c} className="tag">
            {c}
          </span>
        ))}
      </div>
      <p className="mut">
        The neural network maps visual features across the 7 HAM10000 diagnostic categories alongside
        Grad-CAM saliency heatmaps. The active deployment runs an experimental research checkpoint for
        system integration verification and does not provide clinical diagnoses.
      </p>

      <h2>Why early detection matters</h2>
      <div className="card">
        Many skin cancers are most treatable when found early. Lesions that change, bleed, crust or
        do not heal should be examined by a dermatologist.
      </div>

      <div className="ban" style={{ marginTop: '20px' }}>
        <b>Medical disclaimer.</b> This is an academic screening and monitoring prototype, not a medical
        diagnostic system. It cannot diagnose skin diseases or confirm skin cancer.
      </div>
    </div>
  );
}

