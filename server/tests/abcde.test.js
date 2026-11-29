import sharp from 'sharp';
import { calculateABCDE } from '../src/services/abcde.js';

describe('ABCDE Features Module Unit Tests', () => {
  // Helper to create synthetic JPEG images
  const createCircleImage = async () => {
    // 200x200 canvas with light background (#f0d5be skin tone) and dark circular lesion (#3c2014) in center
    const svgCircle = `
      <svg width="200" height="200">
        <rect width="200" height="200" fill="#f0d5be"/>
        <circle cx="100" cy="100" r="40" fill="#3c2014"/>
      </svg>
    `;
    return sharp(Buffer.from(svgCircle)).jpeg().toBuffer();
  };

  const createIrregularImage = async () => {
    // 200x200 canvas with an asymmetric, jagged, multi-color polygon lesion
    const svgIrregular = `
      <svg width="200" height="200">
        <rect width="200" height="200" fill="#f0d5be"/>
        <polygon points="40,50 160,60 170,120 120,150 80,180 50,110 30,80" fill="#2a1005"/>
        <circle cx="130" cy="70" r="20" fill="#b91c1c"/>
        <circle cx="70" cy="140" r="15" fill="#1e3a8a"/>
      </svg>
    `;
    return sharp(Buffer.from(svgIrregular)).jpeg().toBuffer();
  };

  const createBlankImage = async () => {
    // 200x200 uniform blank canvas
    return sharp({
      create: {
        width: 200,
        height: 200,
        channels: 3,
        background: { r: 240, g: 213, b: 190 }
      }
    }).jpeg().toBuffer();
  };

  test('1. Clean circle: segments cleanly with low asymmetry and low border irregularity', async () => {
    const buf = await createCircleImage();
    const result = await calculateABCDE(buf, { diameterMm: 5, recentChange: false });

    expect(result.isQualityInconclusive).toBe(false);
    expect(result.features).toHaveLength(6);

    const asymFeature = result.features.find((f) => f.key === 'Asymmetry');
    const borderFeature = result.features.find((f) => f.key === 'Border irregularity');
    const diameterFeature = result.features.find((f) => f.key === 'Diameter');

    expect(parseFloat(asymFeature.value)).toBeLessThanOrEqual(0.25);
    expect(asymFeature.flag).toBe(false);

    expect(parseFloat(borderFeature.value)).toBeLessThanOrEqual(1.35);
    expect(borderFeature.flag).toBe(false);

    expect(diameterFeature.value).toBe('5 mm');
    expect(diameterFeature.flag).toBe(false);
  });

  test('2. Irregular shape: flags asymmetry and/or border irregularity with multiple colors', async () => {
    const buf = await createIrregularImage();
    const result = await calculateABCDE(buf, { diameterMm: 8, recentChange: true });

    expect(result.isQualityInconclusive).toBe(false);
    expect(result.features).toHaveLength(6);

    const asymFeature = result.features.find((f) => f.key === 'Asymmetry');
    const borderFeature = result.features.find((f) => f.key === 'Border irregularity');
    const colorFeature = result.features.find((f) => f.key === 'Colour variation');
    const diameterFeature = result.features.find((f) => f.key === 'Diameter');
    const evolutionFeature = result.features.find((f) => f.key === 'Evolution');

    // Diameter > 6mm and evolution = true must be flagged
    expect(diameterFeature.flag).toBe(true);
    expect(evolutionFeature.flag).toBe(true);

    // Irregular shape should produce high asymmetry or high border irregularity
    const geometricAnomalyFlagged = asymFeature.flag || borderFeature.flag;
    expect(geometricAnomalyFlagged).toBe(true);

    expect(result.flagCount).toBeGreaterThanOrEqual(2);
  });

  test('3. Blank image: returns inconclusive image quality without crashing or guessing', async () => {
    const buf = await createBlankImage();
    const result = await calculateABCDE(buf);

    expect(result.isQualityInconclusive).toBe(true);
    expect(result.features).toEqual([]);
    expect(result.flagCount).toBe(0);
    expect(result.summary).toContain('No clear lesion could be separated');
  });
});

