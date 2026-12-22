import { Request, Response } from 'express';
import { User } from '../models/User';
import { DeviceSession } from '../models/DeviceSession';
import { AuthRequest } from '../middleware/authMiddleware';
import { getInactivityTimeoutMs } from '../utils/deviceSession';
import { getFrontendUrl } from '../utils/frontendUrl';
import { sendCustomEmail, buildDriveFlowEmailHtml, cleanEmailSubject } from '../utils/mailer';
import { logActivity } from '../utils/logger';

// @desc    Get all users (Admin only)
// @route   GET /api/users
// @access  Private/Admin
export const getUsers = async (req: Request, res: Response) => {
  try {
    const users = await User.find({ isEmailVerified: true }).select('-passwordHash');
    res.json(users);
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc    Approve user
// @route   PUT /api/users/:id/approve
// @access  Private/Admin
export const approveUser = async (req: Request, res: Response) => {
  try {
    const user = await User.findById(req.params.id);
    if (user) {
      user.status = 'approved';
      const updatedUser = await user.save();

      // Dispatch welcome activation email asynchronously
      (async () => {
        try {
          const frontendUrl = getFrontendUrl(req);
          const approvedHtml = buildDriveFlowEmailHtml({
            title: 'Account Approved',
            userName: user.name,
            messageHtml: `
              <p style="margin: 0 0 12px; font-size: 15px; color: #1e293b;">
                Great news! Your <strong>DriveFlow</strong> account registration has been reviewed and approved by the administration.
              </p>
              <div style="background-color: #ecfdf5; border-left: 4px solid #10b981; padding: 14px 16px; margin: 16px 0; border-radius: 8px;">
                <p style="font-size: 14px; color: #065f46; margin: 0; font-weight: 700;">Account Status: Approved &amp; Active</p>
                <p style="font-size: 13px; color: #047857; margin: 4px 0 0 0;">You now have full access to store, organize, and access your files securely.</p>
              </div>
              <p style="margin: 12px 0 0; font-size: 14px; color: #475569;">
                You can log in anytime using your registered email and password.
              </p>
            `,
            buttonText: 'Log In to Workspace',
            buttonUrl: `${frontendUrl}/login`,
            noticeText: 'If you have any questions, you can reach out to administrator support.',
          });
          await sendCustomEmail(user.email, 'DriveFlow: Account approved', approvedHtml);
        } catch (err) {
          console.error(`Failed to send approval welcome email to ${user.email}:`, err);
        }
      })();

      res.json({ message: 'User approved successfully', user: updatedUser });
    } else {
      res.status(404).json({ message: 'User not found' });
    }
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc    Reject user
// @route   PUT /api/users/:id/reject
// @access  Private/Admin
export const rejectUser = async (req: Request, res: Response) => {
  try {
    const user = await User.findById(req.params.id);
    if (user) {
      user.status = 'rejected';
      const updatedUser = await user.save();

      // Dispatch rejection notice email asynchronously
      (async () => {
        try {
          const rejectedHtml = buildDriveFlowEmailHtml({
            title: 'Account Registration Update',
            userName: user.name,
            messageHtml: `
              <p style="margin: 0 0 12px; font-size: 15px; color: #1e293b;">
                Thank you for your interest in <strong>DriveFlow</strong>. After review by our administrative team, your registration request has been declined at this time.
              </p>
              <div style="background-color: #fef2f2; border-left: 4px solid #ef4444; padding: 14px 16px; margin: 16px 0; border-radius: 8px;">
                <p style="font-size: 14px; color: #991b1b; margin: 0; font-weight: 700;">Status: Registration Declined</p>
                <p style="font-size: 13px; color: #b91c1c; margin: 4px 0 0 0;">If you believe this decision was made in error, please contact administrator support.</p>
              </div>
            `,
            buttonText: 'Contact Administrator Support',
            buttonUrl: `mailto:${process.env.ADMIN_EMAIL || process.env.ADMIN_NOTIFICATION_EMAIL || process.env.SMTP_FROM_EMAIL || 'support@example.com'}?subject=Registration%20Inquiry`,
            noticeText: 'This automated notification was sent from DriveFlow Administration.',
          });
          await sendCustomEmail(user.email, 'DriveFlow: Account registration update', rejectedHtml);
        } catch (err) {
          console.error(`Failed to send rejection email to ${user.email}:`, err);
        }
      })();

      res.json({ message: 'User rejected successfully', user: updatedUser });
    } else {
      res.status(404).json({ message: 'User not found' });
    }
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc    Set user as pending
// @route   PUT /api/users/:id/pending
// @access  Private/Admin
export const pendingUser = async (req: Request, res: Response) => {
  try {
    const user = await User.findById(req.params.id);
    if (user) {
      user.status = 'pending';
      const updatedUser = await user.save();
      res.json({ message: 'User moved to pending successfully', user: updatedUser });
    } else {
      res.status(404).json({ message: 'User not found' });
    }
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc    Suspend user
// @route   PUT /api/users/:id/suspend
// @access  Private/Admin
export const suspendUser = async (req: Request, res: Response) => {
  try {
    const user = await User.findById(req.params.id);
    if (user) {
      if (user.role === 'admin') {
        res.status(400).json({ message: 'Cannot suspend admin user' });
        return;
      }
      user.status = 'suspended';
      const updatedUser = await user.save();
      res.json({ message: 'User suspended successfully', user: updatedUser });
    } else {
      res.status(404).json({ message: 'User not found' });
    }
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc    Delete user
// @route   DELETE /api/users/:id
// @access  Private/Admin
export const deleteUser = async (req: Request, res: Response) => {
  try {
    const user = await User.findById(req.params.id);
    if (user) {
      // Prevent deleting self (admin)
      if (user.role === 'admin') {
        res.status(400).json({ message: 'Cannot delete admin user' });
        return;
      }
      await User.findByIdAndDelete(req.params.id);
      res.json({ message: 'User deleted successfully' });
    } else {
      res.status(404).json({ message: 'User not found' });
    }
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc    Toggle AI Chat block for a specific user (Admin only)
// @route   PUT /api/users/:id/ai-block
// @access  Private/Admin
export const toggleAiBlockUser = async (req: Request, res: Response) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      res.status(404).json({ message: 'User not found' });
      return;
    }
    if (user.role === 'admin') {
      res.status(400).json({ message: 'Cannot block an admin account' });
      return;
    }
    user.aiChatBlocked = typeof req.body?.blocked === 'boolean' ? req.body.blocked : !user.aiChatBlocked;
    const updatedUser = await user.save();
    res.json({
      message: updatedUser.aiChatBlocked ? 'User blocked from DriveFlow AI' : 'User unblocked from DriveFlow AI',
      user: updatedUser,
    });
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc    Send email notification to single user, selected users, or broadcast to all (Admin only)
// @route   POST /api/users/notify
// @access  Private/Admin
export const sendNotification = async (req: Request, res: Response) => {
  try {
    const { recipientType, userId, userIds, subject, message, link } = req.body;

    if (!subject || !subject.trim() || !message || !message.trim()) {
      res.status(400).json({ message: 'Subject and message body are required.' });
      return;
    }

    let recipients: Array<{ email: string; name?: string }> = [];

    if (recipientType === 'all') {
      const users = await User.find({
        $or: [{ isEmailVerified: true }, { status: 'approved' }]
      }).select('email name');
      recipients = users
        .filter(u => u.email && u.email.includes('@'))
        .map(u => ({ email: u.email, name: u.name }));
    } else if (recipientType === 'single' && userId) {
      const user = await User.findById(userId).select('email name');
      if (!user) {
        res.status(404).json({ message: 'Target user not found.' });
        return;
      }
      recipients = [{ email: user.email, name: user.name }];
    } else if (recipientType === 'selected' && Array.isArray(userIds) && userIds.length > 0) {
      const users = await User.find({ _id: { $in: userIds } }).select('email name');
      recipients = users
        .filter(u => u.email && u.email.includes('@'))
        .map(u => ({ email: u.email, name: u.name }));
    } else {
      res.status(400).json({ message: 'Please select valid recipients for this notification.' });
      return;
    }

    if (recipients.length === 0) {
      res.status(400).json({ message: 'No valid recipient email addresses found.' });
      return;
    }

    const sanitizedSubject = cleanEmailSubject(subject.trim());
    const cleanMessage = message.trim();
    const cleanLink = link && typeof link === 'string' && link.trim().startsWith('http') ? link.trim() : null;
    const frontendUrl = getFrontendUrl(req);

    // Route direct APK downloads through official web app to prevent spam/phishing flags
    let buttonUrl: string | undefined = undefined;
    let buttonText: string | undefined = undefined;

    if (cleanLink) {
      const isDirectBinary = cleanLink.toLowerCase().includes('.apk') || cleanLink.toLowerCase().includes('pages.dev');
      if (isDirectBinary) {
        buttonUrl = `${frontendUrl}/user/notifications`;
        buttonText = 'Open App to Update';
      } else {
        buttonUrl = cleanLink;
      }
      buttonText = buttonText || 'View Details';
    }

    const escapedBody = cleanMessage
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\n/g, '<br/>');

    let sentCount = 0;
    const failedEmails: string[] = [];
    const failedDetails: Array<{ email: string; name?: string; reason: string }> = [];

    // Send emails in concurrent chunks of 5 using SMTP pool for ultra-fast throughput
    const CHUNK_SIZE = 5;
    for (let i = 0; i < recipients.length; i += CHUNK_SIZE) {
      const chunk = recipients.slice(i, i + CHUNK_SIZE);
      await Promise.all(
        chunk.map(async (r) => {
          try {
            const senderName = (req.body.senderName && typeof req.body.senderName === 'string' && req.body.senderName.trim()) || '';
            const html = buildDriveFlowEmailHtml({
              title: sanitizedSubject,
              userName: r.name || 'User',
              messageHtml: `<div style="font-size: 14px; line-height: 22px; color: #334155;">${escapedBody}</div>`,
              buttonText,
              buttonUrl,
              noticeText: 'This automated notification was sent to your registered account.',
              senderName,
            });
            await sendCustomEmail(r.email, sanitizedSubject, html, senderName);
            sentCount++;
          } catch (err: any) {
            const reason = err?.message || 'SMTP delivery rejected or connection timeout';
            console.error(`Failed sending notification email to ${r.email}:`, reason);
            failedEmails.push(r.email);
            failedDetails.push({ email: r.email, name: r.name, reason });
          }
        })
      );
    }

    try {
      await logActivity(
        (req as any).user?._id,
        'admin_notification_sent',
        `Dispatched email notification "${sanitizedSubject}" to ${sentCount}/${recipients.length} recipients (${recipientType})`
      );
    } catch (logErr) {
      console.warn('Could not log admin notification activity:', logErr);
    }

    const isAllSuccessful = sentCount === recipients.length;
    res.json({
      success: isAllSuccessful,
      sentCount,
      totalRecipients: recipients.length,
      failedCount: failedEmails.length,
      failedEmails: failedEmails.length > 0 ? failedEmails : undefined,
      failedDetails: failedDetails.length > 0 ? failedDetails : undefined,
      recipientType,
      subject: sanitizedSubject,
      message: isAllSuccessful
        ? `All ${sentCount} recipient(s) received the notification email successfully.`
        : `Notification delivered to ${sentCount}/${recipients.length} recipients. ${failedEmails.length} failed.`
    });

  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

const normalizePreferences = (prefs?: {
  floatingDockEnabled?: boolean;
  keepLoggedIn?: boolean;
  glassThemeEnabled?: boolean;
}) => ({
  floatingDockEnabled: prefs?.floatingDockEnabled ?? false,
  keepLoggedIn: prefs?.keepLoggedIn ?? false,
  glassThemeEnabled: prefs?.glassThemeEnabled ?? false,
});

// @desc  Get current user's synced UI/session preferences
// @route GET /api/users/preferences
export const getPreferences = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?._id;
    if (!userId) {
      res.status(401).json({ message: 'Not authorized' });
      return;
    }
    const user = await User.findById(userId).select('preferences').lean();
    if (!user) {
      res.status(404).json({ message: 'User not found' });
      return;
    }
    res.json(normalizePreferences(user.preferences));
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc  Atomically update one or more UI/session preferences (conflict-free Web & App sync)
// @route PATCH /api/users/preferences
export const updatePreferences = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?._id;
    if (!userId) {
      res.status(401).json({ message: 'Not authorized' });
      return;
    }

    const allowedKeys = ['floatingDockEnabled', 'keepLoggedIn', 'glassThemeEnabled'] as const;
    const setFields: Record<string, boolean> = {};

    for (const key of allowedKeys) {
      if (typeof req.body?.[key] === 'boolean') {
        setFields[`preferences.${key}`] = req.body[key];
      }
    }

    if (Object.keys(setFields).length === 0) {
      res.status(400).json({ message: 'No valid boolean preference fields provided' });
      return;
    }

    const updated = await User.findByIdAndUpdate(
      userId,
      { $set: setFields },
      { new: true, select: 'preferences' }
    ).lean();

    if (!updated) {
      res.status(404).json({ message: 'User not found' });
      return;
    }

    res.json(normalizePreferences(updated.preferences));
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc    List active logged-in devices/sessions for the authenticated user
// @route   GET /api/users/sessions
// @access  Private
export const getSessions = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?._id;
    if (!userId) {
      res.status(401).json({ message: 'Not authorized' });
      return;
    }

    const keepLoggedIn = Boolean(req.user?.preferences?.keepLoggedIn);

    // If Stay Logged In is OFF, purge expired inactive website sessions (Android App sessions never auto-expire)
    if (!keepLoggedIn) {
      const cutoff = new Date(Date.now() - getInactivityTimeoutMs(req.user?.role));
      await DeviceSession.deleteMany({
        userId,
        platform: 'web',
        lastActiveAt: { $lt: cutoff },
      }).catch(() => {});
    }

    const sessions = await DeviceSession.find({ userId })
      .sort({ lastActiveAt: -1 })
      .lean();

    res.json({
      keepLoggedIn,
      currentSessionId: req.sessionId || null,
      sessions: sessions.map((s) => ({
        id: s._id.toString(),
        deviceId: s.deviceId,
        deviceName: s.deviceName,
        platform: s.platform,
        browser: s.browser || '',
        os: s.os || '',
        ipAddress: s.ipAddress || '',
        lastActiveAt: s.lastActiveAt,
        createdAt: s.createdAt,
        isCurrent: Boolean(req.sessionId && s._id.toString() === req.sessionId),
      })),
    });
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc    Logout a specific device session (Website or Android App)
// @route   DELETE /api/users/sessions/:sessionId
// @access  Private
export const revokeSession = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?._id;
    if (!userId) {
      res.status(401).json({ message: 'Not authorized' });
      return;
    }

    const { sessionId } = req.params;
    const deleted = await DeviceSession.findOneAndDelete({
      _id: sessionId,
      userId,
    });

    if (!deleted) {
      res.status(404).json({ message: 'Device session not found' });
      return;
    }

    res.json({
      message: `${deleted.deviceName} logged out successfully`,
      loggedOutCurrent: Boolean(req.sessionId && deleted._id.toString() === req.sessionId),
    });
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc    Logout all other device sessions except the current one
// @route   DELETE /api/users/sessions
// @access  Private
export const revokeOtherSessions = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?._id;
    if (!userId) {
      res.status(401).json({ message: 'Not authorized' });
      return;
    }

    const filter: any = { userId };
    if (req.sessionId) {
      filter._id = { $ne: req.sessionId };
    }

    const result = await DeviceSession.deleteMany(filter);
    res.json({
      message: `Logged out ${result.deletedCount || 0} other device(s)`,
      deletedCount: result.deletedCount || 0,
    });
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

