import mongoose from 'mongoose';

const userUploadSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    filename: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    thumbFilename: {
      type: String,
      default: '',
      index: true,
    },
    originalName: {
      type: String,
      default: '',
    },
    size: {
      type: Number,
      default: 0,
    },
    storageType: {
      type: String,
      enum: ['local', 'cloudinary'],
      default: 'local',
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

userUploadSchema.index({ userId: 1, filename: 1 });
userUploadSchema.index({ userId: 1, thumbFilename: 1 });

export const UserUpload = mongoose.model('UserUpload', userUploadSchema);

