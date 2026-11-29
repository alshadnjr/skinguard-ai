import { evaluateRisk, NEXT } from '../src/routes/analysisRoutes.js';
import { computeCancerPossibility, getCancerCategory } from '../src/utils/cancerTypes.js';

describe('Step 11C & 11D: Risk Logic, 3-State Gate, and Cancer Possibility Tests', () => {
  describe('evaluateRisk() Precedence & Branch Coverage', () => {
    test('1. Gate status NO_LESION_CONFIDENT produces NONE risk when model is inconclusive or agrees', () => {
      const result = evaluateRisk({
        modelResult: { label: 'inconclusive', confidence: 0.16 },
        abcdeResult: { gateStatus: 'NO_LESION_CONFIDENT', isLesionPresent: false, flagCount: 0 },
      });
      expect(result.risk).toBe('NONE');
      expect(result.nextAction).toBe(NEXT.NONE);
    });

    test('2. Disagreement between gate NO_LESION_CONFIDENT and strong malignant prediction produces NOT ASSESSED', () => {
      const result = evaluateRisk({
        modelResult: { label: 'mel', confidence: 0.85 },
        abcdeResult: { gateStatus: 'NO_LESION_CONFIDENT', isLesionPresent: false, flagCount: 0 },
      });
      expect(result.risk).toBe('NOT ASSESSED');
      expect(result.nextAction).toBe(NEXT['NOT ASSESSED']);
    });

    test('3. Disagreement between gate LESION_PRESENT and strong healthy model prediction produces NOT ASSESSED', () => {
      const result = evaluateRisk({
        modelResult: { label: 'healthy', confidence: 0.85 },
        abcdeResult: { gateStatus: 'LESION_PRESENT', isLesionPresent: true, flagCount: 1 },
      });
      expect(result.risk).toBe('NOT ASSESSED');
      expect(result.nextAction).toBe(NEXT['NOT ASSESSED']);
    });

    test('4. Ambiguous gate status CANNOT_ASSESS produces NOT ASSESSED risk (never NONE or LOW)', () => {
      const result = evaluateRisk({
        modelResult: { label: 'nv', confidence: 0.45 },
        abcdeResult: { gateStatus: 'CANNOT_ASSESS', isLesionPresent: false, flagCount: 0 },
      });
      expect(result.risk).toBe('NOT ASSESSED');
      expect(result.nextAction).toBe(NEXT['NOT ASSESSED']);
    });

    test('5. Image quality issue (RETAKE) produces RETAKE state with NO clinical risk score', () => {
      const result = evaluateRisk({
        modelResult: { label: 'mel', confidence: 0.9 },
        abcdeResult: { gateStatus: 'RETAKE', isQualityIssue: true, flagCount: 0 },
      });
      expect(result.risk).toBe('RETAKE');
      expect(result.nextAction).toBe(NEXT.RETAKE);
    });

    test('6. Malignant suspect (mel/bcc/akiec) with conf >= 0.5:', () => {
      // 6a. 0-1 ABCDE flags and conf 0.6 -> MODERATE
      const modRes = evaluateRisk({
        modelResult: { label: 'mel', confidence: 0.6 },
        abcdeResult: { gateStatus: 'LESION_PRESENT', isLesionPresent: true, flagCount: 1 },
      });
      expect(modRes.risk).toBe('MODERATE');

      // 6b. >= 2 ABCDE flags -> HIGH
      const highResFlags = evaluateRisk({
        modelResult: { label: 'mel', confidence: 0.6 },
        abcdeResult: { gateStatus: 'LESION_PRESENT', isLesionPresent: true, flagCount: 2 },
      });
      expect(highResFlags.risk).toBe('HIGH');

      // 6c. Very high confidence (>= 0.80) even with 0 flags -> HIGH
      const highResConf = evaluateRisk({
        modelResult: { label: 'bcc', confidence: 0.85 },
        abcdeResult: { gateStatus: 'LESION_PRESENT', isLesionPresent: true, flagCount: 0 },
      });
      expect(highResConf.risk).toBe('HIGH');
    });

    test('7. Benign confident class (nv/bkl/df/vasc) with conf >= 0.6:', () => {
      // 7a. 0-2 flags -> LOW
      const lowRes = evaluateRisk({
        modelResult: { label: 'nv', confidence: 0.75 },
        abcdeResult: { gateStatus: 'LESION_PRESENT', isLesionPresent: true, flagCount: 2 },
      });
      expect(lowRes.risk).toBe('LOW');

      // 7b. >= 3 flags -> escalates to MODERATE
      const modRes = evaluateRisk({
        modelResult: { label: 'nv', confidence: 0.75 },
        abcdeResult: { gateStatus: 'LESION_PRESENT', isLesionPresent: true, flagCount: 3 },
      });
      expect(modRes.risk).toBe('MODERATE');
    });

    test('8. Model inconclusive with lesion present:', () => {
      // 8a. 0-1 flags -> LOW
      const lowRes = evaluateRisk({
        modelResult: { label: 'inconclusive', confidence: 0.35 },
        abcdeResult: { gateStatus: 'LESION_PRESENT', isLesionPresent: true, flagCount: 1 },
      });
      expect(lowRes.risk).toBe('LOW');

      // 8b. 2-3 flags -> MODERATE
      const modRes2 = evaluateRisk({
        modelResult: { label: 'inconclusive', confidence: 0.35 },
        abcdeResult: { gateStatus: 'LESION_PRESENT', isLesionPresent: true, flagCount: 2 },
      });
      expect(modRes2.risk).toBe('MODERATE');

      // 8c. >= 4 flags -> HIGH
      const highRes4 = evaluateRisk({
        modelResult: { label: 'inconclusive', confidence: 0.35 },
        abcdeResult: { gateStatus: 'LESION_PRESENT', isLesionPresent: true, flagCount: 4 },
      });
      expect(highRes4.risk).toBe('HIGH');
    });
  });

  describe('Step 11C.1: computeCancerPossibility() Confidence Rules', () => {
    test('1. Returns null for no lesion or healthy model result', () => {
      const resGate = computeCancerPossibility({
        modelResult: { label: 'inconclusive', probabilities: { mel: 0.1 } },
        isLesionPresent: false,
      });
      expect(resGate).toBeNull();

      const resHealthy = computeCancerPossibility({
        modelResult: { label: 'healthy', probabilities: { healthy: 0.9, mel: 0.05 } },
        isLesionPresent: true,
      });
      expect(resHealthy).toBeNull();
    });

    test('2. Confident result (>= 0.60) returns numeric malignantPossibility and active band', () => {
      const res = computeCancerPossibility({
        modelResult: {
          label: 'nv',
          confidence: 0.70,
          probabilities: {
            mel: 0.08,
            bcc: 0.04,
            akiec: 0.03,
            nv: 0.70,
            bkl: 0.15,
          },
        },
        isLesionPresent: true,
      });

      expect(res).not.toBeNull();
      expect(res.isReliable).toBe(true);
      expect(res.malignantPossibility).toBe(12.0); // 8% + 4% = 12%
      expect(res.precancerPossibility).toBe(3.0);
      expect(res.band).toBe('Low possibility');
      expect(res.mostLikelyType).toBe('Melanoma pattern');
      expect(res.unreliableMessage).toBeNull();
    });

    test('3. Inconclusive result (< 0.60) suppresses numeric possibility and band, showing explanation message', () => {
      const res = computeCancerPossibility({
        modelResult: {
          label: 'inconclusive',
          confidence: 0.38,
          probabilities: {
            bcc: 0.38,
            mel: 0.22,
            nv: 0.20,
            akiec: 0.10,
          },
        },
        isLesionPresent: true,
      });

      expect(res).not.toBeNull();
      expect(res.isReliable).toBe(false);
      // Suppresses public numeric possibility and band
      expect(res.malignantPossibility).toBeNull();
      expect(res.band).toBeNull();
      // Retains raw for debugging
      expect(res.rawMalignantPossibility).toBe(60.0);
      expect(res.unreliableMessage).toContain('Model could not reliably estimate – not enough confidence');
    });
  });

  describe('Step 11E: getCancerCategory() Mapping', () => {
    test('Correctly maps categories for all diagnostic classes', () => {
      expect(getCancerCategory('mel').category).toBe('Melanoma pattern (malignant skin cancer type)');
      expect(getCancerCategory('bcc').category).toBe('Basal cell carcinoma pattern (malignant skin cancer type)');
      expect(getCancerCategory('akiec').category).toBe("Actinic keratosis / Bowen's pattern (pre-cancerous)");
      expect(getCancerCategory('nv').category).toContain('Benign-type pattern');
      expect(getCancerCategory('healthy').category).toBe('No lesion detected / healthy-looking skin');
      expect(getCancerCategory('inconclusive').category).toBe('Inconclusive pattern');
    });
  });
});
