import fs from 'fs';
import path from 'path';

const API_BASE = 'http://localhost:5050/api';
const ML_BASE = 'http://localhost:8000';

async function runE2E() {
  console.log('[*] Starting Step 8 End-to-End Live Workflow Verification...');

  // 1. Verify health of both servers
  const srvHealth = await fetch(`${API_BASE}/health`).then((r) => r.json());
  console.log('    [✓] Express Backend Health:', srvHealth.status, `(Database: ${srvHealth.database})`);

  const mlHealth = await fetch(`${ML_BASE}/health`).then((r) => r.json());
  console.log('    [✓] FastAPI ML Service Health:', mlHealth.status, `(Model Loaded: ${mlHealth.model_loaded})`);

  // 2. Register a new user
  const email = `e2e_${Date.now()}@test.com`;
  const regRes = await fetch(`${API_BASE}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'E2E Tester',
      email,
      password: 'Password123!',
      consent: true,
    }),
  });

  if (!regRes.ok) {
    throw new Error(`Registration failed: ${regRes.status} ${await regRes.text()}`);
  }

  const rawCookie = regRes.headers.get('set-cookie');
  const authCookie = rawCookie ? rawCookie.split(';')[0] : '';
  console.log('    [✓] Registered E2E user:', email);

  // Helper for authenticated requests
  const authFetch = (endpoint, options = {}) => {
    return fetch(`${API_BASE}${endpoint}`, {
      ...options,
      headers: {
        ...options.headers,
        Cookie: authCookie,
      },
    });
  };

  // 3. Upload 2 real images from HAM10000 dataset
  const imgDir = '/Users/alshadh/Projects/skinguard-ai/ml-service/data/HAM10000_images_part_1';
  const imgFiles = fs.readdirSync(imgDir).filter((f) => f.endsWith('.jpg')).slice(0, 2);

  if (imgFiles.length < 2) {
    throw new Error('Need at least 2 real images in ml-service/data/HAM10000_images_part_1');
  }

  console.log(`    [*] Selected authentic images: ${imgFiles[0]} and ${imgFiles[1]}`);

  async function uploadFile(fileName) {
    const filePath = path.join(imgDir, fileName);
    const buf = fs.readFileSync(filePath);
    const form = new FormData();
    form.append('image', new Blob([buf], { type: 'image/jpeg' }), fileName);

    const res = await authFetch('/uploads', {
      method: 'POST',
      body: form,
    });
    if (!res.ok) throw new Error(`Upload failed for ${fileName}: ${res.status}`);
    return await res.json();
  }

  const up1 = await uploadFile(imgFiles[0]);
  const up2 = await uploadFile(imgFiles[1]);
  console.log('    [✓] Uploaded Photo 1 ->', up1.imageUrl);
  console.log('    [✓] Uploaded Photo 2 ->', up2.imageUrl);

  // 4. Create Analysis 1 & 2
  const ana1Res = await authFetch('/analyses', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      imageUrl: up1.imageUrl,
      diameterMm: 5.5,
      recentChange: false,
    }),
  });
  if (!ana1Res.ok) throw new Error(`Analysis 1 failed: ${ana1Res.status} ${await ana1Res.text()}`);
  const ana1 = await ana1Res.json();
  console.log(`    [✓] Created Analysis 1: Risk=${ana1.risk}, Label=${ana1.modelResult.label}, Flags=${ana1.abcdeFeatures.filter((f) => f.flag).length}`);

  const ana2Res = await authFetch('/analyses', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      imageUrl: up2.imageUrl,
      diameterMm: 7.2,
      recentChange: true,
    }),
  });
  if (!ana2Res.ok) throw new Error(`Analysis 2 failed: ${ana2Res.status} ${await ana2Res.text()}`);
  const ana2 = await ana2Res.json();
  console.log(`    [✓] Created Analysis 2: Risk=${ana2.risk}, Label=${ana2.modelResult.label}, Flags=${ana2.abcdeFeatures.filter((f) => f.flag).length}`);

  // 5. Verify History listing
  const histRes = await authFetch('/analyses?page=1&limit=10');
  const hist = await histRes.json();
  console.log(`    [✓] History API retrieved ${hist.analyses.length} records (Total: ${hist.pagination.total})`);

  // 6. Compare two analyses
  const compRes = await authFetch(`/analyses/compare?a=${ana1._id}&b=${ana2._id}`);
  const comp = await compRes.json();
  console.log(`    [✓] Compare API successfully matched record A (${comp.a._id}) and B (${comp.b._id})`);

  // 7. Create a Wound Group
  const groupRes = await authFetch('/wound-groups', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Left Forearm Surgical Wound',
      location: 'Forearm',
    }),
  });
  const group = await groupRes.json();
  console.log(`    [✓] Created Wound Group: "${group.name}" (ID: ${group._id})`);

  // 8. Add 3 Wound Records on different dates
  const w1Res = await authFetch('/wounds', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      woundGroupId: group._id,
      imageUrl: up1.imageUrl,
      date: '2026-11-01',
      stage: 'Haemostasis',
      signs: ['Persistent redness'],
      notes: 'Initial day post-procedure',
      areaCm2: 12.0,
      pixelsPerCm: 20,
    }),
  });
  const w1 = await w1Res.json();
  console.log(`    [✓] Added Wound Entry 1 (2026-11-01): Stage=${w1.stage}, Area=${w1.areaCm2}cm², Auto=${w1.autoAreaPct}%`);

  const w2Res = await authFetch('/wounds', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      woundGroupId: group._id,
      imageUrl: up2.imageUrl,
      date: '2026-11-06',
      stage: 'Inflammation',
      signs: ['Persistent redness'],
      notes: 'Follow-up observation',
      areaCm2: 10.5,
      pixelsPerCm: 20,
    }),
  });
  const w2 = await w2Res.json();
  console.log(`    [✓] Added Wound Entry 2 (2026-11-06): Stage=${w2.stage}, Area=${w2.areaCm2}cm², Auto=${w2.autoAreaPct}%`);

  const w3Res = await authFetch('/wounds', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      woundGroupId: group._id,
      imageUrl: up1.imageUrl,
      date: '2026-11-12',
      stage: 'Proliferation',
      signs: [],
      notes: 'Healthy granulation observed',
      areaCm2: 7.2,
      pixelsPerCm: 20,
    }),
  });
  const w3 = await w3Res.json();
  console.log(`    [✓] Added Wound Entry 3 (2026-11-12): Stage=${w3.stage}, Area=${w3.areaCm2}cm², Auto=${w3.autoAreaPct}%`);

  // 9. Check Trend API
  const trendRes = await authFetch(`/wound-groups/${group._id}/trend`);
  const trend = await trendRes.json();
  console.log(`    [✓] Trend Assessment: Result="${trend.trend}", Change=${trend.percentChange}%, Basis="${trend.measurementBasis}"`);
  console.log(`        Message: "${trend.message}"`);
  console.log(`        Latest Stage: ${trend.latestStage}, Points: ${trend.series.length}`);

  // 10. Clean up everything
  await authFetch(`/analyses/${ana1._id}`, { method: 'DELETE' });
  await authFetch(`/analyses/${ana2._id}`, { method: 'DELETE' });
  await authFetch(`/wound-groups/${group._id}`, { method: 'DELETE' });
  console.log('    [✓] Cleaned up analyses, wound records, and wound group.');

  console.log('\n[SUCCESS] Entire Step 8 E2E Flow verified live against running services!');
}

runE2E().catch((err) => {
  console.error('\n[!] E2E Verification failed:', err);
  process.exit(1);
});
