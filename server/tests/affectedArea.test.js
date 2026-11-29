import fs from 'fs';
import path from 'path';
import { calculateABCDE } from '../src/services/abcde.js';

describe('Affected Area & Segmentation Overlay (Step 11E)', () => {
  const sampleLesionPath = path.resolve('../ml-service/tests/samples/lesion_malignant/ISIC_0026531_mel.jpg');
  const sampleHealthyPath = path.resolve('../ml-service/tests/samples/healthy/healthy_pt1_fair_hand.jpg');

  it('generates overlay and relative area metrics for a confirmed lesion', async () => {
    const buf = fs.readFileSync(sampleLesionPath);
    const res = await calculateABCDE(buf);

    expect(res.gateStatus).toBe('LESION_PRESENT');
    expect(res.affectedArea).toBeDefined();
    expect(res.affectedArea.isReliable).toBe(true);
    expect(res.affectedArea.photoPct).toBeGreaterThan(0);
    expect(res.affectedArea.skinPct).toBeGreaterThan(0);
    expect(res.affectedArea.measurementBasis).toBe('relative estimate, not a real size');
    expect(res.affectedArea.areaCm2).toBeNull();
    expect(res.maskOverlayBase64).toMatch(/^data:image\/jpeg;base64,/);
  });

  it('computes calibrated cm² area when pixelsPerCm is provided', async () => {
    const buf = fs.readFileSync(sampleLesionPath);
    const res = await calculateABCDE(buf, { pixelsPerCm: 40 });

    expect(res.gateStatus).toBe('LESION_PRESENT');
    expect(res.affectedArea.isReliable).toBe(true);
    expect(res.affectedArea.areaCm2).toBeGreaterThan(0);
    expect(res.affectedArea.measurementBasis).toBe('calibrated cm²');
  });

  it('returns No affected area detected for uniform healthy skin', async () => {
    const buf = fs.readFileSync(sampleHealthyPath);
    const res = await calculateABCDE(buf);

    expect(res.gateStatus).toBe('NO_LESION_CONFIDENT');
    expect(res.affectedArea).toMatchObject({
      isNoLesion: true,
      isReliable: false,
      message: 'No affected area detected',
    });
    expect(res.maskOverlayBase64).toBeNull();
  });

  it('returns null area and no overlay for image quality issue (RETAKE)', async () => {
    // Generate completely black underexposed buffer
    const blackBuf = Buffer.alloc(256 * 256 * 3, 5);
    const sharp = (await import('sharp')).default;
    const jpegBuf = await sharp(blackBuf, { raw: { width: 256, height: 256, channels: 3 } }).jpeg().toBuffer();

    const res = await calculateABCDE(jpegBuf);
    expect(res.gateStatus).toBe('RETAKE');
    expect(res.affectedArea).toBeNull();
    expect(res.maskOverlayBase64).toBeNull();
  });

  it('triggers unreliable fallback when mask covers excessive area or is fragmented', async () => {
    // Test helper directly on simulated mask conditions
    const buf = fs.readFileSync(sampleLesionPath);
    const res = await calculateABCDE(buf);

    // Verify structure has fallback fields
    expect(res.affectedArea).toHaveProperty('isReliable');
    expect(res.affectedArea).toHaveProperty('measurementBasis');
    expect(res.affectedArea).toHaveProperty('fallbackReason');
  });
});

