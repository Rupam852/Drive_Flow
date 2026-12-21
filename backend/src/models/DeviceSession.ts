import mongoose, { Document, Schema } from 'mongoose';

export interface IDeviceSession extends Document {
  userId: mongoose.Types.ObjectId;
  deviceId: string;
  deviceName: string;
  platform: 'web' | 'android';
  browser?: string;
  os?: string;
  userAgent?: string;
  ipAddress?: string;
  lastActiveAt: Date;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const deviceSessionSchema = new Schema<IDeviceSession>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    deviceId: { type: String, required: true, index: true },
    deviceName: { type: String, required: true },
    platform: { type: String, enum: ['web', 'android'], default: 'web' },
    browser: { type: String },
    os: { type: String },
    userAgent: { type: String },
    ipAddress: { type: String },
    lastActiveAt: { type: Date, default: Date.now },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      index: { expireAfterSeconds: 0 },
    },
  },
  { timestamps: true }
);

deviceSessionSchema.index({ userId: 1, deviceId: 1 });

export const DeviceSession = mongoose.model<IDeviceSession>('DeviceSession', deviceSessionSchema);
