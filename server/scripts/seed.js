import dotenv from 'dotenv';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { User } from '../src/models/User.js';
import { WoundGroup } from '../src/models/WoundGroup.js';
import { WoundRecord } from '../src/models/WoundRecord.js';
import { Analysis } from '../src/models/Analysis.js';

dotenv.config();

async function runSeed() {
  if (process.env.NODE_ENV === 'production') {
    console.error('FATAL ERROR: Database seeding is strictly forbidden in production environment.');
    process.exit(1);
  }

  const mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/skinguard';
  console.log(`Connecting to MongoDB for seeding: ${mongoUri}`);
  await mongoose.connect(mongoUri);

  const demoEmail = 'demo@skinguard.ai';
  const demoPassword = 'DemoPassword123!';

  console.log(`Clearing any existing records for ${demoEmail}...`);
  const existingUser = await User.findOne({ email: demoEmail });
  if (existingUser) {
    await Promise.all([
      Analysis.deleteMany({ userId: existingUser._id }),
      WoundGroup.deleteMany({ userId: existingUser._id }),
      WoundRecord.deleteMany({ userId: existingUser._id }),
      User.deleteOne({ _id: existingUser._id }),
    ]);
  }

  console.log('Creating demo patient user...');
  const salt = await bcrypt.genSalt(10);
  const passwordHash = await bcrypt.hash(demoPassword, salt);

  const user = await User.create({
    name: 'Alex Rivera (Demo)',
    email: demoEmail,
    passwordHash,
    consentAcceptedAt: new Date(),
  });

  console.log('Seeding sample benign lesion screening record...');
  await Analysis.create({
    userId: user._id,
    imageUrl: 'https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?w=400',
    thumbUrl: 'https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?w=200',
    diameterMm: 5.2,
    recentChange: false,
    modelResult: {
      label: 'nv',
      display_name: 'Melanocytic Nevus (Mole)',
      confidence: 0.912,
      uncertainty: 0.088,
      probabilities: {
        nv: 0.912,
        bkl: 0.054,
        mel: 0.018,
        df: 0.008,
        bcc: 0.005,
        akiec: 0.002,
        vasc: 0.001,
      },
    },
    abcdeFeatures: [
      { key: 'Asymmetry', value: 'Symmetric (0.12)', flag: false, note: 'Normal bilateral symmetry' },
      { key: 'Border', value: 'Regular (1.18)', flag: false, note: 'Sharp circumscribed margins' },
      { key: 'Colour', value: '2 dominant tones', flag: false, note: 'Even brown pigmentation' },
      { key: 'Diameter', value: '5.2 mm', flag: false, note: 'Within normal threshold (<= 6mm)' },
      { key: 'Evolving', value: 'No reported change', flag: false, note: 'Patient reports stable size and color' },
    ],
    risk: 'LOW',
    summary: 'Uniform melanocytic nevus presentation with regular borders and high classification confidence.',
  });

  console.log('Seeding longitudinal wound healing progression...');
  const woundGroup = await WoundGroup.create({
    userId: user._id,
    name: 'Right Forearm Post-Suture Healing',
    location: 'Right Ventral Forearm',
  });

  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;

  // Day 1: Inflammatory stage
  await WoundRecord.create({
    userId: user._id,
    woundGroupId: woundGroup._id,
    imageUrl: 'https://images.unsplash.com/photo-1584515979956-d9f6e5d09982?w=400',
    date: new Date(now - 14 * dayMs),
    areaCm2: 4.8,
    autoAreaPct: 18.2,
    stage: 'INFLAMMATORY',
    signs: ['ERYTHEMA', 'SWELLING'],
    notes: 'Day 1: Acute post-laceration closure. Moderate periwound erythema and mild edema. Sutures intact.',
  });

  // Day 7: Proliferative stage
  await WoundRecord.create({
    userId: user._id,
    woundGroupId: woundGroup._id,
    imageUrl: 'https://images.unsplash.com/photo-1584515979956-d9f6e5d09982?w=400',
    date: new Date(now - 7 * dayMs),
    areaCm2: 2.7,
    autoAreaPct: 10.4,
    stage: 'PROLIFERATIVE',
    signs: ['ERYTHEMA'],
    notes: 'Day 7: Suture removal completed. Robust vascular granulation tissue formation. Redness visibly receded.',
  });

  // Day 14: Remodeling stage
  await WoundRecord.create({
    userId: user._id,
    woundGroupId: woundGroup._id,
    imageUrl: 'https://images.unsplash.com/photo-1584515979956-d9f6e5d09982?w=400',
    date: new Date(now),
    areaCm2: 1.1,
    autoAreaPct: 4.1,
    stage: 'REMODELING',
    signs: [],
    notes: 'Day 14: Complete wound margin apposition and re-epithelialization. Minimal pink collagen scar. Healing on track.',
  });

  console.log('Seeding successfully completed!');
  console.log('--------------------------------------------------');
  console.log('Demo Credentials for Testing:');
  console.log(`Email:    ${demoEmail}`);
  console.log(`Password: ${demoPassword}`);
  console.log('--------------------------------------------------');

  await mongoose.disconnect();
}

runSeed().catch((err) => {
  console.error('Seeding failed:', err);
  process.exit(1);
});

