import mongoose, { Document, Schema } from 'mongoose';

export type StorageProvider = 'gdrive' | 'b2';
export type UserStorageVisibility = 'b2' | 'gdrive' | 'both';

export interface IStorageConfig extends Document {
  adminDefaultStorage: StorageProvider;
  userStorageVisibility: UserStorageVisibility;
  filesNoticeEnabled: boolean;
  filesNoticeText: string;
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
    filesNoticeEnabled: {
      type: Boolean,
      default: true,
    },
    filesNoticeText: {
      type: String,
      default: 'New semester notes & lab assignments are updated here regularly.',
    },
  },
  { timestamps: true }
);

export const StorageConfig = mongoose.model<IStorageConfig>('StorageConfig', storageConfigSchema);
