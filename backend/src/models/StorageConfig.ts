import mongoose, { Document, Schema } from 'mongoose';

export type StorageProvider = 'gdrive' | 'b2';
export type UserStorageVisibility = 'b2' | 'gdrive' | 'both';

export interface IStorageConfig extends Document {
  adminDefaultStorage: StorageProvider;
  userStorageVisibility: UserStorageVisibility;
  createdAt: Date;
  updatedAt: Date;
}

const storageConfigSchema = new Schema<IStorageConfig>(
  {
    adminDefaultStorage: {
      type: String,
      enum: ['gdrive', 'b2'],
      default: 'b2',
    },
    userStorageVisibility: {
      type: String,
      enum: ['b2', 'gdrive', 'both'],
      default: 'both',
    },
  },
  { timestamps: true }
);

export const StorageConfig = mongoose.model<IStorageConfig>('StorageConfig', storageConfigSchema);
