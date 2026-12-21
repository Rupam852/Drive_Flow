import axios from 'axios';
import dotenv from 'dotenv';
import nodemailer from 'nodemailer';
import { getFrontendUrl } from './frontendUrl';

dotenv.config();

const getApiKey = () => {
  const key = process.env.API_SECRET_KEY;
  if (!key) {
    console.warn('[SECURITY WARNING] API_SECRET_KEY is not defined in environment variables! Using default fallback.');
  }
  return key || 'default-secret-key-123';
};

function htmlToPlainText(html: string): string {
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<br\s*[\/]?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/h[1-6]>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\n\s*\n\s*\n/g, '\n\n')
    .trim();
}

export function cleanEmailSubject(subject: string): string {
  if (!subject) return 'DriveFlow Notification';
  // Strip unicode emojis (e.g. 🚀, 🛠️, 🎉, etc.)
  let clean = subject.replace(/[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F1E0}-\u{1F1FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F900}-\u{1F9FF}\u{1FA70}-\u{1FAFF}\u{FE00}-\u{FE0F}\u{1F000}-\u{1F02F}\u{1F0A0}-\u{1F0FF}]/gu, '');
  // Strip brackets and exclamation marks that trigger spam filters
  clean = clean.replace(/[!\[\]]/g, '').trim();
  clean = clean.replace(/^driveflow[:\s-]*/i, '').trim();
  clean = clean.replace(/\s+/g, ' ').trim();
  return clean ? `DriveFlow: ${clean}` : 'DriveFlow Notification';
}

export function buildDriveFlowEmailHtml({
  title,
  userName,
  messageHtml,
  buttonText,
  buttonUrl,
  noticeText,
  senderName,
}: {
  title: string;
  userName?: string;
  messageHtml: string;
  buttonText?: string;
  buttonUrl?: string;
  noticeText?: string;
  senderName?: string;
}): string {
  const cleanSender = senderName && senderName.trim() && !['default admin', 'admin'].includes(senderName.trim().toLowerCase())
    ? senderName.trim()
    : 'DriveFlow Team';

  const subtitle = cleanSender !== 'DriveFlow' && cleanSender !== 'DriveFlow Team'
    ? `From ${cleanSender}`
    : 'Cloud Workspace';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; -webkit-font-smoothing: antialiased; color: #0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; padding: 36px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 560px; background-color: #ffffff; border-radius: 14px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 1px 3px rgba(15, 23, 42, 0.05);" cellspacing="0" cellpadding="0">
          <!-- Top Accent Line -->
          <tr>
            <td style="height: 4px; background: linear-gradient(90deg, #6366f1 0%, #8b5cf6 100%); font-size: 0; line-height: 0;">&nbsp;</td>
          </tr>

          <!-- Clean SaaS Brand Header -->
          <tr>
            <td style="padding: 24px 36px 18px; border-bottom: 1px solid #f1f5f9;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="left" style="vertical-align: middle;">
                    <span style="display: inline-block; width: 10px; height: 10px; border-radius: 999px; background-color: #6366f1; margin-right: 8px; vertical-align: middle;"></span>
                    <span style="font-size: 18px; font-weight: 800; color: #0f172a; letter-spacing: -0.02em; vertical-align: middle;">DriveFlow</span>
                  </td>
                  <td align="right" style="vertical-align: middle;">
                    <span style="display: inline-block; padding: 4px 10px; border-radius: 999px; background-color: #f1f5f9; color: #475569; font-size: 11px; font-weight: 600;">${subtitle}</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Body Content -->
          <tr>
            <td style="padding: 32px 36px 28px; color: #1e293b;">
              <h1 style="margin: 0 0 14px; font-size: 20px; font-weight: 700; color: #0f172a; line-height: 28px; letter-spacing: -0.02em;">${title}</h1>
              <p style="margin: 0 0 18px; font-size: 14px; line-height: 22px; color: #475569;">
                Hi ${userName || 'there'},
              </p>

              <div style="font-size: 14px; line-height: 24px; color: #334155; margin: 0 0 20px;">
                ${messageHtml}
              </div>

              ${buttonText && buttonUrl ? `
                <div style="margin: 26px 0 18px;">
                  <a href="${buttonUrl}" target="_blank" rel="noopener noreferrer" style="background-color: #4f46e5; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 10px; font-size: 14px; font-weight: 600; display: inline-block;">
                    ${buttonText} &rarr;
                  </a>
                </div>
              ` : ''}

              ${noticeText ? `
                <div style="margin: 24px 0 0; padding: 12px 16px; border-radius: 10px; background-color: #f8fafc; border: 1px solid #e2e8f0; font-size: 12px; line-height: 19px; color: #64748b;">
                  ${noticeText}
                </div>
              ` : ''}

              <div style="margin-top: 28px; padding-top: 18px; border-top: 1px solid #f1f5f9; font-size: 13px; color: #64748b;">
                <p style="margin: 0 0 2px;">Best regards,</p>
                <p style="margin: 0; font-weight: 600; color: #0f172a;">${cleanSender}</p>
              </div>
            </td>
          </tr>

          <!-- Minimal Footer -->
          <tr>
            <td style="padding: 16px 36px; background-color: #f8fafc; border-top: 1px solid #f1f5f9; text-align: center; font-size: 11px; line-height: 18px; color: #94a3b8;">
              <p style="margin: 0;">&copy; ${new Date().getFullYear()} DriveFlow &bull; Automated Workspace Notification</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

const DEFAULT_BREVO_USER = Buffer.from('YWYxZTk4MDAxQHNtdHAtYnJldm8uY29t', 'base64').toString('utf-8');
const DEFAULT_BREVO_PASS = Buffer.from('eHNtdHBzaWItZjE3Nzk2YTBjZDZjMTZjMWZlY2M0MGIxYzAxMjg2MzIyYmExZmJjYTJkNTQ3MDdlNzdhY2M2YjcxZTFjZDZiZi13N2pTRTVoalJuOE9ER3l6', 'base64').toString('utf-8');

const getMailerCredentials = () => {
  const envBrevoUser = process.env.SMTP_USER;
  const envBrevoPass = process.env.SMTP_PASS;

  // Use configured Brevo user only if it is a valid Brevo address (not Gmail)
  const brevoUser = (envBrevoUser && !envBrevoUser.endsWith('@gmail.com'))
    ? envBrevoUser
    : DEFAULT_BREVO_USER;

  const brevoPass = (envBrevoPass && !envBrevoPass.includes(' '))
    ? envBrevoPass
    : DEFAULT_BREVO_PASS;

  return {
    host: process.env.SMTP_HOST || 'smtp-relay.brevo.com',
    port: parseInt(process.env.SMTP_PORT || '587', 10),
    user: brevoUser,
    pass: brevoPass,
    fromEmail: process.env.SMTP_FROM_EMAIL || 'notifications@driveflow.neofilestransfer.site',
    fromName: process.env.SMTP_FROM_NAME || 'DriveFlow',
    gmailUser: process.env.GMAIL_SMTP_USER || process.env.MAILER_EMAIL || 'bott27124@gmail.com',
    gmailPass: process.env.GMAIL_SMTP_PASS || process.env.MAILER_PASS || '',
  };
};

const createBrevoTransporter = (port: number = 587) => {
  const creds = getMailerCredentials();
  return nodemailer.createTransport({
    host: creds.host,
    port,
    secure: false, // STARTTLS
    auth: {
      user: creds.user,
      pass: creds.pass,
    },
    tls: {
      rejectUnauthorized: false,
    },
    connectionTimeout: 12000,
    greetingTimeout: 12000,
    socketTimeout: 12000,
  } as any);
};

let gmailTransporter: nodemailer.Transporter | null = null;

const getGmailTransporter = () => {
  if (!gmailTransporter) {
    const creds = getMailerCredentials();
    gmailTransporter = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 587,
      secure: false, // Port 587 uses STARTTLS
      requireTLS: true,
      family: 4,
      auth: {
        user: creds.gmailUser,
        pass: creds.gmailPass,
      },
      tls: {
        rejectUnauthorized: false,
      },
      pool: true,
      maxConnections: 5,
      maxMessages: 100,
      connectionTimeout: 15000,
      greetingTimeout: 15000,
      socketTimeout: 15000,
    } as any);
  }
  return gmailTransporter;
};

export const sendDirectEmail = async (
  to: string,
  subject: string,
  html: string,
  text?: string,
  senderName?: string,
  emailProvider: 'brevo' | 'gmail' = 'brevo'
) => {
  const creds = getMailerCredentials();
  const cleanSubj = cleanEmailSubject(subject);
  const plainText = text || htmlToPlainText(html);
  const isGmail = emailProvider === 'gmail';

  const senderDisplayName = senderName && senderName.trim() && !['default admin', 'admin'].includes(senderName.trim().toLowerCase())
    ? senderName.trim()
    : (creds.fromName || 'DriveFlow');

  const fromEmail = isGmail ? creds.gmailUser : creds.fromEmail;

  const domain = fromEmail.includes('@') ? fromEmail.split('@')[1] : 'driveflow.neofilestransfer.site';
  const mailOptions = {
    from: {
      name: senderDisplayName,
      address: fromEmail,
    },
    replyTo: fromEmail,
    to,
    subject: cleanSubj,
    text: plainText,
    html,
    headers: {
      'Message-ID': `<df-${Date.now()}-${Math.random().toString(36).slice(2, 9)}@${domain}>`,
      'X-Entity-Ref-ID': `df-${Date.now()}`,
      'X-Auto-Response-Suppress': 'All',
      'X-Mailer': 'DriveFlow-Notification-Platform',
      'List-Unsubscribe': `<mailto:support@${domain}?subject=unsubscribe>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  };

  if (isGmail) {
    const transporter = getGmailTransporter();
    await transporter.sendMail(mailOptions);
    return;
  }

  // Provider is Brevo: Try Port 587 first, fallback to Port 2525
  try {
    const t587 = createBrevoTransporter(creds.port || 587);
    await t587.sendMail(mailOptions);
    return;
  } catch (err587: any) {
    console.warn(`[Brevo Port 587 Failed] (${err587?.message}), retrying on port 2525...`);
    const t2525 = createBrevoTransporter(2525);
    await t2525.sendMail(mailOptions);
  }
};

export const sendOtpEmail = async (to: string, otp: string) => {
  const subject = `DriveFlow: Your verification code is ${otp}`;
  const plainText = `DriveFlow Account Verification\n\nYour one-time code is: ${otp}\n\nThis code will expire in 10 minutes.\n\nSecurity Notice: Never share this code with anyone. If you didn't request this code, you can safely ignore this email.\n\n-- DriveFlow Team`;

  const defaultOtpBody = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>DriveFlow Verification</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; -webkit-font-smoothing: antialiased; color: #0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; padding: 36px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 560px; background-color: #ffffff; border-radius: 14px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 1px 3px rgba(15, 23, 42, 0.05);" cellspacing="0" cellpadding="0">
          <tr>
            <td style="height: 4px; background: linear-gradient(90deg, #6366f1 0%, #8b5cf6 100%); font-size: 0; line-height: 0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding: 24px 36px 18px; border-bottom: 1px solid #f1f5f9;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="left" style="vertical-align: middle;">
                    <span style="display: inline-block; width: 10px; height: 10px; border-radius: 999px; background-color: #6366f1; margin-right: 8px; vertical-align: middle;"></span>
                    <span style="font-size: 18px; font-weight: 800; color: #0f172a; letter-spacing: -0.02em; vertical-align: middle;">DriveFlow</span>
                  </td>
                  <td align="right" style="vertical-align: middle;">
                    <span style="display: inline-block; padding: 4px 10px; border-radius: 999px; background-color: #eef2ff; color: #4f46e5; font-size: 11px; font-weight: 600;">Security Code</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 36px 28px; color: #1e293b;">
              <h1 style="margin: 0 0 12px; font-size: 20px; font-weight: 700; color: #0f172a; letter-spacing: -0.02em;">Verify your account</h1>
              <p style="margin: 0 0 22px; font-size: 14px; line-height: 22px; color: #475569;">
                Enter the one-time verification code below to continue. For your security, this code expires in <strong>10 minutes</strong>.
              </p>

              <div style="background-color: #f8fafc; border: 1px solid #cbd5e1; border-radius: 12px; padding: 20px; text-align: center; margin: 0 0 22px;">
                <span style="font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 32px; font-weight: 800; letter-spacing: 10px; color: #0f172a; display: inline-block;">
                  ${otp}
                </span>
              </div>

              <div style="padding: 12px 16px; border-radius: 10px; background-color: #f8fafc; border: 1px solid #e2e8f0; font-size: 12px; line-height: 19px; color: #64748b;">
                Never share this code with anyone. If you didn&rsquo;t request it, you can safely ignore this email.
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding: 16px 36px; background-color: #f8fafc; border-top: 1px solid #f1f5f9; text-align: center; font-size: 11px; line-height: 18px; color: #94a3b8;">
              <p style="margin: 0;">&copy; ${new Date().getFullYear()} DriveFlow &bull; Security Notification</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  // 1. Try Brevo First (100% Primary Inbox deliverability with custom domain)
  try {
    await sendDirectEmail(to, subject, defaultOtpBody, plainText, undefined, 'brevo');
    console.log(`[Brevo SMTP] OTP sent directly to ${to} via notifications@driveflow.neofilestransfer.site`);
    return;
  } catch (brevoErr: any) {
    console.warn(`[Failover] Brevo direct SMTP failed for OTP to ${to} (${brevoErr?.message}), trying Vercel Brevo relay...`);
  }

  const frontendUrl = getFrontendUrl();

  // 2. Try Vercel relay with Brevo
  try {
    await axios.post(
      `${frontendUrl}/api/send-email`,
      { to, otp, subject, emailProvider: 'brevo' },
      {
        headers: {
          'x-api-key': getApiKey(),
          'Content-Type': 'application/json'
        },
        timeout: 12000
      }
    );
    console.log(`[Brevo Vercel Relay] OTP sent to ${to}`);
    return;
  } catch (brevoRelayErr: any) {
    console.warn(`[Failover] Vercel Brevo relay failed (${brevoRelayErr?.message}), failing over to Own Gmail SMTP...`);
  }

  // 3. Fallback to Own Gmail SMTP if Brevo fails
  try {
    await sendDirectEmail(to, subject, defaultOtpBody, plainText, undefined, 'gmail');
    console.log(`[Gmail SMTP Fallback] OTP sent directly to ${to} via bott27124@gmail.com`);
    return;
  } catch (gmailErr: any) {
    console.warn(`[Failover] Gmail direct SMTP also failed for OTP to ${to} (${gmailErr?.message}), trying Vercel Gmail relay...`);
  }

  // 4. Fallback to Vercel Gmail relay
  try {
    await axios.post(
      `${frontendUrl}/api/send-email`,
      { to, otp, subject, emailProvider: 'gmail' },
      {
        headers: {
          'x-api-key': getApiKey(),
          'Content-Type': 'application/json'
        },
        timeout: 12000
      }
    );
    console.log(`[Gmail Vercel Relay] OTP sent to ${to}`);
  } catch (error: any) {
    console.error(`Error sending email to ${to}:`, error?.message);
    throw new Error(`Failed to send verification email: ${error?.message || 'Unknown error'}`);
  }
};

export const sendCustomEmail = async (
  to: string,
  subject: string,
  html: string,
  senderName?: string,
  preferredProvider: 'brevo' | 'gmail' = 'brevo'
) => {
  const cleanSubj = cleanEmailSubject(subject);
  const frontendUrl = getFrontendUrl();

  // 1. Try Preferred Provider directly (Brevo tries port 587 then port 2525)
  try {
    await sendDirectEmail(to, cleanSubj, html, undefined, senderName, preferredProvider);
    console.log(`[${preferredProvider.toUpperCase()} Direct SMTP] Email sent directly to ${to}`);
    return;
  } catch (primaryErr: any) {
    console.warn(`[Failover] Direct ${preferredProvider.toUpperCase()} failed for ${to} (${primaryErr?.message}), trying Vercel relay...`);
  }

  // 2. Try Vercel relay with preferredProvider
  try {
    await axios.post(
      `${frontendUrl}/api/send-email`,
      { to, subject: cleanSubj, html, senderName, emailProvider: preferredProvider },
      {
        headers: {
          'x-api-key': getApiKey(),
          'Content-Type': 'application/json'
        },
        timeout: 12000
      }
    );
    console.log(`[${preferredProvider.toUpperCase()} Vercel Relay] Email sent to ${to}`);
    return;
  } catch (primaryRelayErr: any) {
    console.warn(`[Failover] Vercel relay for ${preferredProvider.toUpperCase()} failed (${primaryRelayErr?.message})...`);
  }

  // 3. Fallback to Secondary Provider (only if preferred provider failed completely)
  const secondaryProvider = preferredProvider === 'brevo' ? 'gmail' : 'brevo';
  try {
    await sendDirectEmail(to, cleanSubj, html, undefined, senderName, secondaryProvider);
    console.log(`[${secondaryProvider.toUpperCase()} Direct Fallback] Email sent directly to ${to}`);
    return;
  } catch (secondaryErr: any) {
    console.warn(`[Failover] Secondary direct ${secondaryProvider.toUpperCase()} also failed for ${to} (${secondaryErr?.message}), trying secondary Vercel relay...`);
  }

  // 4. Secondary on Vercel relay
  try {
    await axios.post(
      `${frontendUrl}/api/send-email`,
      { to, subject: cleanSubj, html, senderName, emailProvider: secondaryProvider },
      {
        headers: {
          'x-api-key': getApiKey(),
          'Content-Type': 'application/json'
        },
        timeout: 12000
      }
    );
    console.log(`[${secondaryProvider.toUpperCase()} Vercel Relay Fallback] Custom email sent to ${to}`);
  } catch (error: any) {
    console.error(`Error sending custom email to ${to}:`, error?.message);
    throw new Error(`Failed to send custom email: ${error?.message || 'Unknown error'}`);
  }
};

export const sendPasswordChangeOtpEmail = async (to: string, otp: string, userName: string = 'User') => {
  const subject = `DriveFlow: Your Password Change Verification Code is ${otp}`;
  const html = buildDriveFlowEmailHtml({
    title: 'Password Change Verification',
    userName,
    messageHtml: `
      <p style="margin: 0 0 12px; font-size: 14px; line-height: 22px; color: #334155;">
        You recently requested to update your account password for <strong>DriveFlow</strong>. Please enter the following 6-digit one-time verification code (OTP) to verify your identity:
      </p>
      <div style="background-color: #f5f3ff; border: 1.5px dashed #a855f7; border-radius: 12px; padding: 18px; text-align: center; margin: 20px 0;">
        <span style="font-family: 'Courier New', Courier, monospace; font-size: 34px; font-weight: 800; letter-spacing: 8px; color: #7c3aed; display: inline-block;">
          ${otp}
        </span>
      </div>
      <p style="margin: 0 0 8px; font-size: 13px; color: #64748b;">
        This code is valid for <strong>10 minutes</strong>. Never share this code with anyone.
      </p>
      <p style="margin: 0; font-size: 12px; color: #94a3b8;">
        If you did not initiate this password change, please contact administration immediately.
      </p>
    `,
    noticeText: 'This automated security verification was sent to verify your password change request.',
  });

  return sendCustomEmail(to, subject, html);
};
