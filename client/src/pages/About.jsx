import React, { useState, useEffect } from 'react';
import { api } from '../utils/api';

export default function About() {
  const [modelInfo, setModelInfo] = useState(null);

  useEffect(() => {
    api
      .get('/model-info')
      .then((res) => setModelInfo(res.data))
      .catch(() => {
        setModelInfo({
          model_architecture: 'MobileNetV2 (Transfer Learning)',
          smoke_test_run: true,
          warning: 'Demo model – not yet fully trained',
        });
      });
  }, []);

  const classes7 = [
    ['akiec', 'Actinic Keratosis / Bowen’s Disease (pre-malignant / in-situ)'],
    ['bcc', 'Basal Cell Carcinoma (malignant non-melanoma skin cancer)'],
    ['bkl', 'Benign Keratosis (seborrheic keratosis, solar lentigo, lichen planus-like)'],
    ['df', 'Dermatofibroma (benign dermal lesion)'],
    ['mel', 'Melanoma (malignant melanocytic neoplasm)'],
    ['nv', 'Melanocytic Nevi (benign moles)'],
    ['vasc', 'Vascular Lesions (angiomas, angiokeratomas, pyogenic granulomas)'],
  ];

  const cards = [
    ['Skin: First Line of Defence', 'The cutaneous barrier provides mechanical and immunological defense against pathogens. Wounds initiate a cascade of healing.'],
    ['Four Phases of Healing', '1. Haemostasis (clotting) → 2. Inflammation (phagocytosis) → 3. Proliferation (granulation) → 4. Remodelling (collagen maturation).'],
    ['Non-Healing Wounds & Cancer', 'Chronic ulcers that fail to heal or spontaneously reopen can indicate underlying malignancies (e.g. Marjolin ulcer or BCC).'],
    ['Early Diagnostic Window', 'Malignant melanoma and high-risk carcinomas have high cure rates when excised early before dermal invasion or metastasis.'],
    ['Transfer Learning in Dermatology', 'MobileNetV2 pre-trained on ImageNet reuses general low-level visual features (edges, textures) fine-tuned on HAM10000 dermoscopy.'],
    ['Explainable AI with Grad-CAM', 'Gradient-weighted Class Activation Mapping computes spatial gradient activations to reveal what pixels drove the AI decision.'],
    ['Clinical AI Limitations', 'This project has had no clinical testing. It must never substitute for biopsy, dermoscopy, or physical exam by a specialist.'],
  ];

  const studies = [
    ['Esteva et al. (2017, Nature)', 'Dermatologist-level classification of skin cancer with deep neural networks.'],
    ['Haenssle et al. (2018, Ann Oncol)', 'Comparison of a deep learning CNN with 58 dermatologists on dermoscopy images.'],
    ['Codella et al. / ISIC Archive', 'International Skin Imaging Collaboration open dataset benchmark repository.'],
    ['Tschandl et al. (2018, Sci Data)', 'The HAM10000 dataset: A large collection of multi-source dermatoscopic images of common pigmented skin lesions.'],
    ['Daneshjou et al. (2022, Science Adv)', 'Disparities in dermatology AI performance across diverse skin tones and Fitzpatrick phototypes.'],
    ['Wang et al. (2020)', 'Automated wound segmentation using deep convolutional and morphological methods.'],
  ];

  return (
    <div>
      <h1>About SkinGuard AI</h1>
      <p className="mut">
        A Biology for Engineers class project. It cannot identify skin cancer.
      </p>

      {/* Live Model Architecture & Status Callout */}
      <div className="card" style={{ marginBottom: '20px', border: '1px solid var(--c1)', backgroundColor: 'var(--c10)' }}>
        <h3 style={{ margin: '0 0 8px 0', color: 'var(--c1)' }}>
          Active Machine Learning Model Information
        </h3>
        <p style={{ margin: '0 0 8px 0', fontSize: '13px' }}>
          <b>Architecture:</b> {modelInfo?.model_architecture || 'MobileNetV2 (ImageNet Pre-trained Transfer Learning)'}
          <br />
          <b>Training Reference Dataset:</b> HAM10000 (10,015 dermatoscopic images)
        </p>

        {modelInfo?.smoke_test_run !== false ? (
          <div
            style={{
              padding: '10px 14px',
              backgroundColor: '#fffbeb',
              borderLeft: '4px solid #f59e0b',
              color: '#92400e',
              borderRadius: '4px',
              fontSize: '12px',
            }}
          >
            <b>⚠️ Demo Model Active (Smoke Test):</b> The currently loaded model weights are an experimental placeholder trained for 1 epoch on a 200-image subset to verify the end-to-end pipeline locally on macOS.
            {modelInfo?.overall_accuracy != null && (
              <> Saved test result: {(modelInfo.overall_accuracy * 100).toFixed(1)}% accuracy and {(modelInfo.melanoma_vs_rest_sensitivity * 100).toFixed(0)}% of melanomas found.</>
            )}
            {' '}Full training (<code>train_colab.ipynb</code>) would improve the score, but would still not make this a medical tool.
            In accordance with clinical safety guidelines, numerical cancer possibility estimates and likelihood bands are strictly withheld when model confidence is under 60% (confidence &lt; 0.60).
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px', fontSize: '12px' }}>
            <div><b>Overall Accuracy:</b> {(modelInfo?.overall_accuracy * 100).toFixed(1)}%</div>
            <div><b>Macro ROC-AUC:</b> {modelInfo?.macro_roc_auc?.toFixed(3)}</div>
            <div><b>Melanoma Sensitivity:</b> {(modelInfo?.melanoma_vs_rest_sensitivity * 100).toFixed(1)}%</div>
          </div>
        )}
      </div>

      {/* 7 Diagnostic Categories */}
      <h2>The 7 HAM10000 Diagnostic Categories &amp; Healthy Skin Handling</h2>
      <div className="card" style={{ marginBottom: '20px' }}>
        <p style={{ fontSize: '13.5px', lineHeight: '1.5', marginTop: 0 }}>
          SkinGuard AI categorizes dermatological patterns into clear risk-tiered groups:
          <strong> Malignant-type patterns</strong> (Melanoma, Basal cell carcinoma),
          <strong> Pre-cancerous patterns</strong> (Actinic keratosis),
          <strong> Benign-type patterns</strong> (Nevi, Benign keratoses, Dermatofibroma, Vascular lesions), and
          <strong> Healthy skin</strong> (No lesion detected).
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '10px' }}>
          {classes7.map(([code, description]) => (
            <div key={code} style={{ padding: '6px 0', borderBottom: '1px solid var(--line)' }}>
              <span
                style={{
                  display: 'inline-block',
                  width: '56px',
                  fontFamily: 'monospace',
                  fontWeight: 700,
                  color: 'var(--c1)',
                }}
              >
                {code}
              </span>
              <span style={{ fontSize: '13px' }}>{description}</span>
            </div>
          ))}
        </div>
        <div style={{ marginTop: '12px', padding: '10px 12px', backgroundColor: 'var(--c10)', borderRadius: '6px', fontSize: '12px', color: 'var(--fg)' }}>
          <strong>🛡️ Lesion-Presence Gate:</strong> Before computing clinical risk, an automated gate verifies whether an actual focal lesion is present. It can be wrong in both directions, including missing a real spot.
        </div>
      </div>

      {/* Clinical Foundations Grid */}
      <h2>Biological &amp; Engineering Principles</h2>
      <div className="grid" style={{ marginBottom: '22px' }}>
        {cards.map(([title, desc], i) => (
          <div key={i} className="card">
            <b>{title}</b>
            <div className="mut" style={{ marginTop: '6px', fontSize: '13px', lineHeight: '1.4' }}>
              {desc}
            </div>
          </div>
        ))}
      </div>

      {/* Research References */}
      <h2>Academic References (other teams&rsquo; work, not results from this project)</h2>
      <div className="grid" style={{ marginBottom: '20px' }}>
        {studies.map(([title, desc], i) => (
          <div key={i} className="card">
            <b>{title}</b>
            <div className="mut" style={{ marginTop: '4px', fontSize: '12px' }}>
              {desc}
            </div>
          </div>
        ))}
      </div>

      {/* System Workflow */}
      <h2>Integrated System Workflow</h2>
      <div className="card">
        <p>
          <b>Lesion Screening Pipeline:</b> Digital Image Upload &rarr; Magic-byte Validation &amp; EXIF Stripping &rarr; MobileNetV2 Softmax Inference + Entropy Uncertainty &rarr; Grad-CAM Spatial Heatmap &rarr; ABCDE Feature Segmentation &rarr; Unified Risk Assessment
        </p>
        <p style={{ marginTop: '8px' }}>
          <b>Wound Monitoring Pipeline:</b> Serial Observation Photos &rarr; Otsu Color Distance Masking &rarr; Morphological Boundary Clean-up &rarr; Area Quantification (cm&sup2; or Relative %) &rarr; Historical First-vs-Latest Comparison &rarr; Healing Trajectory Trend
        </p>
      </div>
    </div>
  );
}
