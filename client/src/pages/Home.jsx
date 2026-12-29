import React from 'react';
import { useNavigate } from 'react-router-dom';

export default function Home() {
  const navigate = useNavigate();

  const steps = [
    ["1 Preprocess", "Images are resized and normalised."],
    ["2 Analyse", "A CNN (or visual feature analysis in demo mode) examines asymmetry, border, colour, diameter and texture."],
    ["3 Classify", "The model picks one of 7 HAM10000 categories. It has barely been trained, so its picks are mostly wrong."],
    ["4 Score", "The demo shows a low, moderate or high score. The score has not been shown to match real risk."]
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
        <span className="tag">Student engineering demo</span>
        <h1>SkinGuard AI: how a skin-image app is built</h1>
        <p>
          A class project that joins a web app, an API and an image model. It cannot tell you whether a
          spot is safe or dangerous.
        </p>
        <div className="row">
          <button type="button" className="btn" onClick={() => navigate('/detect')}>
            Try the image demo
          </button>
          <button type="button" className="btn o" onClick={() => navigate('/wound')}>
            Try the wound log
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

      <h2>Categories in the training dataset</h2>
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

