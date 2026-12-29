import { DEMO_WARNING } from './constants';

/**
 * Converts an image URL (or base64 string) to an HTMLImageElement or data URL.
 */
async function getBase64ImageFromUrl(url) {
  if (!url) return null;
  if (url.startsWith('data:image')) return url;

  try {
    const cleanUrl = url.replace(/^http:\/\/(localhost|127\.0\.0\.1):5050/, '');
    const res = await fetch(cleanUrl, { credentials: 'include' });
    if (!res.ok) return null;
    const blob = await res.blob();
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/**
 * Generates and triggers download of a demo output PDF.
 */
export async function downloadAnalysisPdf(analysis) {
  if (!analysis) return;

  const { jsPDF } = await import('jspdf');

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  const contentWidth = pageWidth - margin * 2;
  let y = 16;

  // Header Bar (Teal brand)
  doc.setFillColor(13, 148, 136); // #0d9488
  doc.rect(margin, y, contentWidth, 14, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(255, 255, 255);
  doc.text('SkinGuard AI: Demo Output (not a medical report)', margin + 4, y + 9);

  y += 18;

  doc.setFontSize(8.5);
  doc.setTextColor(185, 28, 28);
  doc.text(doc.splitTextToSize(DEMO_WARNING, contentWidth), margin, y);

  y += 13;

  // Metadata row
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  const reportDate = analysis.createdAt ? new Date(analysis.createdAt).toLocaleString() : new Date().toLocaleString();
  doc.text(`Report Date: ${reportDate}`, margin, y);
  doc.text(`Record ID: ${analysis._id || 'N/A'}`, pageWidth - margin, y, { align: 'right' });

  y += 6;

  // Risk Banner
  const risk = analysis.risk || 'MODERATE';
  const riskColors = {
    NONE: [16, 185, 129], // green
    RETAKE: [245, 158, 11], // amber
    'NOT ASSESSED': [100, 116, 139], // slate gray
    LOW: [16, 185, 129], // green
    MODERATE: [245, 158, 11], // amber
    HIGH: [239, 68, 68], // red
  };
  const [r, g, b] = riskColors[risk] || [245, 158, 11];

  doc.setFillColor(r, g, b);
  doc.roundedRect(margin, y, contentWidth, 12, 2, 2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(255, 255, 255);
  const riskTitle = risk === 'NONE'
    ? 'DEMO ONLY: NO LESION FOUND'
    : risk === 'RETAKE'
    ? 'Screening Assessment: IMAGE QUALITY RETAKE (NO RISK ASSIGNED)'
    : risk === 'NOT ASSESSED'
    ? 'Screening Assessment: UNABLE TO ASSESS (NOT ASSESSED)'
    : `DEMO ONLY: ${risk} RISK SCORE`;
  doc.text(riskTitle, margin + 4, y + 8);

  y += 18;

  // Model & Classification Section
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(30, 41, 59);
  doc.text('Barely Trained Demo Model Output', margin, y);

  y += 6;

  const modelRes = analysis.modelResult || {};
  const labelText = modelRes.display_name || modelRes.label || (risk === 'NONE' ? 'No lesion detected / healthy skin' : 'Inconclusive – see a dermatologist');
  const categoryText = analysis.category || (risk === 'NONE' ? 'No lesion detected / healthy-looking skin' : 'Screening pattern');
  const confText = modelRes.confidence !== null && modelRes.confidence !== undefined
    ? `${(modelRes.confidence * 100).toFixed(1)}%`
    : 'N/A';
  const uncertText = modelRes.uncertainty !== null && modelRes.uncertainty !== undefined
    ? `${(modelRes.uncertainty * 100).toFixed(1)}%`
    : 'N/A';

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);

  doc.text(`Primary Pattern: ${labelText}`, margin, y);
  y += 5;
  doc.text(`Category: ${categoryText}`, margin, y);
  y += 5;
  doc.text(`Model Confidence: ${confText}    |    Uncertainty Score (Entropy): ${uncertText}`, margin, y);
  y += 5;
  doc.text(`Model Version: ${modelRes.model_version || 'v1.0.0-mobilenetv2'} (MobileNetV2 transfer learning)`, margin, y);

  y += 7;

  // Step 11B/11C: Possibility of Skin Cancer in PDF
  if (analysis.cancerPossibility && risk !== 'NONE' && risk !== 'RETAKE' && risk !== 'NOT ASSESSED') {
    const cp = analysis.cancerPossibility;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(margin, y, contentWidth, 16, 1, 1, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);

    if (cp.isReliable === false) {
      doc.text('Possibility of skin cancer (model estimate): Not available', margin + 3, y + 5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(cp.unreliableMessage || 'Model could not reliably estimate – not enough confidence. Use the ABCDE findings and see a dermatologist if concerned.', margin + 3, y + 10);
    } else {
      doc.text(`Possibility of skin cancer (model estimate): ${cp.malignantPossibility}% — ${cp.band}`, margin + 3, y + 5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      let note = `Most likely cancer type: ${cp.mostLikelyType}`;
      if (cp.isLowConfidence) {
        note += '  [Low-confidence estimate]';
      }
      doc.text(note, margin + 3, y + 10);
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text('* Mathematical model estimate based on image features; only biopsy and clinical exam confirm skin cancer.', margin + 3, y + 14);
    }

    y += 20;
  }

  // Top Probabilities if present
  if (modelRes.probabilities && Object.keys(modelRes.probabilities).length > 0) {
    const sortedProbs = Object.entries(modelRes.probabilities)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);
    const probStr = sortedProbs.map(([k, v]) => `${k.toUpperCase()}: ${(v * 100).toFixed(1)}%`).join('   ');
    doc.text(`Differential Distribution (Top 3): ${probStr}`, margin, y);
    y += 6;
  }

  // Step 11E & 11F: Affected Area in PDF
  if (analysis.affectedArea && risk !== 'RETAKE' && risk !== 'NOT ASSESSED') {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    if (analysis.affectedArea.isNoLesion) {
      doc.text('Affected Area: No affected area detected', margin, y);
      y += 6;
    } else if (analysis.affectedArea.isReliable === false || analysis.affectedArea.reliabilityScore === 'LOW') {
      doc.text('Affected Area: Outline may be inaccurate – check it yourself, or enter the size manually.', margin, y);
      y += 6;
    } else {
      let areaText = `Affected Area: Approx. ${analysis.affectedArea.photoPct}% of photo, ~${analysis.affectedArea.skinPct}% of visible skin`;
      if (analysis.affectedArea.areaCm2) {
        areaText += ` (Approx. ${analysis.affectedArea.areaCm2} cm²)`;
      } else {
        areaText += ' (approximate relative estimate, not a real size)';
      }
      doc.text(areaText, margin, y);
      y += 6;
    }
  }

  // Images: Original, Grad-CAM Heatmap, and Segmentation Mask
  const hasMask = Boolean(analysis.maskOverlayUrl);
  const imgY = y;
  const imgSize = hasMask ? 52 : 46;
  const colGap = hasMask ? 10 : 12;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Original Photo', margin, imgY);
  doc.text('Grad-CAM Attention', margin + imgSize + colGap, imgY);
  if (hasMask) {
    doc.text('Segmentation Mask', margin + (imgSize + colGap) * 2, imgY);
  }

  y += 4;

  const origBase64 = await getBase64ImageFromUrl(analysis.imageUrl);
  const gradcamBase64 = await getBase64ImageFromUrl(analysis.gradcamUrl || modelRes.gradcamUrl);
  const maskBase64 = hasMask ? await getBase64ImageFromUrl(analysis.maskOverlayUrl) : null;

  if (origBase64) {
    try {
      doc.addImage(origBase64, 'JPEG', margin, y, imgSize, imgSize);
    } catch {}
  } else {
    doc.rect(margin, y, imgSize, imgSize);
    doc.text('Image unavailable', margin + 8, y + 23);
  }

  if (gradcamBase64) {
    try {
      doc.addImage(gradcamBase64, 'JPEG', margin + imgSize + colGap, y, imgSize, imgSize);
    } catch {}
  } else {
    doc.rect(margin + imgSize + colGap, y, imgSize, imgSize);
    doc.text('No Grad-CAM available', margin + imgSize + colGap + 6, y + 23);
  }

  if (hasMask) {
    const maskX = margin + (imgSize + colGap) * 2;
    if (maskBase64) {
      try {
        doc.addImage(maskBase64, 'JPEG', maskX, y, imgSize, imgSize);
      } catch {}
    } else {
      doc.rect(maskX, y, imgSize, imgSize);
      doc.text('Mask unavailable', maskX + 6, y + 23);
    }
  }

  y += imgSize + 8;

  // ABCDE Feature Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(30, 41, 59);
  doc.text('ABCDE Clinical Feature Checklist', margin, y);

  y += 6;

  // Table header
  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y, contentWidth, 6, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('Feature', margin + 2, y + 4.5);
  doc.text('Measured Value', margin + 45, y + 4.5);
  doc.text('Status', margin + 85, y + 4.5);
  doc.text('Clinical Note', margin + 115, y + 4.5);

  y += 6;

  const features = analysis.abcdeFeatures || [];
  features.forEach((feat) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);

    doc.text(String(feat.key || ''), margin + 2, y + 4);
    doc.text(String(feat.value || ''), margin + 45, y + 4);

    if (feat.flag) {
      doc.setTextColor(220, 38, 38);
      doc.text('FLAGGED', margin + 85, y + 4);
    } else {
      doc.setTextColor(16, 185, 129);
      doc.text('NORMAL', margin + 85, y + 4);
    }

    doc.setTextColor(100, 116, 139);
    const splitNote = doc.splitTextToSize(String(feat.note || ''), 65);
    doc.text(splitNote[0] || '', margin + 115, y + 4);

    y += 5.5;
  });

  y += 4;

  // Recommended Next Action Box
  doc.setFillColor(240, 253, 250); // teal-50
  doc.setDrawColor(20, 184, 166);
  doc.roundedRect(margin, y, contentWidth, 14, 1, 1, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 118, 110);
  doc.text('What to do next:', margin + 3, y + 5);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(51, 65, 85);
  const actionText = analysis.nextAction || 'See a doctor about any spot that worries you.';
  const splitAction = doc.splitTextToSize(actionText, contentWidth - 6);
  doc.text(splitAction, margin + 3, y + 10);

  y += 18;

  // Fairness Notice
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  const fairness = analysis.fairness_notice ||
    'Fairness Notice: Accuracy may vary across diverse skin tones and Fitzpatrick phototypes (I-VI). Benchmark dermatology datasets predominantly feature fair skin.';
  const splitFairness = doc.splitTextToSize(fairness, contentWidth);
  doc.text(splitFairness, margin, y);

  // Medical Disclaimer in Footer (Always at bottom)
  const footerY = pageHeight - 16;
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, footerY - 2, pageWidth - margin, footerY - 2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(185, 28, 28);
  doc.text('IMPORTANT MEDICAL DISCLAIMER:', margin, footerY + 2);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  const disclaimerText =
    'SkinGuard AI is an academic screening prototype designed for research and educational purposes. It CANNOT diagnose skin conditions or confirm skin cancer. Definitive diagnosis requires direct physical examination, dermoscopy, and histopathological biopsy by a qualified physician or dermatologist.';
  const splitDisclaimer = doc.splitTextToSize(disclaimerText, contentWidth);
  doc.text(splitDisclaimer, margin, footerY + 6);

  // Save PDF
  doc.save(`SkinGuard_Report_${analysis._id ? analysis._id.slice(-6) : Date.now()}.pdf`);
}

