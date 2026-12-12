import mongoose, { Document, Schema } from 'mongoose';

export interface IFileMetadata extends Document {
  fileId: string; // Google Drive File ID or B2 Object ID
  name: string;
  type: string; // e.g., 'application/pdf', 'folder'
  size?: number; // bytes
  storageProvider?: 'gdrive' | 'b2';
  b2Key?: string;
  ownerUserId: mongoose.Types.ObjectId;
  parentId?: string;
  rootId?: string;
  status: 'active' | 'deleted' | 'trashed';
  webViewLink?: string;
  isHidden: boolean; // Admin can hide files from user view
  createdAt: Date;
  updatedAt: Date;
}

const fileMetadataSchema = new Schema<IFileMetadata>(
  {
    fileId: { type: String, required: true },
    name: { type: String, required: true },
    type: { type: String, required: true },
    size: { type: Number },
    storageProvider: { type: String, enum: ['gdrive', 'b2'], default: 'gdrive', index: true },
    b2Key: { type: String },
    ownerUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    parentId: { type: String },
    rootId: { type: String, index: true },
    status: { type: String, enum: ['active', 'deleted', 'trashed'], default: 'active' },
    isHidden: { type: Boolean, default: false },
    webViewLink: { type: String },
  },
  { timestamps: true }
);

// Optimize queries for stats and listing
fileMetadataSchema.index({ fileId: 1 });
fileMetadataSchema.index({ parentId: 1 });
fileMetadataSchema.index({ status: 1 });
fileMetadataSchema.index({ type: 1 });

export const FileMetadata = mongoose.model<IFileMetadata>('FileMetadata', fileMetadataSchema);
