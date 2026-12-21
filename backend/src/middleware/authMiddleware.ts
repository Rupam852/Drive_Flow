import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { User, IUser } from '../models/User';
import { DeviceSession } from '../models/DeviceSession';
import { getInactivityTimeoutMs } from '../utils/deviceSession';

export interface AuthRequest extends Request {
  user?: IUser;
  sessionId?: string;
}

export const protect = async (req: AuthRequest, res: Response, next: NextFunction) => {
  let token;

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
  } else if (req.query.token) {
    token = req.query.token as string;
  } else if (req.query.downloadToken) {
    token = req.query.downloadToken as string;
  }

  if (token) {
    let decoded: any;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET as string);
    } catch (error) {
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
      
      const requestedIds = req.query.fileIds as string;
      if (decoded.fileIds && requestedIds && decoded.fileIds !== requestedIds) {
        return res.status(401).json({ message: 'Token not authorized for these files' });
      }
    }

    try {
      const user = await User.findById(decoded.id).select('-passwordHash');
      if (!user) {
        return res.status(401).json({ message: 'Not authorized, user not found' });
      }

      // Enforce per-device session validity if token carries a session id (sid)
      if (decoded.sid && decoded.purpose !== 'download') {
        const session = await DeviceSession.findById(decoded.sid);
        if (!session || session.userId.toString() !== user._id.toString()) {
          return res.status(401).json({ message: 'Session expired or logged out' });
        }

        // Website sessions auto-logout after inactivity when Stay Logged In is OFF;
        // Android App sessions stay logged in until manually logged out.
        if (session.platform === 'web' && !user.preferences?.keepLoggedIn) {
          const timeoutMs = getInactivityTimeoutMs(user.role);
          if (Date.now() - new Date(session.lastActiveAt).getTime() > timeoutMs) {
            await DeviceSession.findByIdAndDelete(session._id).catch(() => {});
            return res.status(401).json({ message: 'Session expired due to inactivity' });
          }
        }

        // Throttled lastActiveAt update (skip passive /api/auth/session heartbeat so idle timeout stays accurate)
        const isPassiveHeartbeat = req.originalUrl?.includes('/api/auth/session');
        if (!isPassiveHeartbeat && Date.now() - new Date(session.lastActiveAt).getTime() > 60 * 1000) {
          session.lastActiveAt = new Date();
          session.save().catch(() => {});
        }

        req.sessionId = session._id.toString();
      }

      req.user = user as IUser;
      return next();
    } catch (dbError) {
      console.error('[authMiddleware] Temporary DB error during user lookup:', (dbError as Error).message);
      return res.status(503).json({ message: 'Service temporarily unavailable, please retry' });
    }
  }

  if (!token) {
    return res.status(401).json({ message: 'Not authorized, no token' });
  }
};

export const admin = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (req.user && req.user.role === 'admin') {
    next();
  } else {
    res.status(401).json({ message: 'Not authorized as an admin' });
  }
};

export const approved = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (req.user && req.user.status === 'approved') {
    next();
  } else {
    res.status(403).json({ message: 'Account not approved. Please contact admin.' });
  }
};
