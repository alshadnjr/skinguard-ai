import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/skinguard';

function normalizeUrl(url) {
  if (!url || typeof url !== 'string') return url;
  return url.replace(/^http:\/\/(localhost|127\.0\.0\.1):5050/, '');
}

async function migrate() {
  console.log('[*] Connecting to database:', MONGO_URI);
  await mongoose.connect(MONGO_URI);

  const Analysis = mongoose.model('Analysis', new mongoose.Schema({}, { strict: false }));
  const WoundRecord = mongoose.model('WoundRecord', new mongoose.Schema({}, { strict: false }));

  const analyses = await Analysis.find({});
  let analysisUpdated = 0;
  for (const doc of analyses) {
    let changed = false;
    const newImageUrl = normalizeUrl(doc.imageUrl);
    const newThumbUrl = normalizeUrl(doc.thumbUrl);
    const newGradcamUrl = normalizeUrl(doc.gradcamUrl);

    if (newImageUrl !== doc.imageUrl) { doc.imageUrl = newImageUrl; changed = true; }
    if (newThumbUrl !== doc.thumbUrl) { doc.thumbUrl = newThumbUrl; changed = true; }
    if (newGradcamUrl !== doc.gradcamUrl) { doc.gradcamUrl = newGradcamUrl; changed = true; }

    if (changed) {
      await Analysis.updateOne({ _id: doc._id }, {
        $set: {
          imageUrl: doc.imageUrl,
          thumbUrl: doc.thumbUrl,
          gradcamUrl: doc.gradcamUrl,
        }
      });
      analysisUpdated++;
    }
  }

  const woundRecords = await WoundRecord.find({});
  let woundUpdated = 0;
  for (const doc of woundRecords) {
    let changed = false;
    const newImageUrl = normalizeUrl(doc.imageUrl);
    const newMaskOverlayUrl = normalizeUrl(doc.maskOverlayUrl);

    if (newImageUrl !== doc.imageUrl) { doc.imageUrl = newImageUrl; changed = true; }
    if (newMaskOverlayUrl !== doc.maskOverlayUrl) { doc.maskOverlayUrl = newMaskOverlayUrl; changed = true; }

    if (changed) {
      await WoundRecord.updateOne({ _id: doc._id }, {
        $set: {
          imageUrl: doc.imageUrl,
          maskOverlayUrl: doc.maskOverlayUrl,
        }
      });
      woundUpdated++;
    }
  }

  console.log(`[✓] Migration Complete! Updated ${analysisUpdated} analyses and ${woundUpdated} wound records.`);
  await mongoose.disconnect();
}

migrate().catch((err) => {
  console.error('[!] Migration failed:', err);
  process.exit(1);
});

