import mongoose, { Document, Schema } from 'mongoose';

export interface IUser extends Document {
  name: string;
  email: string;
  passwordHash: string;
  role: 'admin' | 'user';
  status: 'pending' | 'approved' | 'rejected' | 'suspended';
  isEmailVerified: boolean;
  emailVerificationOtp?: string;
  otpExpires?: Date;
  passwordResetOtp?: string;
  passwordResetOtpExpires?: Date;
  lastOtpSentAt?: Date;
  googleId?: string;
  profilePic?: string;
  preferences?: {
    floatingDockEnabled: boolean;
    keepLoggedIn: boolean;
    glassThemeEnabled: boolean;
  };
  aiChatBlocked?: boolean;
  aiUsage?: {
    count: number;
    windowStart: Date;
  };
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['admin', 'user'], default: 'user' },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'suspended'],
      default: 'pending',
    },
    isEmailVerified: { type: Boolean, default: false },
    emailVerificationOtp: { type: String },
    otpExpires: { type: Date },
    passwordResetOtp: { type: String },
    passwordResetOtpExpires: { type: Date },
    lastOtpSentAt: { type: Date },
    googleId: { type: String },
    profilePic: { type: String },
    preferences: {
      floatingDockEnabled: { type: Boolean, default: false },
      keepLoggedIn: { type: Boolean, default: false },
      glassThemeEnabled: { type: Boolean, default: false },
    },
    aiChatBlocked: { type: Boolean, default: false },
    aiUsage: {
      count: { type: Number, default: 0 },
      windowStart: { type: Date, default: null },
    },
  },
  { timestamps: true }
);

export const User = mongoose.model<IUser>('User', userSchema);
