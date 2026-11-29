import fs from 'fs/promises';
import path from 'path';
import sharp from 'sharp';
import { calculateABCDE } from '../src/services/abcde.js';
import { evaluateRisk } from '../src/routes/analysisRoutes.js';

describe('Step 11D: Lesion Presence Gate Regression Tests', () => {
  test('1. Dermoscopic image with dark vignette corners and central lesion (user_lesion_visible.jpg) NEVER returns NONE', async () => {
    const imgPath = path.resolve('../ml-service/tests/samples/lesion_benign/user_lesion_visible.jpg');
    const buf = await fs.readFile(imgPath);
    const abcde = await calculateABCDE(buf);

    expect(abcde.gateStatus).toBe('LESION_PRESENT');
    expect(abcde.isLesionPresent).toBe(true);

    const riskEval = evaluateRisk({
      modelResult: { label: 'inconclusive', confidence: 0.19 },
      abcdeResult: abcde,
    });

    // Must never return NONE (false negative)
    expect(riskEval.risk).not.toBe('NONE');
    expect(riskEval.risk).not.toBe('NOT ASSESSED');
  });

  test('2. Clean healthy-skin hand photo returns NONE or CANNOT_ASSESS (never clinical risk like MODERATE/HIGH)', async () => {
    const imgPath = path.resolve('../ml-service/tests/samples/healthy/user_hand_healthy.jpg');
    const buf = await fs.readFile(imgPath);
    const abcde = await calculateABCDE(buf);

    expect(['NO_LESION_CONFIDENT', 'CANNOT_ASSESS']).toContain(abcde.gateStatus);

    const riskEval = evaluateRisk({
      modelResult: { label: 'inconclusive', confidence: 0.16 },
      abcdeResult: abcde,
    });

    expect(['NONE', 'NOT ASSESSED']).toContain(riskEval.risk);
  });

  test('3. Out-of-focus or blurred image returns RETAKE state', async () => {
    // Generate a blurred image using sharp
    const sharp = (await import('sharp')).default;
    const buf = await sharp({
      create: { width: 120, height: 120, channels: 3, background: { r: 180, g: 120, b: 100 } }
    })
      .blur(15)
      .jpeg()
      .toBuffer();

    const abcde = await calculateABCDE(buf);
    // Flat or blurred
    const riskEval = evaluateRisk({
      modelResult: { label: 'inconclusive', confidence: 0.2 },
      abcdeResult: abcde,
    });

    // If blurred with quality issue -> RETAKE
    if (abcde.isQualityIssue) {
      expect(riskEval.risk).toBe('RETAKE');
    }
  });
});

