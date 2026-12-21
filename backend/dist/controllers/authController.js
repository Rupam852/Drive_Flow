"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.logoutSession = exports.googleAuth = exports.verifyPasswordOtp = exports.sendPasswordOtp = exports.updateProfile = exports.getProfile = exports.getAppVersion = exports.seedAdmin = exports.resendOtp = exports.verifyEmail = exports.loginUser = exports.registerUser = void 0;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const User_1 = require("../models/User");
const logger_1 = require("../utils/logger");
const mailer_1 = require("../utils/mailer");
const crypto_1 = __importDefault(require("crypto"));
const google_auth_library_1 = require("google-auth-library");
const deviceSession_1 = require("../utils/deviceSession");
const frontendUrl_1 = require("../utils/frontendUrl");
const DeviceSession_1 = require("../models/DeviceSession");
const generateToken = (id, role, sid) => {
    return jsonwebtoken_1.default.sign(sid ? { id, role, sid } : { id, role }, process.env.JWT_SECRET, {
        expiresIn: '30d',
    });
};
const registerUser = async (req, res) => {
    try {
        const { name, email, password } = req.body;
        const userExists = await User_1.User.findOne({ email });
        if (userExists) {
            res.status(400);
            throw new Error('User already exists');
        }
        if (password.length < 6 || password.length > 9) {
            res.status(400);
            throw new Error('Password must be between 6 and 9 characters long');
        }
        const otp = crypto_1.default.randomInt(100000, 999999).toString();
        const otpExpires = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes
        const salt = await bcryptjs_1.default.genSalt(10);
        const passwordHash = await bcryptjs_1.default.hash(password, salt);
        const user = await User_1.User.create({
            name,
            email,
            passwordHash,
            role: 'user',
            status: 'pending',
            isEmailVerified: false,
            emailVerificationOtp: otp,
            otpExpires,
            lastOtpSentAt: new Date(),
        });
        if (user) {
            // Send OTP email asynchronously to prevent blocking the response
            // If it fails, the user can use "Resend OTP" on the verification page
            (0, mailer_1.sendOtpEmail)(user.email, otp).catch((err) => {
                console.error('Failed to send initial OTP email:', err);
            });
            await (0, logger_1.logActivity)(user._id, 'register', `New account registered: ${name}`);
            res.status(201).json({
                message: 'Registration successful. OTP sent to email.',
                requireOtp: true,
                email: user.email
            });
        }
        else {
            res.status(400);
            throw new Error('Invalid user data');
        }
    }
    catch (error) {
        res.status(500).json({ message: error.message });
    }
};
exports.registerUser = registerUser;
const loginUser = async (req, res) => {
    try {
        const { email, password } = req.body;
        const user = await User_1.User.findOne({ email });
        if (user && (await bcryptjs_1.default.compare(password, user.passwordHash))) {
            if (!user.isEmailVerified) {
                res.status(403).json({ message: 'Email not verified. Please verify your email first.', requireOtp: true, email: user.email });
                return;
            }
            if (user.status === 'pending') {
                res.status(403).json({ message: 'Please wait for admin approval. Contact admin.' });
                return;
            }
            if (user.status === 'rejected') {
                res.status(403).json({ message: 'Your profile has been rejected. Please contact admin.' });
                return;
            }
            await (0, logger_1.logActivity)(user._id, 'login', `User logged in: ${user.name}`);
            const sid = await (0, deviceSession_1.createOrUpdateDeviceSession)(user._id.toString(), req).catch(() => undefined);
            res.json({
                _id: user._id,
                name: user.name,
                email: user.email,
                role: user.role,
                status: user.status,
                profilePic: user.profilePic,
                token: generateToken(user._id.toString(), user.role, sid),
            });
        }
        else {
            res.status(401).json({ message: 'Invalid email or password' });
        }
    }
    catch (error) {
        res.status(500).json({ message: error.message });
    }
};
exports.loginUser = loginUser;
const verifyEmail = async (req, res) => {
    try {
        const { email, otp } = req.body;
        const user = await User_1.User.findOne({ email });
        if (!user) {
            res.status(404).json({ message: 'User not found' });
            return;
        }
        if (user.isEmailVerified) {
            res.status(400).json({ message: 'Email already verified' });
            return;
        }
        if (user.emailVerificationOtp !== otp) {
            res.status(400).json({ message: 'Invalid OTP' });
            return;
        }
        if (user.otpExpires && user.otpExpires < new Date()) {
            res.status(400).json({ message: 'OTP has expired' });
            return;
        }
        user.isEmailVerified = true;
        user.emailVerificationOtp = undefined;
        user.otpExpires = undefined;
        await user.save();
        // Dispatch notification emails asynchronously
        (async () => {
            try {
                // 1. Send user confirmation pending email
                const userHtml = (0, mailer_1.buildDriveFlowEmailHtml)({
                    title: 'Account Registration Received',
                    userName: user.name,
                    messageHtml: `
            <p style="margin: 0 0 12px; font-size: 15px; color: #1e293b;">
              Thank you for registering and verifying your email with <strong>DriveFlow</strong>!
            </p>
            <div style="background-color: #eff6ff; border-left: 4px solid #2563eb; padding: 14px 16px; margin: 16px 0; border-radius: 8px;">
              <p style="font-size: 14px; color: #1e3a8a; margin: 0; font-weight: 700;">Account Status: Pending Admin Approval</p>
              <p style="font-size: 13px; color: #1e40af; margin: 4px 0 0 0;">Our admin team is reviewing your registration. You will receive an automated confirmation email once approved.</p>
            </div>
            <p style="margin: 12px 0 0; font-size: 14px; color: #475569;">
              Thank you for your patience.
            </p>
          `,
                    noticeText: 'This automated notification was sent to confirm your DriveFlow registration.',
                });
                await (0, mailer_1.sendCustomEmail)(user.email, 'DriveFlow: Account registration received', userHtml);
                // 2. Send admin notification email
                const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL || 'bott27124@gmail.com';
                const adminHtml = (0, mailer_1.buildDriveFlowEmailHtml)({
                    title: 'New User Registration',
                    userName: 'Admin',
                    messageHtml: `
            <p style="margin: 0 0 12px; font-size: 15px; color: #1e293b;">
              A new user has registered and verified their email address. They are waiting for your review.
            </p>
            <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; padding: 14px 16px; margin: 16px 0; border-radius: 8px;">
              <p style="font-size: 14px; color: #334155; margin: 0 0 6px 0;"><strong>Name:</strong> ${user.name}</p>
              <p style="font-size: 14px; color: #334155; margin: 0 0 6px 0;"><strong>Email:</strong> ${user.email}</p>
              <p style="font-size: 14px; color: #64748b; margin: 0;"><strong>Registered:</strong> ${new Date().toLocaleString()}</p>
            </div>
          `,
                    buttonText: 'Open Admin Dashboard',
                    buttonUrl: `${(0, frontendUrl_1.getFrontendUrl)(req)}/login`,
                    noticeText: 'DriveFlow Admin System Notification',
                });
                await (0, mailer_1.sendCustomEmail)(adminEmail, 'DriveFlow: New user pending approval', adminHtml);
            }
            catch (err) {
                console.error('Failed to dispatch registration notification emails:', err);
            }
        })();
        res.status(200).json({ message: 'Email verified successfully. Please wait for admin approval.' });
    }
    catch (error) {
        res.status(500).json({ message: error.message });
    }
};
exports.verifyEmail = verifyEmail;
const resendOtp = async (req, res) => {
    try {
        const { email } = req.body;
        const user = await User_1.User.findOne({ email });
        if (!user) {
            res.status(404).json({ message: 'User not found' });
            return;
        }
        if (user.isEmailVerified) {
            res.status(400).json({ message: 'Email already verified' });
            return;
        }
        // 🛡️ 30-Second Rate Limit Check
        if (user.lastOtpSentAt) {
            const elapsedSeconds = Math.floor((Date.now() - new Date(user.lastOtpSentAt).getTime()) / 1000);
            if (elapsedSeconds < 30) {
                const remaining = 30 - elapsedSeconds;
                res.status(429).json({
                    message: `Please wait ${remaining}s before requesting a new OTP.`,
                    retryAfter: remaining,
                });
                return;
            }
        }
        const otp = crypto_1.default.randomInt(100000, 999999).toString();
        user.emailVerificationOtp = otp;
        user.otpExpires = new Date(Date.now() + 10 * 60 * 1000);
        user.lastOtpSentAt = new Date();
        await user.save();
        await (0, mailer_1.sendOtpEmail)(user.email, otp);
        res.status(200).json({ message: 'A new OTP has been sent to your email.' });
    }
    catch (error) {
        res.status(500).json({ message: error.message });
    }
};
exports.resendOtp = resendOtp;
const seedAdmin = async () => {
    try {
        const adminEmail = 'rupambairagya08@gmail.com';
        const adminExists = await User_1.User.findOne({ email: adminEmail });
        if (!adminExists) {
            const salt = await bcryptjs_1.default.genSalt(10);
            const adminPass = process.env.ADMIN_SEED_PASSWORD || 'Rupam@123';
            if (!process.env.ADMIN_SEED_PASSWORD) {
                console.warn('[SECURITY WARNING] ADMIN_SEED_PASSWORD is not defined in environment variables! Using default fallback.');
            }
            const passwordHash = await bcryptjs_1.default.hash(adminPass, salt);
            await User_1.User.create({
                name: 'Admin',
                email: adminEmail,
                passwordHash,
                role: 'admin',
                status: 'approved',
                isEmailVerified: true,
            });
            console.log('Admin user seeded successfully');
        }
    }
    catch (error) {
        console.error('Error seeding admin', error);
    }
};
exports.seedAdmin = seedAdmin;
// @desc Get latest required mobile app version and download URL
// @route GET /api/auth/app-version
const getAppVersion = async (req, res) => {
    try {
        let latestVersion = process.env.LATEST_APP_VERSION;
        let minRequiredVersion = process.env.MIN_REQUIRED_VERSION;
        const downloadUrl = process.env.APP_DOWNLOAD_URL || 'https://neofilestransfer.site/download/723586892fd0';
        // Fully Automated: Read and parse version directly from frontend AppUpdateProvider.tsx
        try {
            const providerPath = path_1.default.join(__dirname, '..', '..', '..', 'frontend', 'src', 'components', 'AppUpdateProvider.tsx');
            if (fs_1.default.existsSync(providerPath)) {
                const content = fs_1.default.readFileSync(providerPath, 'utf8');
                const match = content.match(/const CURRENT_APP_VERSION\s*=\s*['"]([^'"]+)['"]/);
                if (match && match[1]) {
                    const autoVersion = match[1];
                    // Dynamically override latestVersion and minRequiredVersion if not strictly set in env
                    if (!latestVersion)
                        latestVersion = autoVersion;
                    if (!minRequiredVersion)
                        minRequiredVersion = autoVersion;
                }
            }
        }
        catch (parseError) {
            console.error('Failed to auto-detect app version from source:', parseError);
        }
        // Ultimate Safe Fallbacks
        if (!latestVersion)
            latestVersion = '1.0.1';
        if (!minRequiredVersion)
            minRequiredVersion = '1.0.1';
        res.status(200).json({
            latestVersion,
            minRequiredVersion,
            downloadUrl,
        });
    }
    catch (error) {
        res.status(500).json({ message: error.message });
    }
};
exports.getAppVersion = getAppVersion;
// @desc    Get authenticated user profile
// @route   GET /api/auth/profile
// @access  Private
const getProfile = async (req, res) => {
    try {
        const userId = req.user?._id;
        const user = await User_1.User.findById(userId).select('-passwordHash');
        if (!user) {
            res.status(404).json({ message: 'User not found' });
            return;
        }
        res.json({
            _id: user._id,
            name: user.name,
            email: user.email,
            role: user.role,
            status: user.status,
            profilePic: user.profilePic,
            createdAt: user.createdAt,
            isGoogleUser: !!user.googleId,
        });
    }
    catch (error) {
        res.status(500).json({ message: error.message });
    }
};
exports.getProfile = getProfile;
// @desc    Update authenticated user profile name and/or avatar
// @route   PUT /api/auth/profile
// @access  Private
const updateProfile = async (req, res) => {
    try {
        const { name, profilePic } = req.body;
        const userId = req.user?._id;
        const user = await User_1.User.findById(userId);
        if (!user) {
            res.status(404).json({ message: 'User not found' });
            return;
        }
        if (name && name.trim()) {
            user.name = name.trim();
        }
        if (profilePic !== undefined) {
            user.profilePic = profilePic;
        }
        await user.save();
        // Log user activity
        await (0, logger_1.logActivity)(user._id.toString(), 'update_profile', `User updated profile: ${user.name}`);
        res.status(200).json({
            message: 'Profile updated successfully',
            user: {
                _id: user._id,
                id: user._id,
                name: user.name,
                email: user.email,
                role: user.role,
                status: user.status,
                profilePic: user.profilePic,
            }
        });
    }
    catch (error) {
        res.status(500).json({ message: error.message });
    }
};
exports.updateProfile = updateProfile;
// @desc    Send OTP to authenticated user's email for password change
// @route   POST /api/auth/send-password-otp
// @access  Private
const sendPasswordOtp = async (req, res) => {
    try {
        const userId = req.user?._id;
        const user = await User_1.User.findById(userId);
        if (!user) {
            res.status(404).json({ message: 'User not found' });
            return;
        }
        // 🛡️ 30-Second Rate Limit Check
        if (user.lastOtpSentAt) {
            const elapsedSeconds = Math.floor((Date.now() - new Date(user.lastOtpSentAt).getTime()) / 1000);
            if (elapsedSeconds < 30) {
                const remaining = 30 - elapsedSeconds;
                res.status(429).json({
                    message: `Please wait ${remaining}s before requesting a new OTP.`,
                    retryAfter: remaining,
                });
                return;
            }
        }
        const otp = crypto_1.default.randomInt(100000, 999999).toString();
        const otpExpires = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes
        user.passwordResetOtp = otp;
        user.passwordResetOtpExpires = otpExpires;
        user.lastOtpSentAt = new Date();
        await user.save();
        await (0, mailer_1.sendPasswordChangeOtpEmail)(user.email, otp, user.name);
        res.json({
            success: true,
            message: `A 6-digit verification code has been sent to ${user.email}.`,
            email: user.email,
        });
    }
    catch (error) {
        res.status(500).json({ message: error.message });
    }
};
exports.sendPasswordOtp = sendPasswordOtp;
// @desc    Verify OTP and change password for authenticated user
// @route   POST /api/auth/verify-password-otp
// @access  Private
const verifyPasswordOtp = async (req, res) => {
    try {
        const { otp, newPassword } = req.body;
        const userId = req.user?._id;
        if (!otp || !otp.trim()) {
            res.status(400).json({ message: 'Please enter the 6-digit verification code sent to your email.' });
            return;
        }
        if (!newPassword || newPassword.length < 6 || newPassword.length > 9) {
            res.status(400).json({ message: 'Password must be between 6 and 9 characters long.' });
            return;
        }
        const user = await User_1.User.findById(userId);
        if (!user) {
            res.status(404).json({ message: 'User not found' });
            return;
        }
        if (!user.passwordResetOtp || user.passwordResetOtp !== otp.trim()) {
            res.status(400).json({ message: 'Invalid verification code. Please check your email and try again.' });
            return;
        }
        if (!user.passwordResetOtpExpires || user.passwordResetOtpExpires < new Date()) {
            res.status(400).json({ message: 'Verification code has expired. Please request a new code.' });
            return;
        }
        const salt = await bcryptjs_1.default.genSalt(10);
        user.passwordHash = await bcryptjs_1.default.hash(newPassword, salt);
        user.passwordResetOtp = undefined;
        user.passwordResetOtpExpires = undefined;
        await user.save();
        await (0, logger_1.logActivity)(user._id.toString(), 'change_password_otp', `Password changed via email OTP verification for ${user.email}`);
        res.json({ success: true, message: 'Password has been successfully verified and changed!' });
    }
    catch (error) {
        res.status(500).json({ message: error.message });
    }
};
exports.verifyPasswordOtp = verifyPasswordOtp;
const googleClient = new google_auth_library_1.OAuth2Client();
const googleAuth = async (req, res) => {
    try {
        const { idToken, action } = req.body;
        if (!idToken) {
            res.status(400).json({ message: 'idToken is required' });
            return;
        }
        const ticket = await googleClient.verifyIdToken({
            idToken,
            audience: [
                process.env.GOOGLE_SIGNIN_CLIENT_ID || '807433349889-957a3l6dtio305gtn6g5f7ek39rgi498.apps.googleusercontent.com', // Web Client ID
                process.env.GOOGLE_ANDROID_CLIENT_ID || '807433349889-1lstbeco9bsmrtjeugvka2mi9ff9cq9u.apps.googleusercontent.com' // Android Client ID
            ],
        });
        const payload = ticket.getPayload();
        if (!payload || !payload.email) {
            res.status(400).json({ message: 'Invalid token payload' });
            return;
        }
        const { email, name, picture, sub: googleId } = payload;
        // Check if user exists
        let user = await User_1.User.findOne({ email });
        if (user) {
            let updated = false;
            if (picture && user.profilePic !== picture) {
                user.profilePic = picture;
                updated = true;
            }
            if (!user.googleId) {
                user.googleId = googleId;
                updated = true;
            }
            if (!user.isEmailVerified) {
                user.isEmailVerified = true;
                updated = true;
            }
            if (updated) {
                await user.save();
            }
            // Check status
            if (user.status === 'pending') {
                res.status(403).json({ message: 'Please wait for admin approval. Contact admin.' });
                return;
            }
            if (user.status === 'rejected') {
                res.status(403).json({ message: 'Your profile has been rejected. Please contact admin.' });
                return;
            }
            await (0, logger_1.logActivity)(user._id.toString(), 'login', `User logged in via Google: ${user.name}`);
            const sid = await (0, deviceSession_1.createOrUpdateDeviceSession)(user._id.toString(), req).catch(() => undefined);
            res.status(200).json({
                _id: user._id,
                name: user.name,
                email: user.email,
                role: user.role,
                status: user.status,
                profilePic: user.profilePic,
                token: generateToken(user._id.toString(), user.role, sid),
            });
        }
        else {
            // User does not exist
            if (action === 'login') {
                res.status(404).json({ message: 'No account found with this email. Please register first.' });
                return;
            }
            // Register new user (action is 'register')
            const randomPassword = crypto_1.default.randomBytes(16).toString('hex');
            const salt = await bcryptjs_1.default.genSalt(10);
            const passwordHash = await bcryptjs_1.default.hash(randomPassword, salt);
            user = await User_1.User.create({
                name: name || email.split('@')[0],
                email,
                passwordHash,
                role: 'user',
                status: 'pending',
                isEmailVerified: true, // Google verifies email
                googleId,
                profilePic: picture,
            });
            // Send confirmation to user
            const userHtml = (0, mailer_1.buildDriveFlowEmailHtml)({
                title: 'Account Registration Received',
                userName: user.name,
                messageHtml: `
          <p style="margin: 0 0 12px; font-size: 15px; color: #1e293b;">
            Thank you for registering with <strong>DriveFlow</strong> using Google Sign-In!
          </p>
          <div style="background-color: #eff6ff; border-left: 4px solid #2563eb; padding: 14px 16px; margin: 16px 0; border-radius: 8px;">
            <p style="font-size: 14px; color: #1e3a8a; margin: 0; font-weight: 700;">Account Status: Pending Admin Approval</p>
            <p style="font-size: 13px; color: #1e40af; margin: 4px 0 0 0;">Our admin team is reviewing your registration. You will receive an automated confirmation email once approved.</p>
          </div>
          <p style="margin: 12px 0 0; font-size: 14px; color: #475569;">
            Thank you for your patience.
          </p>
        `,
                noticeText: 'This automated notification was sent to confirm your DriveFlow registration.',
            });
            (0, mailer_1.sendCustomEmail)(user.email, 'DriveFlow: Account registration received', userHtml).catch(console.error);
            // Send alert to admin
            const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL || 'bott27124@gmail.com';
            const adminHtml = (0, mailer_1.buildDriveFlowEmailHtml)({
                title: 'New User Registration (Google)',
                userName: 'Admin',
                messageHtml: `
          <p style="margin: 0 0 12px; font-size: 15px; color: #1e293b;">
            A new user has registered using Google Sign-In and is waiting for manual review.
          </p>
          <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; padding: 14px 16px; margin: 16px 0; border-radius: 8px;">
            <p style="font-size: 14px; color: #334155; margin: 0 0 6px 0;"><strong>Name:</strong> ${user.name}</p>
            <p style="font-size: 14px; color: #334155; margin: 0 0 6px 0;"><strong>Email:</strong> ${user.email}</p>
            <p style="font-size: 14px; color: #64748b; margin: 0;"><strong>Registered:</strong> ${new Date().toLocaleString()}</p>
          </div>
        `,
                buttonText: 'Open Admin Dashboard',
                buttonUrl: `${(0, frontendUrl_1.getFrontendUrl)(req)}/login`,
                noticeText: 'DriveFlow Admin System Notification',
            });
            (0, mailer_1.sendCustomEmail)(adminEmail, 'DriveFlow: New user pending approval', adminHtml).catch(console.error);
            await (0, logger_1.logActivity)(user._id.toString(), 'register', `New user registered via Google: ${user.name}`);
            res.status(202).json({
                status: 'pending',
                message: 'Registration successful. Please wait for admin approval.',
            });
        }
    }
    catch (error) {
        res.status(500).json({ message: error.message });
    }
};
exports.googleAuth = googleAuth;
// @desc    Logout current device session
// @route   POST /api/auth/logout
// @access  Private
const logoutSession = async (req, res) => {
    try {
        if (req.sessionId) {
            await DeviceSession_1.DeviceSession.findByIdAndDelete(req.sessionId).catch(() => { });
        }
        res.json({ message: 'Logged out successfully' });
    }
    catch (error) {
        res.status(500).json({ message: error.message });
    }
};
exports.logoutSession = logoutSession;
//# sourceMappingURL=authController.js.map