import mongoose from 'mongoose';

const abcdeFeatureSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    value: { type: String, required: true },
    flag: { type: Boolean, required: true },
    note: { type: String, default: '' },
  },
  { _id: false }
);

const analysisSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    imageUrl: {
      type: String,
      required: true,
    },
    thumbUrl: {
      type: String,
      required: true,
    },
    diameterMm: {
      type: Number,
      default: null,
    },
    recentChange: {
      type: Boolean,
      default: false,
    },
    modelResult: {
      label: { type: String, default: 'inconclusive' },
      display_name: { type: String, default: 'Inconclusive – see a dermatologist' },
      confidence: { type: Number, default: null },
      probabilities: { type: mongoose.Schema.Types.Mixed, default: {} },
      uncertainty: { type: Number, default: null },
      model_version: { type: String, default: '' },
      fairness_notice: { type: String, default: '' },
      gradcamUrl: { type: String, default: '' },
    },
    gradcamUrl: {
      type: String,
      default: '',
    },
    maskOverlayUrl: {
      type: String,
      default: '',
    },
    affectedArea: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    pixelsPerCm: {
      type: Number,
      default: null,
    },
    gateStatus: {
      type: String,
      enum: ['LESION_PRESENT', 'NO_LESION_CONFIDENT', 'CANNOT_ASSESS', 'NO_LESION', 'RETAKE'],
      default: 'LESION_PRESENT',
    },
    category: {
      type: String,
      default: '',
    },
    cancerPossibility: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    nextAction: {
      type: String,
      default: '',
    },
    abcdeFeatures: [abcdeFeatureSchema],
    risk: {
      type: String,
      enum: ['NONE', 'RETAKE', 'NOT ASSESSED', 'LOW', 'MODERATE', 'HIGH'],
      default: 'MODERATE',
    },
    summary: {
      type: String,
      default: '',
    },
    createdAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: false,
    versionKey: false,
  }
);

analysisSchema.index({ userId: 1, createdAt: -1 });

export const Analysis = mongoose.model('Analysis', analysisSchema);

