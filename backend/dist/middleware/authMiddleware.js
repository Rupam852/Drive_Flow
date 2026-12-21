"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.approved = exports.admin = exports.protect = void 0;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const User_1 = require("../models/User");
const DeviceSession_1 = require("../models/DeviceSession");
const deviceSession_1 = require("../utils/deviceSession");
const protect = async (req, res, next) => {
    let token;
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
        token = req.headers.authorization.split(' ')[1];
    }
    else if (req.query.token) {
        token = req.query.token;
    }
    else if (req.query.downloadToken) {
        token = req.query.downloadToken;
    }
    if (token) {
        let decoded;
        try {
            decoded = jsonwebtoken_1.default.verify(token, process.env.JWT_SECRET);
        }
        catch (error) {
            return res.status(401).json({ message: 'Not authorized, token failed' });
        }
        // If this is a download-specific token, restrict it to download routes
        if (decoded.purpose === 'download') {
            const isDownloadRoute = req.path.includes('/download') || req.path.includes('/bulk-download');
            if (!isDownloadRoute) {
                return res.status(401).json({ message: 'Token not authorized for this action' });
            }
            // Verify requested file matches the token scope
            const fileId = req.params.id || req.query.fileId;
            if (decoded.fileId && fileId && decoded.fileId !== fileId) {
                return res.status(401).json({ message: 'Token not authorized for this file' });
            }
            const requestedIds = req.query.fileIds;
            if (decoded.fileIds && requestedIds && decoded.fileIds !== requestedIds) {
                return res.status(401).json({ message: 'Token not authorized for these files' });
            }
        }
        try {
            const user = await User_1.User.findById(decoded.id).select('-passwordHash');
            if (!user) {
                return res.status(401).json({ message: 'Not authorized, user not found' });
            }
            // Enforce per-device session validity if token carries a session id (sid)
            if (decoded.sid && decoded.purpose !== 'download') {
                const session = await DeviceSession_1.DeviceSession.findById(decoded.sid);
                if (!session || session.userId.toString() !== user._id.toString()) {
                    return res.status(401).json({ message: 'Session expired or logged out' });
                }
                // Website sessions auto-logout after inactivity when Stay Logged In is OFF;
                // Android App sessions stay logged in until manually logged out.
                if (session.platform === 'web' && !user.preferences?.keepLoggedIn) {
                    const timeoutMs = (0, deviceSession_1.getInactivityTimeoutMs)(user.role);
                    if (Date.now() - new Date(session.lastActiveAt).getTime() > timeoutMs) {
                        await DeviceSession_1.DeviceSession.findByIdAndDelete(session._id).catch(() => { });
                        return res.status(401).json({ message: 'Session expired due to inactivity' });
                    }
                }
                // Throttled lastActiveAt update (skip passive /api/auth/session heartbeat so idle timeout stays accurate)
                const isPassiveHeartbeat = req.originalUrl?.includes('/api/auth/session');
                if (!isPassiveHeartbeat && Date.now() - new Date(session.lastActiveAt).getTime() > 60 * 1000) {
                    session.lastActiveAt = new Date();
                    session.save().catch(() => { });
                }
                req.sessionId = session._id.toString();
            }
            req.user = user;
            return next();
        }
        catch (dbError) {
            console.error('[authMiddleware] Temporary DB error during user lookup:', dbError.message);
            return res.status(503).json({ message: 'Service temporarily unavailable, please retry' });
        }
    }
    if (!token) {
        return res.status(401).json({ message: 'Not authorized, no token' });
    }
};
exports.protect = protect;
const admin = (req, res, next) => {
    if (req.user && req.user.role === 'admin') {
        next();
    }
    else {
        res.status(401).json({ message: 'Not authorized as an admin' });
    }
};
exports.admin = admin;
const approved = (req, res, next) => {
    if (req.user && req.user.status === 'approved') {
        next();
    }
    else {
        res.status(403).json({ message: 'Account not approved. Please contact admin.' });
    }
};
exports.approved = approved;
//# sourceMappingURL=authMiddleware.js.map