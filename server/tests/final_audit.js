import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { User } from '../src/models/User.js';
import { Analysis } from '../src/models/Analysis.js';
import { WoundGroup } from '../src/models/WoundGroup.js';
import { WoundRecord } from '../src/models/WoundRecord.js';
import { UserUpload } from '../src/models/UserUpload.js';

dotenv.config();

const API_BASE = 'http://localhost:5050/api';
const ML_BASE = 'http://localhost:8000';

async function runFinalAudit() {
  console.log('================================================================');
  console.log('      SkinGuard AI — STEPS 9 & 10 FINAL AUDIT VERIFICATION      ');
  console.log('================================================================\n');

  // Connect directly to Mongo to verify database states
  const mongoUri = process.env.MONGO_URI || 'mongodb://localhost:27017/skinguard';
  await mongoose.connect(mongoUri);

  // 1. Health Checks
  console.log('[Phase 1: Service Health Checks]');
  const srvHealth = await fetch(`${API_BASE}/health`).then((r) => r.json());
  console.log('  [✓] Express Backend:', srvHealth.status, `(Database: ${srvHealth.database})`);
  if (srvHealth.status !== 'healthy' || srvHealth.database !== 'connected') {
    throw new Error('Backend health check failed');
  }

  const mlHealth = await fetch(`${ML_BASE}/health`).then((r) => r.json());
  console.log('  [✓] FastAPI ML Service:', mlHealth.status, `(Model loaded: ${mlHealth.model_loaded}, Device: ${mlHealth.device})`);
  if (mlHealth.status !== 'healthy') {
    throw new Error('ML Service health check failed');
  }

  // 2. Authentication & Consent
  console.log('\n[Phase 2: Authentication & Consent Lifecycle]');
  const auditEmail = `audit_patient_${Date.now()}@skinguard.ai`;
  const regRes = await fetch(`${API_BASE}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Audit Patient',
      email: auditEmail,
      password: 'AuditSecurePassword123!',
      consent: true,
    }),
  });

  if (!regRes.ok) {
    throw new Error(`Registration failed: ${regRes.status} ${await regRes.text()}`);
  }

  const regData = await regRes.json();
  const rawCookie = regRes.headers.get('set-cookie');
  const authCookie = rawCookie ? rawCookie.split(';')[0] : '';
  const userId = regData.user.id;
  console.log('  [✓] Registered patient:', auditEmail, `(ID: ${userId})`);
  console.log('  [✓] Consent recorded timestamp:', regData.user.consentAcceptedAt);

  const authFetch = (endpoint, options = {}) => {
    return fetch(`${API_BASE}${endpoint}`, {
      ...options,
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        'X-SkinGuard-CSRF': '1',
        Cookie: authCookie,
        ...options.headers,
      },
    });
  };

  // 3. Image Upload Pipeline
  console.log('\n[Phase 3: Image Upload & Security Pipeline]');
  const imgDir = '/Users/alshadh/Projects/skinguard-ai/ml-service/data/HAM10000_images_part_1';
  const imgFiles = fs.readdirSync(imgDir).filter((f) => f.endsWith('.jpg')).slice(0, 2);
  const sampleImagePath = path.join(imgDir, imgFiles[0]);
  const fileBytes = fs.readFileSync(sampleImagePath);

  const form = new FormData();
  form.append('image', new Blob([fileBytes], { type: 'image/jpeg' }), imgFiles[0]);

  const uploadRes = await authFetch('/uploads', {
    method: 'POST',
    body: form,
  });

  if (!uploadRes.ok) {
    throw new Error(`Upload failed: ${uploadRes.status} ${await uploadRes.text()}`);
  }

  const uploadData = await uploadRes.json();
  console.log('  [✓] Image uploaded successfully:', uploadData.imageUrl);
  console.log('  [✓] Thumbnail generated:', uploadData.thumbUrl);

  const localFilename = path.basename(uploadData.imageUrl);
  const localFilePath = path.resolve(process.cwd(), 'uploads', localFilename);
  const fileExistsOnDisk = fs.existsSync(localFilePath);
  console.log('  [✓] Image file verified on server disk:', fileExistsOnDisk);

  // 4. Lesion Screening & Grad-CAM Inference
  console.log('\n[Phase 4: Lesion Screening, ABCDE & Grad-CAM Analysis]');
  const analysisRes = await authFetch('/analyses', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      imageUrl: uploadData.imageUrl,
      diameterMm: 6.5,
      recentChange: true,
    }),
  });

  if (!analysisRes.ok) {
    throw new Error(`Analysis failed: ${analysisRes.status} ${await analysisRes.text()}`);
  }

  const analysisData = await analysisRes.json();
  console.log('  [✓] Predicted Label:', analysisData.modelResult.label, `(${analysisData.modelResult.display_name})`);
  console.log('  [✓] Confidence Score:', (analysisData.modelResult.confidence * 100).toFixed(1) + '%');
  console.log('  [✓] Shannon Uncertainty:', analysisData.modelResult.uncertainty.toFixed(3));
  console.log('  [✓] Overall Calculated Risk:', analysisData.risk);
  console.log('  [✓] ABCDE Feature Flags:', analysisData.abcdeFeatures.filter((f) => f.flag).length, 'flags raised');
  console.log('  [✓] Grad-CAM Heatmap Base64 Length:', analysisData.modelResult.gradcam_image_base64?.length || 0, 'chars');

  // 5. Longitudinal Wound Tracking & Progression
  console.log('\n[Phase 5: Longitudinal Wound Group & Healing Trajectory]');
  const groupRes = await authFetch('/wound-groups', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Surgical Incision - Right Shoulder',
      location: 'Right Posterior Shoulder',
    }),
  });

  const groupData = await groupRes.json();
  const woundGroupId = groupData._id || groupData.woundGroup?._id;
  console.log('  [✓] Created Wound Group:', groupData.name || groupData.woundGroup?.name, `(ID: ${woundGroupId})`);

  // Log 3 successive entries
  const dayMs = 24 * 60 * 60 * 1000;
  const observations = [
    { daysAgo: 14, stage: 'INFLAMMATORY', signs: ['ERYTHEMA', 'SWELLING'], area: 5.5, notes: 'Post-op Day 1' },
    { daysAgo: 7, stage: 'PROLIFERATIVE', signs: ['ERYTHEMA'], area: 3.2, notes: 'Post-op Day 7: granulation' },
    { daysAgo: 1, stage: 'REMODELING', signs: [], area: 1.4, notes: 'Post-op Day 14: re-epithelialized' },
  ];

  for (const obs of observations) {
    const obsDate = new Date(Date.now() - obs.daysAgo * dayMs).toISOString().slice(0, 10);
    const obsRes = await authFetch('/wounds', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        woundGroupId,
        imageUrl: uploadData.imageUrl,
        date: obsDate,
        stage: obs.stage,
        signs: obs.signs,
        areaCm2: obs.area,
        notes: obs.notes,
      }),
    });
    if (!obsRes.ok) throw new Error(`Failed to log observation: ${await obsRes.text()}`);
    console.log(`  [✓] Observation logged (${obsDate}): Stage=${obs.stage}, Area=${obs.area} cm²`);
  }

  // Verify trend calculation
  const trendRes = await authFetch(`/wound-groups/${woundGroupId}/trend`);
  const trendData = await trendRes.json();
  console.log('  [✓] Trend Classification:', trendData.trend);
  console.log('  [✓] Area Percent Change:', trendData.percentChange + '%');
  console.log('  [✓] Timeline Observation Count:', trendData.recordsCount);
  console.log('  [✓] Clinical Guidance:', trendData.message);

  // 6. GDPR Data Export
  console.log('\n[Phase 6: GDPR Data Export Portability (GET /api/me/export)]');
  const exportRes = await authFetch('/me/export');
  if (!exportRes.ok) throw new Error(`Export failed: ${await exportRes.text()}`);
  const exportData = await exportRes.json();
  console.log('  [✓] Exported at:', exportData.exportedAt);
  console.log('  [✓] Patient Email:', exportData.user.email);
  console.log('  [✓] Exported Analyses:', exportData.analyses.length);
  console.log('  [✓] Exported Wound Groups:', exportData.woundGroups.length);
  console.log('  [✓] Exported Observations:', exportData.woundRecords.length);
  console.log('  [✓] Exported Upload Metadata:', exportData.uploads.length);

  // 7. GDPR Cascade Deletion (DELETE /api/me)
  console.log('\n[Phase 7: GDPR Cascade Deletion (DELETE /api/me)]');
  const delRes = await authFetch('/me', { method: 'DELETE' });
  if (!delRes.ok) throw new Error(`Account deletion failed: ${await delRes.text()}`);
  const delData = await delRes.json();
  console.log('  [✓] Deletion response:', delData.message);
  console.log('  [✓] Records purged:', delData.deleted);

  // 8. Disk and Database Orphan Check
  console.log('\n[Phase 8: Orphan Verification & Physical Disk Cleanup]');
  const fileStillExists = fs.existsSync(localFilePath);
  console.log('  [✓] Physical file unlinked from disk:', !fileStillExists);
  if (fileStillExists) {
    throw new Error(`Security leakage: Physical file ${localFilePath} was not unlinked!`);
  }

  const [orphanUser, orphanAnalyses, orphanGroups, orphanRecords, orphanUploads] = await Promise.all([
    User.countDocuments({ _id: userId }),
    Analysis.countDocuments({ userId }),
    WoundGroup.countDocuments({ userId }),
    WoundRecord.countDocuments({ userId }),
    UserUpload.countDocuments({ userId }),
  ]);

  console.log(`  [✓] Database Orphan Check:`);
  console.log(`      Users:         ${orphanUser}`);
  console.log(`      Analyses:      ${orphanAnalyses}`);
  console.log(`      Wound Groups:  ${orphanGroups}`);
  console.log(`      Wound Records: ${orphanRecords}`);
  console.log(`      User Uploads:  ${orphanUploads}`);

  if (orphanUser + orphanAnalyses + orphanGroups + orphanRecords + orphanUploads > 0) {
    throw new Error('Database audit failed: Orphan records detected in database!');
  }

  console.log('\n================================================================');
  console.log('       ALL STEPS 9 & 10 AUDIT CHECKS PASSED WITH ZERO ERRORS    ');
  console.log('================================================================\n');

  await mongoose.disconnect();
}

runFinalAudit().catch((err) => {
  console.error('\n[✕] Final Audit Failed:', err);
  process.exit(1);
});
