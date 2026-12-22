import mongoose, { Document } from 'mongoose';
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
export declare const User: mongoose.Model<IUser, {}, {}, {}, mongoose.Document<unknown, {}, IUser, {}, mongoose.DefaultSchemaOptions> & IUser & Required<{
    _id: mongoose.Types.ObjectId;
}> & {
    __v: number;
} & {
    id: string;
}, any, IUser>;
