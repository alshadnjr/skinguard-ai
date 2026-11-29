import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import ReportTable from '../ReportTable';

describe('ReportTable Component', () => {
  const sampleReport = {
    _id: 'test_id_12345',
    risk: 'HIGH',
    summary: 'Model classified lesion as melanoma with 85.0% confidence. Prompt medical assessment advised.',
    nextAction: 'Prompt medical assessment by a dermatologist is recommended.',
    imageUrl: 'http://localhost:5050/api/uploads/img_test.jpg',
    gradcamUrl: 'http://localhost:5050/api/uploads/gradcam_test.jpg',
    modelResult: {
      label: 'mel',
      display_name: 'Melanoma',
      confidence: 0.85,
      uncertainty: 0.22,
      model_version: 'v1.0.0-mobilenetv2',
      probabilities: { mel: 0.85, nv: 0.10, bcc: 0.05 },
    },
    abcdeFeatures: [
      { key: 'Asymmetry', value: '0.42', flag: true, note: 'Asymmetrical shape' },
      { key: 'Border irregularity', value: '1.55', flag: true, note: 'Irregular border' },
      { key: 'Colour variation', value: '4', flag: true, note: '4 color groups' },
      { key: 'Diameter', value: '7.5 mm', flag: true, note: 'Over 6 mm threshold' },
      { key: 'Visible texture', value: '52.1', flag: true, note: 'High texture variation' },
      { key: 'Evolution', value: 'Reported', flag: true, note: 'Patient reported change' },
    ],
    createdAt: new Date().toISOString(),
  };

  it('renders model classification, confidence, and uncertainty score', () => {
    render(<ReportTable report={sampleReport} />);
    expect(screen.getAllByText('Melanoma').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/85\.0%/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/22\.0%/).length).toBeGreaterThanOrEqual(1);
  });

  it('renders ABCDE features table with flags', () => {
    render(<ReportTable report={sampleReport} />);
    expect(screen.getByText('Asymmetry')).toBeInTheDocument();
    expect(screen.getByText('0.42')).toBeInTheDocument();
    expect(screen.getAllByText(/⚠ FLAGGED/).length).toBe(6);
  });

  it('renders download PDF button, fairness warning, and medical disclaimer', () => {
    render(<ReportTable report={sampleReport} />);
    expect(screen.getByText(/Download PDF Report/i)).toBeInTheDocument();
    expect(screen.getByText(/Skin tone fairness notice/i)).toBeInTheDocument();
    expect(screen.getByText(/IMPORTANT MEDICAL DISCLAIMER/i)).toBeInTheDocument();
  });

  it('renders inconclusive notice when model result is inconclusive', () => {
    const inconclusiveReport = {
      ...sampleReport,
      risk: 'MODERATE',
      modelResult: {
        label: 'inconclusive',
        display_name: 'Inconclusive – see a dermatologist',
        confidence: 0.32,
        uncertainty: 0.95,
      },
      abcdeFeatures: [
        { key: 'Asymmetry', value: '0.12', flag: false, note: 'Symmetric' },
      ],
    };
    render(<ReportTable report={inconclusiveReport} />);
    expect(screen.getAllByText('Inconclusive – see a dermatologist').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Inconclusive Assessment/i)).toBeInTheDocument();
  });

  it('renders friendly No lesion detected state when risk is NONE', () => {
    const healthyReport = {
      _id: 'test_healthy_1',
      risk: 'NONE',
      gateStatus: 'NO_LESION',
      category: 'No lesion detected / healthy-looking skin',
      summary: 'No lesion or wound detected. Healthy-looking skin surface.',
      nextAction: 'Maintain routine sun protection and monitor for changes.',
      modelResult: { label: 'inconclusive', confidence: 0.16 },
      abcdeFeatures: [],
      createdAt: new Date().toISOString(),
    };
    render(<ReportTable report={healthyReport} />);
    expect(screen.getAllByText(/No Lesion or Wound Detected/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Close-up photography tip/i)).toBeInTheDocument();
    expect(screen.queryByText(/Detected ABCDE Visual Characteristics/i)).not.toBeInTheDocument();
  });

  it('renders RETAKE state when image quality is insufficient without clinical risk', () => {
    const retakeReport = {
      _id: 'test_retake_1',
      risk: 'RETAKE',
      gateStatus: 'RETAKE',
      category: 'Image quality insufficient',
      summary: 'Photo appears blurry or out of focus.',
      nextAction: 'Please retake following camera guidance tips.',
      modelResult: {},
      abcdeFeatures: [],
      createdAt: new Date().toISOString(),
    };
    render(<ReportTable report={retakeReport} />);
    expect(screen.getByText(/Image Quality Insufficient – Please Retake/i)).toBeInTheDocument();
    expect(screen.getByText(/Hold the camera steady 10–15 cm from the skin/i)).toBeInTheDocument();
  });

  it('renders possibility of skin cancer indicator, progress bar, and disclaimer (Step 11B)', () => {
    const cancerReport = {
      ...sampleReport,
      category: 'Melanoma pattern (malignant skin cancer type)',
      cancerPossibility: {
        malignantPossibility: 65.5,
        precancerPossibility: 5.0,
        band: 'High possibility – see a dermatologist soon',
        mostLikelyType: 'Melanoma pattern',
        isLowConfidence: false,
        topClasses: [
          { label: 'mel', plainName: 'Melanoma', percentage: 65.5 },
          { label: 'nv', plainName: 'Mole / Nevus', percentage: 20.0 },
          { label: 'bcc', plainName: 'Basal cell carcinoma', percentage: 10.0 },
        ],
        disclaimer: 'This percentage is a mathematical model estimate based on image features, not a clinical diagnosis.',
      },
    };
    render(<ReportTable report={cancerReport} />);
    expect(screen.getByText(/Possibility of skin cancer \(model estimate\): 65\.5%/i)).toBeInTheDocument();
    expect(screen.getByText('High possibility – see a dermatologist soon')).toBeInTheDocument();
    expect(screen.getByText(/Most likely type:/i)).toBeInTheDocument();
    expect(screen.getByText(/mathematical model estimate based on image features/i)).toBeInTheDocument();
    expect(screen.getByText(/🏷️ Melanoma pattern/i)).toBeInTheDocument();
  });

  it('renders unreliable message and suppresses numeric values when cancerPossibility is unreliable (Step 11C)', () => {
    const unreliableReport = {
      ...sampleReport,
      cancerPossibility: {
        malignantPossibility: 42.0,
        precancerPossibility: 8.0,
        band: 'Moderate possibility',
        isReliable: false,
        unreliableMessage: 'Model could not reliably estimate – not enough confidence. Use the ABCDE findings and see a dermatologist if concerned.',
        disclaimer: 'This percentage is a mathematical model estimate based on image features, not a clinical diagnosis.',
      },
    };
    render(<ReportTable report={unreliableReport} />);
    expect(screen.getByText(/Model could not reliably estimate – not enough confidence/i)).toBeInTheDocument();
    expect(screen.queryByText(/Possibility of skin cancer \(model estimate\): 42/i)).not.toBeInTheDocument();
    expect(screen.queryByText('Moderate possibility')).not.toBeInTheDocument();
  });

  it('renders Unable to Assess state when risk is NOT ASSESSED / CANNOT_ASSESS (Step 11D)', () => {
    const cannotAssessReport = {
      _id: 'test_cannot_assess_1',
      risk: 'NOT ASSESSED',
      gateStatus: 'CANNOT_ASSESS',
      category: 'Ambiguous image features',
      summary: 'Image features are ambiguous or border contrast is insufficient.',
      nextAction: 'Take a clear, well-lit photo focused on the skin area of concern.',
      modelResult: {},
      abcdeFeatures: [],
      createdAt: new Date().toISOString(),
    };
    render(<ReportTable report={cannotAssessReport} />);
    expect(screen.getByText(/Unable to Reliably Assess Image/i)).toBeInTheDocument();
    expect(screen.getByText(/evidence of a distinct focal lesion is ambiguous/i)).toBeInTheDocument();
    expect(screen.queryByText(/Detected ABCDE Visual Characteristics/i)).not.toBeInTheDocument();
  });

  it('renders affected area and segmentation mask overlay for a lesion (Step 11E)', () => {
    const lesionAreaReport = {
      ...sampleReport,
      maskOverlayUrl: 'http://localhost:5050/api/uploads/lesion_mask_test.jpg',
      affectedArea: {
        photoPct: 12.5,
        skinPct: 14.8,
        areaCm2: null,
        isReliable: true,
        reliabilityScore: 'HIGH',
        measurementBasis: 'relative estimate, not a real size',
      },
    };
    render(<ReportTable report={lesionAreaReport} />);
    expect(screen.getByText(/Affected area: Approx\. 12\.5% of the photo and ~14\.8% of the visible skin region/i)).toBeInTheDocument();
    expect(screen.getByText(/approximate relative estimate, not a real size/i)).toBeInTheDocument();
    expect(screen.getByText('Segmentation Mask Overlay')).toBeInTheDocument();
  });

  it('renders calibrated cm² area when available (Step 11E)', () => {
    const calibratedReport = {
      ...sampleReport,
      affectedArea: {
        photoPct: 8.2,
        skinPct: 9.5,
        areaCm2: 1.45,
        isReliable: true,
        reliabilityScore: 'HIGH',
        measurementBasis: 'calibrated cm²',
      },
    };
    render(<ReportTable report={calibratedReport} />);
    expect(screen.getByText(/1\.45 cm²/i)).toBeInTheDocument();
    expect(screen.queryByText(/relative estimate, not a real size/i)).not.toBeInTheDocument();
  });

  it('renders unreliable fallback when area could not be measured reliably (Step 11E & 11F)', () => {
    const unreliableAreaReport = {
      ...sampleReport,
      affectedArea: {
        photoPct: null,
        skinPct: null,
        areaCm2: null,
        isReliable: false,
        reliabilityScore: 'LOW',
        unreliableReasons: ['Segmentation touches a significant share of the image border.'],
        fallbackReason: 'Outline may be inaccurate – check it yourself, or enter the size manually.',
        measurementBasis: 'relative estimate, not a real size',
      },
    };
    render(<ReportTable report={unreliableAreaReport} />);
    expect(screen.getByText(/Outline may be inaccurate – check it yourself, or enter the size manually/i)).toBeInTheDocument();
    expect(screen.getByText(/Segmentation touches a significant share of the image border/i)).toBeInTheDocument();
  });

  it('renders No affected area detected when risk is NONE (Step 11E)', () => {
    const healthyReport = {
      _id: 'test_healthy_area_1',
      risk: 'NONE',
      gateStatus: 'NO_LESION_CONFIDENT',
      category: 'No lesion detected / healthy-looking skin',
      summary: 'No lesion detected.',
      modelResult: {},
      abcdeFeatures: [],
      affectedArea: {
        isNoLesion: true,
        isReliable: false,
        message: 'No affected area detected',
      },
      createdAt: new Date().toISOString(),
    };
    render(<ReportTable report={healthyReport} />);
    expect(screen.getByText(/No affected area detected/i)).toBeInTheDocument();
  });
});
