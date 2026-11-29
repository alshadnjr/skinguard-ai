import React, { useState } from 'react';
import RiskBanner from './RiskBanner';
import SecureImage from './SecureImage';
import { fmt } from '../utils/constants';
import { downloadAnalysisPdf } from '../utils/pdfReport';

export default function ReportTable({ report }) {
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  if (!report) return null;

  const modelRes = report.modelResult || {};
  const isLabelInconclusive = !modelRes.label || modelRes.label === 'inconclusive' || modelRes.label === 'Not classified';
  const isQualityInconclusive = (!report.abcdeFeatures || report.abcdeFeatures.length === 0);

  const isRetake = report.risk === 'RETAKE' || report.gateStatus === 'RETAKE';
  const isCannotAssess = report.risk === 'NOT ASSESSED' || report.gateStatus === 'CANNOT_ASSESS';
  const isNoLesion = (report.risk === 'NONE' || report.gateStatus === 'NO_LESION_CONFIDENT' || report.gateStatus === 'NO_LESION') && !isCannotAssess && !isRetake;

  const category = report.category || (isNoLesion ? 'No lesion detected / healthy-looking skin' : isCannotAssess ? 'Unable to reliably assess image' : isRetake ? 'Image quality insufficient' : 'Screening pattern');
  const cancerPossibility = report.cancerPossibility;

  const confidence = modelRes.confidence !== null && modelRes.confidence !== undefined ? modelRes.confidence : null;
  const uncertainty = modelRes.uncertainty !== null && modelRes.uncertainty !== undefined ? modelRes.uncertainty : null;
  const modelVersion = modelRes.model_version || 'v1.0.0-mobilenetv2';
  const fairnessNotice = modelRes.fairness_notice ||
    'Accuracy may vary across diverse skin tones and Fitzpatrick phototypes (I–VI). Benchmark dermatology datasets predominantly feature fair skin.';

  // Top 3 probabilities
  const sortedProbabilities = modelRes.probabilities && typeof modelRes.probabilities === 'object'
    ? Object.entries(modelRes.probabilities)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
    : [];

  const handleDownloadPdf = async () => {
    setIsGeneratingPdf(true);
    try {
      await downloadAnalysisPdf(report);
    } catch (err) {
      alert('Could not generate PDF: ' + err.message);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  return (
    <div className="report-container" style={{ marginTop: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
        <RiskBanner risk={report.risk} modelVersion={modelVersion} />
        <button
          type="button"
          onClick={handleDownloadPdf}
          disabled={isGeneratingPdf}
          className="btn"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            backgroundColor: 'var(--c1)',
            color: '#fff',
            padding: '6px 14px',
            borderRadius: '6px',
            fontSize: '13px',
            fontWeight: 500,
            cursor: 'pointer',
          }}
        >
          {isGeneratingPdf ? 'Generating PDF...' : '📄 Download PDF Report'}
        </button>
      </div>

      {/* Category Chip */}
      <div style={{ marginBottom: '14px' }}>
        <span
          style={{
            display: 'inline-block',
            padding: '4px 12px',
            borderRadius: '16px',
            fontSize: '13px',
            fontWeight: 600,
            backgroundColor: isNoLesion ? '#ecfdf5' : isCannotAssess ? '#f1f5f9' : isRetake ? '#fffbeb' : category.includes('malignant') ? '#fef2f2' : category.includes('pre-cancerous') ? '#fff7ed' : '#f0fdf4',
            color: isNoLesion ? '#047857' : isCannotAssess ? '#475569' : isRetake ? '#b45309' : category.includes('malignant') ? '#b91c1c' : category.includes('pre-cancerous') ? '#c2410c' : '#15803d',
            border: `1px solid ${isNoLesion ? '#a7f3d0' : isCannotAssess ? '#cbd5e1' : isRetake ? '#fde68a' : category.includes('malignant') ? '#fca5a5' : category.includes('pre-cancerous') ? '#fed7aa' : '#bbf7d0'}`,
          }}
        >
          🏷️ {category}
        </span>
      </div>

      {/* Step 11E & 11F: Affected Area Display */}
      {isNoLesion ? (
        <div
          style={{
            border: '1px solid #a7f3d0',
            borderRadius: '8px',
            padding: '12px 16px',
            backgroundColor: '#ecfdf5',
            color: '#065f46',
            marginBottom: '16px',
            fontSize: '13.5px',
          }}
        >
          <b>Affected Area:</b> No affected area detected
        </div>
      ) : !isRetake && !isCannotAssess && report.affectedArea ? (
        <div
          style={{
            border: '1px solid var(--line)',
            borderRadius: '8px',
            padding: '14px 16px',
            backgroundColor: 'var(--bg2)',
            marginBottom: '16px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
            <span style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--mut)' }}>
              Lesion Area Measurement
            </span>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 600,
                padding: '2px 8px',
                borderRadius: '12px',
                backgroundColor: (report.affectedArea.reliabilityScore === 'HIGH' || (report.affectedArea.isReliable && report.affectedArea.reliabilityScore !== 'LOW')) ? '#d1fae5' : '#fef3c7',
                color: (report.affectedArea.reliabilityScore === 'HIGH' || (report.affectedArea.isReliable && report.affectedArea.reliabilityScore !== 'LOW')) ? '#065f46' : '#92400e',
              }}
            >
              Reliability: {report.affectedArea.reliabilityScore || (report.affectedArea.isReliable ? 'HIGH' : 'LOW')}
            </span>
          </div>

          {(report.affectedArea.isReliable === false || report.affectedArea.reliabilityScore === 'LOW') ? (
            <div>
              <div style={{ fontSize: '14px', fontWeight: 600, color: '#b45309' }}>
                ⚠️ Outline may be inaccurate – check it yourself, or enter the size manually.
              </div>
              <div style={{ fontSize: '12px', color: 'var(--mut)', marginTop: '4px', lineHeight: '1.4' }}>
                Measurement boundaries could not be reliably isolated without noise. No automated numerical area has been assigned.
              </div>
              {report.affectedArea.unreliableReasons && report.affectedArea.unreliableReasons.length > 0 && (
                <ul style={{ margin: '6px 0 0 18px', padding: 0, fontSize: '12px', color: 'var(--mut)' }}>
                  {report.affectedArea.unreliableReasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <div>
              <span style={{ fontSize: '14.5px', fontWeight: 600, color: 'var(--fg)' }}>
                Affected area: Approx. {report.affectedArea.photoPct}% of the photo and ~{report.affectedArea.skinPct}% of the visible skin region
              </span>
              {report.affectedArea.areaCm2 ? (
                <span style={{ marginLeft: '6px', fontWeight: 600, color: 'var(--c1)' }}>
                  (Approx. {report.affectedArea.areaCm2} cm²)
                </span>
              ) : (
                <span style={{ fontSize: '12px', color: 'var(--mut)', marginLeft: '8px' }}>
                  (approximate relative estimate, not a real size)
                </span>
              )}
            </div>
          )}
        </div>
      ) : null}

      {/* Step 11B & 11C: Possibility of Skin Cancer Indicator */}
      {cancerPossibility && !isNoLesion && !isRetake && !isCannotAssess && (
        cancerPossibility.isReliable !== false && cancerPossibility.malignantPossibility !== null ? (
          <div
            style={{
              border: '1px solid var(--line)',
              borderRadius: '8px',
              padding: '16px',
              backgroundColor: 'var(--bg2)',
              marginBottom: '16px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--fg)' }}>
                Possibility of skin cancer (model estimate): {cancerPossibility.malignantPossibility}%
              </span>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 600,
                  padding: '3px 8px',
                  borderRadius: '12px',
                  backgroundColor: cancerPossibility.malignantPossibility > 50 ? '#fee2e2' : cancerPossibility.malignantPossibility >= 20 ? '#fef3c7' : '#d1fae5',
                  color: cancerPossibility.malignantPossibility > 50 ? '#991b1b' : cancerPossibility.malignantPossibility >= 20 ? '#92400e' : '#065f46',
                }}
              >
                {cancerPossibility.band}
              </span>
            </div>

            {/* Progress bar */}
            <div style={{ height: '8px', backgroundColor: 'var(--line)', borderRadius: '4px', overflow: 'hidden', margin: '8px 0' }}>
              <div
                style={{
                  height: '100%',
                  width: `${Math.min(100, Math.max(0, cancerPossibility.malignantPossibility))}%`,
                  backgroundColor: cancerPossibility.malignantPossibility > 50 ? '#ef4444' : cancerPossibility.malignantPossibility >= 20 ? '#f59e0b' : '#10b981',
                }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px', fontSize: '12px', color: 'var(--mut)', marginTop: '4px' }}>
              <span>Most likely type: <b>{cancerPossibility.mostLikelyType}</b></span>
            </div>

            {/* Top-3 classes with percentages & categories */}
            {cancerPossibility.topClasses && cancerPossibility.topClasses.length > 0 && (
              <div style={{ marginTop: '10px', paddingTop: '8px', borderTop: '1px solid var(--line)' }}>
                <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--mut)' }}>Top 3 Class Likelihoods:</span>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '6px' }}>
                  {cancerPossibility.topClasses.map((cls) => (
                    <div
                      key={cls.label}
                      style={{
                        backgroundColor: 'var(--bg)',
                        border: '1px solid var(--line)',
                        padding: '4px 8px',
                        borderRadius: '4px',
                        fontSize: '11px',
                      }}
                    >
                      <b>{cls.plainName}</b>: {cls.percentage}%
                    </div>
                  ))}
                </div>
              </div>
            )}

            <p style={{ margin: '8px 0 0 0', fontSize: '11px', color: 'var(--mut)', lineHeight: '1.4' }}>
              ℹ️ {cancerPossibility.disclaimer}
            </p>
          </div>
        ) : (
          <div
            style={{
              border: '1px solid var(--line)',
              borderRadius: '8px',
              padding: '12px 16px',
              backgroundColor: 'var(--bg2)',
              marginBottom: '16px',
              fontSize: '12px',
              color: 'var(--mut)',
              lineHeight: '1.5',
            }}
          >
            <b>ℹ️ Cancer Possibility Estimate:</b> Model could not reliably estimate – not enough confidence. Use the ABCDE findings and see a dermatologist if concerned.
          </div>
        )
      )}

      {/* UNABLE TO ASSESS STATE GUIDANCE */}
      {isCannotAssess && (
        <div
          style={{
            border: '1px solid #cbd5e1',
            borderRadius: '8px',
            padding: '16px',
            backgroundColor: '#f8fafc',
            color: '#334155',
            marginBottom: '16px',
          }}
        >
          <h3 style={{ margin: '0 0 6px 0', fontSize: '16px', color: '#1e293b' }}>
            🔍 Unable to Reliably Assess Image
          </h3>
          <p style={{ margin: 0, fontSize: '13px', lineHeight: '1.5' }}>
            We could not reliably assess this image – evidence of a distinct focal lesion is ambiguous or could not be cleanly separated. No clinical risk score has been assigned.
          </p>
          <div style={{ marginTop: '10px', padding: '10px', backgroundColor: '#ffffff', borderRadius: '6px', border: '1px solid #e2e8f0', fontSize: '12px' }}>
            <b>💡 Next steps:</b> Please retake a well-lit, close-up photograph (10–15 cm) focused directly on the specific spot or mole of concern. If you have any ongoing concern, please have the area evaluated directly by a dermatologist or healthcare provider.
          </div>
        </div>
      )}

      {/* Friendly NO LESION DETECTED State */}
      {isNoLesion && (
        <div
          style={{
            border: '1px solid #a7f3d0',
            borderRadius: '8px',
            padding: '16px',
            backgroundColor: '#f0fdf4',
            color: '#065f46',
            marginBottom: '16px',
          }}
        >
          <h3 style={{ margin: '0 0 6px 0', fontSize: '16px', color: '#047857' }}>
            🌿 No Lesion or Wound Detected
          </h3>
          <p style={{ margin: 0, fontSize: '13px', lineHeight: '1.5' }}>
            The automated screening pipeline did not identify any suspicious focal skin lesion or open wound. The skin surface appears healthy and uniform.
          </p>
          <div style={{ marginTop: '10px', padding: '10px', backgroundColor: '#ffffff', borderRadius: '6px', border: '1px solid #d1fae5', fontSize: '12px' }}>
            <b>💡 Close-up photography tip:</b> If you are concerned about a specific mole, spot, or skin change, photograph that specific area centered up close (10–15 cm) under bright, even lighting.
          </div>
        </div>
      )}

      {/* RETAKE STATE GUIDANCE */}
      {isRetake && (
        <div
          style={{
            border: '1px solid #fde68a',
            borderRadius: '8px',
            padding: '16px',
            backgroundColor: '#fffbeb',
            color: '#92400e',
            marginBottom: '16px',
          }}
        >
          <h3 style={{ margin: '0 0 6px 0', fontSize: '16px', color: '#b45309' }}>
            📷 Image Quality Insufficient – Please Retake
          </h3>
          <p style={{ margin: 0, fontSize: '13px', lineHeight: '1.5' }}>
            {report.summary || 'The photo quality was insufficient for a reliable automated assessment. No clinical risk score has been assigned.'}
          </p>
          <ul style={{ margin: '8px 0 0 18px', padding: 0, fontSize: '12px' }}>
            <li>Hold the camera steady 10–15 cm from the skin and tap to focus.</li>
            <li>Use soft natural daylight or bright diffuse room lighting.</li>
            <li>Avoid direct camera flash reflections, severe motion blur, or dark shadows.</li>
          </ul>
        </div>
      )}

      {/* Model Result Card (Shown only when a lesion is present to prevent contradictory banners) */}
      {!isNoLesion && !isRetake && !isCannotAssess && (
        <div
          style={{
            border: '1px solid var(--line)',
            borderRadius: '8px',
            padding: '16px',
            backgroundColor: 'var(--bg2)',
            marginBottom: '16px',
          }}
        >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '8px' }}>
          <div>
            <span style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--mut)' }}>
              AI Model Classification
            </span>
            <h3 style={{ margin: '4px 0 8px 0', fontSize: '18px', color: 'var(--fg)' }}>
              {modelRes.display_name || modelRes.label || (isLabelInconclusive ? 'Inconclusive – see a dermatologist' : 'Analyzed')}
            </h3>
          </div>
          {confidence !== null && (
            <div style={{ textAlign: 'right' }}>
              <span style={{ fontSize: '20px', fontWeight: 700, color: 'var(--c1)' }}>
                {(confidence * 100).toFixed(1)}%
              </span>
              <span style={{ display: 'block', fontSize: '11px', color: 'var(--mut)' }}>Model Confidence</span>
            </div>
          )}
        </div>

        {/* Confidence & Uncertainty Bars */}
        {confidence !== null && (
          <div style={{ margin: '8px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '3px' }}>
              <span>Confidence</span>
              <span>{(confidence * 100).toFixed(1)}%</span>
            </div>
            <div style={{ height: '6px', backgroundColor: 'var(--line)', borderRadius: '3px', overflow: 'hidden' }}>
              <div
                style={{
                  height: '100%',
                  width: `${Math.min(100, Math.max(0, confidence * 100))}%`,
                  backgroundColor: 'var(--c1)',
                }}
              />
            </div>
          </div>
        )}

        {uncertainty !== null && (
          <div style={{ margin: '8px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '3px', color: 'var(--mut)' }}>
              <span>Uncertainty (Normalized Entropy)</span>
              <span>{(uncertainty * 100).toFixed(1)}%</span>
            </div>
            <div style={{ height: '6px', backgroundColor: 'var(--line)', borderRadius: '3px', overflow: 'hidden' }}>
              <div
                style={{
                  height: '100%',
                  width: `${Math.min(100, Math.max(0, uncertainty * 100))}%`,
                  backgroundColor: uncertainty > 0.7 ? '#ef4444' : uncertainty > 0.4 ? '#f59e0b' : '#10b981',
                }}
              />
            </div>
          </div>
        )}

        {/* Inconclusive Notice Box */}
        {isLabelInconclusive && (
          <div
            style={{
              marginTop: '12px',
              padding: '12px',
              backgroundColor: 'var(--c10)',
              borderLeft: '4px solid var(--c1)',
              borderRadius: '4px',
              fontSize: '13px',
            }}
          >
            <b>ℹ️ Inconclusive Assessment:</b> The AI model could not categorize this lesion with sufficient confidence (&ge; 60%).
            This is standard for ambiguous dermatoscopic patterns and does not mean the lesion is dangerous or benign.
            Evaluation by a dermatologist is recommended.
          </div>
        )}

        {/* Inconclusive Image Quality Warning with Retake Tips */}
        {isQualityInconclusive && (
          <div
            style={{
              marginTop: '12px',
              padding: '12px',
              backgroundColor: '#fffbeb',
              borderLeft: '4px solid #f59e0b',
              color: '#92400e',
              borderRadius: '4px',
              fontSize: '13px',
            }}
          >
            <b>📷 Image Quality Inconclusive:</b> A distinct lesion boundary could not be reliably isolated from the surrounding skin.
            <ul style={{ margin: '6px 0 0 18px', padding: 0 }}>
              <li>Ensure bright, diffuse natural lighting (avoid heavy flash glare or deep shadows).</li>
              <li>Hold camera steady and ensure the lesion is sharply in focus.</li>
              <li>Take a clear, perpendicular close-up with the lesion centered.</li>
            </ul>
          </div>
        )}

        {/* Top-3 Differential Probabilities */}
        {sortedProbabilities.length > 0 && (
          <div style={{ marginTop: '14px', paddingTop: '10px', borderTop: '1px solid var(--line)' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--mut)' }}>Top Differential Probabilities:</span>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '6px' }}>
              {sortedProbabilities.map(([k, v]) => (
                <div
                  key={k}
                  style={{
                    backgroundColor: 'var(--bg)',
                    border: '1px solid var(--line)',
                    padding: '4px 10px',
                    borderRadius: '4px',
                    fontSize: '12px',
                  }}
                >
                  <span style={{ fontWeight: 600, textTransform: 'uppercase' }}>{k}</span>: {(v * 100).toFixed(1)}%
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      )}

      {/* Side-by-side Images: Original, Grad-CAM Heatmap, and Segmentation Mask */}
      {(report.imageUrl || report.gradcamUrl || modelRes.gradcamUrl || report.maskOverlayUrl) && (
        <div style={{ marginBottom: '18px' }}>
          <h3 style={{ fontSize: '14px', color: 'var(--mut)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '8px' }}>
            Visual Imaging &amp; AI Attention
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
            {report.imageUrl && (
              <div style={{ border: '1px solid var(--line)', borderRadius: '6px', overflow: 'hidden', backgroundColor: 'var(--bg2)' }}>
                <div style={{ padding: '6px 10px', fontSize: '12px', fontWeight: 600, borderBottom: '1px solid var(--line)' }}>
                  Original Image
                </div>
                <SecureImage
                  src={report.imageUrl}
                  alt="Original lesion"
                  height="220px"
                  objectFit="contain"
                  style={{ width: '100%', backgroundColor: '#000' }}
                  fallbackText="Original photo could not be loaded"
                />
              </div>
            )}
            {(report.gradcamUrl || modelRes.gradcamUrl) && (
              <div style={{ border: '1px solid var(--line)', borderRadius: '6px', overflow: 'hidden', backgroundColor: 'var(--bg2)' }}>
                <div style={{ padding: '6px 10px', fontSize: '12px', fontWeight: 600, borderBottom: '1px solid var(--line)' }}>
                  Grad-CAM Heatmap Overlay
                </div>
                <SecureImage
                  src={report.gradcamUrl || modelRes.gradcamUrl}
                  alt="Grad-CAM heatmap attention overlay"
                  height="220px"
                  objectFit="contain"
                  style={{ width: '100%', backgroundColor: '#000' }}
                  fallbackText="Grad-CAM heatmap could not be loaded"
                />
              </div>
            )}
            {report.maskOverlayUrl && (
              <div style={{ border: '1px solid var(--line)', borderRadius: '6px', overflow: 'hidden', backgroundColor: 'var(--bg2)' }}>
                <div style={{ padding: '6px 10px', fontSize: '12px', fontWeight: 600, borderBottom: '1px solid var(--line)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>Segmentation Mask Overlay</span>
                  {(report.affectedArea && (report.affectedArea.isReliable === false || report.affectedArea.reliabilityScore === 'LOW')) && (
                    <span style={{ fontSize: '10px', color: '#b45309', fontWeight: 500 }}>
                      ⚠️ Uncertain outline
                    </span>
                  )}
                </div>
                <SecureImage
                  src={report.maskOverlayUrl}
                  alt="Segmentation mask overlay"
                  height="220px"
                  objectFit="contain"
                  style={{ width: '100%', backgroundColor: '#000' }}
                  fallbackText="Segmentation mask could not be loaded"
                />
                {(report.affectedArea && (report.affectedArea.isReliable === false || report.affectedArea.reliabilityScore === 'LOW')) && (
                  <div style={{ padding: '6px 10px', fontSize: '11px', color: '#b45309', backgroundColor: '#fffbeb', borderTop: '1px solid #fef3c7', lineHeight: '1.4' }}>
                    Outline may be inaccurate – check it yourself, or enter the size manually.
                  </div>
                )}
              </div>
            )}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--mut)', marginTop: '4px' }}>
            * Grad-CAM highlights the image regions that contributed most strongly to the neural network classification.
          </div>
        </div>
      )}

      {/* Metadata Table */}
      <table>
        <tbody>
          <tr>
            <th>Assessment Risk</th>
            <td><b>{report.risk}</b></td>
          </tr>
          <tr>
            <th>Primary Classification</th>
            <td>{modelRes.display_name || modelRes.label || 'Inconclusive'}</td>
          </tr>
          <tr>
            <th>Analysed Date</th>
            <td>{fmt(report.createdAt)}</td>
          </tr>
        </tbody>
      </table>

      {/* ABCDE Features Table */}
      {!isNoLesion && !isRetake && !isCannotAssess && (
        <>
          <h3 style={{ marginTop: '16px' }}>Detected ABCDE Visual Characteristics</h3>
          {report.abcdeFeatures && report.abcdeFeatures.length > 0 ? (
            <table>
              <thead>
                <tr>
                  <th>Feature</th>
                  <th>Measured Value</th>
                  <th>Status</th>
                  <th>Clinical Note</th>
                </tr>
              </thead>
              <tbody>
                {report.abcdeFeatures.map((f, idx) => (
                  <tr key={idx}>
                    <th>{f.key}</th>
                    <td>{f.value}</td>
                    <td className={f.flag ? 'fl' : 'okc'}>
                      {f.flag ? '⚠ FLAGGED' : '✓ NORMAL'}
                    </td>
                    <td className="mut">{f.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="mut">No features could be measured from the image.</p>
          )}
        </>
      )}

      {/* Explanation / Summary */}
      <h3>Explanation</h3>
      <p style={{ lineHeight: '1.5' }}>{report.summary}</p>

      {/* Recommended Next Action */}
      <h3>Recommended Clinical Next Action</h3>
      <div
        style={{
          padding: '12px 14px',
          backgroundColor: 'var(--c10)',
          borderLeft: '4px solid var(--c1)',
          borderRadius: '4px',
          marginBottom: '16px',
        }}
      >
        <p style={{ margin: 0, fontWeight: 500, color: 'var(--fg)' }}>
          {report.nextAction || 'Continue routine monitoring and seek professional medical advice if changes occur.'}
        </p>
        <p style={{ margin: '6px 0 0 0', fontSize: '12px', color: 'var(--mut)' }}>
          Do not attempt to self-medicate or self-diagnose. Confirmation requires direct physical examination by a dermatologist and histopathological biopsy.
        </p>
      </div>

      {/* Fairness Warning */}
      <div
        style={{
          borderTop: '1px solid var(--line)',
          paddingTop: '12px',
          marginTop: '16px',
          fontSize: '12px',
          color: 'var(--mut)',
        }}
      >
        ⚠️ <b>Skin tone fairness notice:</b> {fairnessNotice}
      </div>

      {/* Non-negotiable Medical Disclaimer */}
      <div
        style={{
          marginTop: '10px',
          padding: '10px 12px',
          backgroundColor: 'var(--bg2)',
          border: '1px solid var(--line)',
          borderRadius: '6px',
          fontSize: '11px',
          color: 'var(--mut)',
        }}
      >
        <b>IMPORTANT MEDICAL DISCLAIMER:</b> This system is an experimental AI screening and monitoring prototype for research and educational purposes.
        It CANNOT diagnose skin conditions or confirm skin cancer. Always consult a qualified medical professional for any skin concerns.
      </div>
    </div>
  );
}
