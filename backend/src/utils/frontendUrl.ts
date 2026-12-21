import { Request } from 'express';

const DEFAULT_FRONTEND_URL = 'https://driveflowrupam.netlify.app';

/**
 * Resolves the active frontend base URL cleanly for both `dev` and `main` environments.
 * 1. Uses the incoming web request's `Origin` (ignoring localhost/Capacitor origins from the Android app).
 * 2. Falls back to `process.env.FRONTEND_URL`.
 * 3. Falls back to `DEFAULT_FRONTEND_URL`.
 */
export function getFrontendUrl(req?: Request): string {
  const origin = req?.headers?.origin;
  if (
    typeof origin === 'string' &&
    /^https?:\/\//i.test(origin) &&
    !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
  ) {
    return origin.replace(/\/+$/, '');
  }

  const envUrl = process.env.FRONTEND_URL?.trim();
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    return envUrl.replace(/\/+$/, '');
  }

  return DEFAULT_FRONTEND_URL;
}
