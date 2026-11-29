import mongoose from 'mongoose';

const woundRecordSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    woundGroupId: {
      type: String,
      default: 'default',
      index: true,
    },
    imageUrl: {
      type: String,
      required: true,
    },
    date: {
      type: String,
      required: true, // YYYY-MM-DD
    },
    areaCm2: {
      type: Number,
      default: null,
    },
    autoAreaPct: {
      type: Number,
      default: null,
    },
    pixelsPerCm: {
      type: Number,
      default: null,
    },
    measurementBasis: {
      type: String,
      enum: ['measured cm²', 'calibrated cm²', 'relative estimate', 'unreliable outline'],
      default: 'relative estimate',
    },
    isReliable: {
      type: Boolean,
      default: true,
    },
    reliabilityScore: {
      type: String,
      enum: ['HIGH', 'LOW'],
      default: 'HIGH',
    },
    maskOverlayUrl: {
      type: String,
      default: '',
    },
    stage: {
      type: String,
      required: true,
    },
    signs: {
      type: [String],
      default: [],
    },
    notes: {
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

woundRecordSchema.index({ userId: 1, createdAt: -1 });

export const WoundRecord = mongoose.model('WoundRecord', woundRecordSchema);

