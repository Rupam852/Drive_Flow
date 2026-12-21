import { Request } from 'express';
import crypto from 'crypto';
import { DeviceSession } from '../models/DeviceSession';

const parseUserAgentSummary = (ua: string, platform: 'web' | 'android') => {
  if (platform === 'android') {
    return {
      browser: 'Android App',
      os: 'Android',
      deviceName: 'DriveFlow Android App',
    };
  }

  let browser = 'Web Browser';
  if (/Edg\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/OPR\//i.test(ua) || /Opera/i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  let os = 'Unknown OS';
  if (/Windows NT/i.test(ua)) os = 'Windows';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return {
    browser,
    os,
    deviceName: `${browser} on ${os}`,
  };
};

export const getInactivityTimeoutMs = (role?: string): number => {
  return role === 'admin' ? 60 * 60 * 1000 : 30 * 60 * 1000;
};

export const createOrUpdateDeviceSession = async (
  userId: string,
  req: Request
): Promise<string> => {
  const body = req.body || {};
  const ua = String(body.userAgent || req.headers['user-agent'] || '');
  const rawPlatform = String(body.platform || req.headers['x-platform'] || '').toLowerCase();
  const platform: 'web' | 'android' =
    rawPlatform === 'android' || /Capacitor|DriveFlowAndroid/i.test(ua) ? 'android' : 'web';

  const parsed = parseUserAgentSummary(ua, platform);
  const deviceName = String(body.deviceName || req.headers['x-device-name'] || parsed.deviceName).slice(0, 120);
  const deviceId = String(
    body.deviceId || req.headers['x-device-id'] || `${platform}_${crypto.randomUUID()}`
  ).slice(0, 120);

  const forwarded = req.headers['x-forwarded-for'];
  const ipAddress = Array.isArray(forwarded)
    ? forwarded[0]
    : typeof forwarded === 'string'
      ? forwarded.split(',')[0].trim()
      : req.ip || '';

  const now = new Date();
  const expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  const session = await DeviceSession.findOneAndUpdate(
    { userId, deviceId },
    {
      $set: {
        deviceName,
        platform,
        browser: parsed.browser,
        os: parsed.os,
        userAgent: ua.slice(0, 300),
        ipAddress: ipAddress.slice(0, 64),
        lastActiveAt: now,
        expiresAt,
      },
    },
    { upsert: true, returnDocument: 'after' }
  );

  return session._id.toString();
};
