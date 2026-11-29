/**
 * Cancer Categories, Terminology, and Possibility Estimator for SkinGuard AI.
 * Strict ethical guidelines:
 * - Uses "pattern consistent with" or "model suggests"
 * - NEVER "you have cancer", "diagnosed", or "confirmed"
 * - Reminds that only biopsy & clinical exam can confirm diagnosis.
 */

export const CANCER_CATEGORIES = {
  mel: {
    label: 'mel',
    category: 'Melanoma pattern (malignant skin cancer type)',
    plainName: 'Melanoma',
    isMalignant: true,
    isPrecancer: false,
    tone: 'danger',
    description: 'A pattern resembling melanoma, a serious form of skin cancer that develops in melanocytes.',
  },
  bcc: {
    label: 'bcc',
    category: 'Basal cell carcinoma pattern (malignant skin cancer type)',
    plainName: 'Basal cell carcinoma',
    isMalignant: true,
    isPrecancer: false,
    tone: 'danger',
    description: 'A pattern resembling basal cell carcinoma, the most common form of skin cancer that arises in basal cells.',
  },
  akiec: {
    label: 'akiec',
    category: "Actinic keratosis / Bowen's pattern (pre-cancerous)",
    plainName: "Actinic keratosis / Bowen's disease",
    isMalignant: false,
    isPrecancer: true,
    tone: 'warning',
    description: 'A pattern resembling actinic keratosis or intraepidermal carcinoma (pre-cancerous sun-damaged lesion).',
  },
  nv: {
    label: 'nv',
    category: 'Benign-type pattern (Melanocytic nevus / mole)',
    plainName: 'Melanocytic nevus (mole)',
    isMalignant: false,
    isPrecancer: false,
    tone: 'success',
    description: 'A pattern resembling a common benign mole (melanocytic nevus).',
  },
  bkl: {
    label: 'bkl',
    category: 'Benign-type pattern (Benign keratosis)',
    plainName: 'Benign keratosis',
    isMalignant: false,
    isPrecancer: false,
    tone: 'success',
    description: 'A pattern resembling a seborrheic keratosis, solar lentigo, or lichen-planus-like keratosis.',
  },
  df: {
    label: 'df',
    category: 'Benign-type pattern (Dermatofibroma)',
    plainName: 'Dermatofibroma',
    isMalignant: false,
    isPrecancer: false,
    tone: 'success',
    description: 'A pattern resembling a dermatofibroma, a harmless firm nodule in the dermis.',
  },
  vasc: {
    label: 'vasc',
    category: 'Benign-type pattern (Vascular lesion)',
    plainName: 'Vascular lesion',
    isMalignant: false,
    isPrecancer: false,
    tone: 'success',
    description: 'A pattern resembling an angioma, cherry angioma, or vascular malformation.',
  },
  healthy: {
    label: 'healthy',
    category: 'No lesion detected / healthy-looking skin',
    plainName: 'Healthy skin',
    isMalignant: false,
    isPrecancer: false,
    tone: 'neutral',
    description: 'No focal skin lesion detected. Surface is consistent with healthy, unlesioned skin.',
  },
  inconclusive: {
    label: 'inconclusive',
    category: 'Inconclusive pattern',
    plainName: 'Inconclusive pattern',
    isMalignant: false,
    isPrecancer: false,
    tone: 'warning',
    description: 'Model predictions could not decisively match any known diagnostic class.',
  },
};

/**
 * Returns the cancer category descriptor for a given label.
 */
export function getCancerCategory(label) {
  if (!label) return CANCER_CATEGORIES.inconclusive;
  const key = String(label).toLowerCase().trim();
  return CANCER_CATEGORIES[key] || CANCER_CATEGORIES.inconclusive;
}

/**
 * Computes cancer possibility indicators for a lesion analysis.
 * Step 11B:
 * - Only compute and show when a lesion is present and model is not "healthy".
 * - malignantPossibility = prob(mel) + prob(bcc)
 * - precancerPossibility = prob(akiec)
 * - Band labels: <20% Low, 20-50% Moderate, >50% High
 */
export function computeCancerPossibility({ modelResult = {}, isLesionPresent = true }) {
  if (!isLesionPresent || modelResult.label === 'healthy') {
    return null;
  }

  const probs = modelResult.probabilities || {};
  const pMel = Number(probs.mel || 0);
  const pBcc = Number(probs.bcc || 0);
  const pAkiec = Number(probs.akiec || 0);

  const malignantSum = pMel + pBcc;
  const rawMalignantPossibility = Math.round(malignantSum * 1000) / 10; // e.g. 24.5%
  const rawPrecancerPossibility = Math.round(pAkiec * 1000) / 10;

  const conf = Number(modelResult.confidence ?? 0);
  const isInconclusive = !modelResult.label || modelResult.label === 'inconclusive' || modelResult.label === 'Not classified' || conf < 0.60;
  const isReliable = !isInconclusive;

  let band = null;
  let malignantPossibility = null;
  let precancerPossibility = null;
  let unreliableMessage = null;

  if (isReliable) {
    malignantPossibility = rawMalignantPossibility;
    precancerPossibility = rawPrecancerPossibility;
    if (malignantPossibility > 50) {
      band = 'High possibility – see a dermatologist soon';
    } else if (malignantPossibility >= 20) {
      band = 'Moderate possibility';
    } else {
      band = 'Low possibility';
    }
  } else {
    unreliableMessage =
      'Model could not reliably estimate – not enough confidence. Use the ABCDE findings and see a dermatologist if concerned.';
  }

  const mostLikelyType = pMel >= pBcc ? 'Melanoma pattern' : 'Basal cell carcinoma pattern';

  // Compute top 3 classes sorted by probability
  const sortedClasses = Object.entries(probs)
    .sort((a, b) => Number(b[1]) - Number(a[1]))
    .slice(0, 3)
    .map(([clsKey, prob]) => {
      const cat = getCancerCategory(clsKey);
      return {
        label: clsKey,
        plainName: cat.plainName,
        category: cat.category,
        tone: cat.tone,
        percentage: Math.round(Number(prob) * 1000) / 10,
      };
    });

  return {
    isReliable,
    unreliableMessage,
    malignantPossibility,
    precancerPossibility,
    rawMalignantPossibility,
    rawPrecancerPossibility,
    band,
    mostLikelyType,
    isLowConfidence: !isReliable,
    topClasses: sortedClasses,
    disclaimer:
      'This percentage is a mathematical model estimate based on image features, not a clinical probability that the individual has cancer. Only a dermatologist examination and biopsy can confirm or rule out skin cancer.',
  };
}

