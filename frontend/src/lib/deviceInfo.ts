import { isNativeMobileApp } from '@/hooks/useInactivityTimeout';

const DEVICE_ID_KEY = 'driveflow_device_id';

export function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'server';
  try {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `dev_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return `dev_${Date.now()}`;
  }
}

export function getDeviceMetadata(): {
  deviceId: string;
  platform: 'web' | 'android';
  deviceName: string;
  userAgent: string;
} {
  if (typeof window === 'undefined') {
    return {
      deviceId: 'server',
      platform: 'web',
      deviceName: 'Web Browser',
      userAgent: '',
    };
  }

  const ua = navigator.userAgent || '';
  const platform: 'web' | 'android' = isNativeMobileApp() ? 'android' : 'web';
  const deviceId = getOrCreateDeviceId();

  if (platform === 'android') {
    return {
      deviceId,
      platform,
      deviceName: 'DriveFlow Android App',
      userAgent: ua,
    };
  }

  let browser = 'Web Browser';
  if (/Edg\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/OPR\//i.test(ua) || /Opera/i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  let os = 'Desktop';
  if (/Windows NT/i.test(ua)) os = 'Windows';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return {
    deviceId,
    platform,
    deviceName: `${browser} on ${os}`,
    userAgent: ua,
  };
}
