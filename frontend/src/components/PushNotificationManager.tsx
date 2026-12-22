'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Capacitor } from '@capacitor/core';
import { PushNotifications, Token, ActionPerformed, PushNotificationSchema } from '@capacitor/push-notifications';
import api from '@/lib/api';
import { emitNotificationSync } from '@/lib/notificationState';
import { AppUpdateNotification } from '@/hooks/useAppUpdater';

export default function PushNotificationManager() {
  const router = useRouter();

  useEffect(() => {
    // Push notifications are ONLY initialized on native mobile platforms (Android/iOS)
    if (!Capacitor.isNativePlatform()) return;

    let isMounted = true;

    const getTargetUrlForRole = (requestedUrl?: string, notifId?: string) => {
      let role = '';
      try {
        role = localStorage.getItem('role') || '';
        if (!role) {
          const userStr = localStorage.getItem('user');
          if (userStr) role = JSON.parse(userStr).role || '';
        }
      } catch {}

      // If the logged-in account on this device is an admin, always open admin notifications
      if (role === 'admin') {
        return '/admin/notifications';
      }

      // Regular user destination
      return requestedUrl || (notifId ? `/user/notifications?id=${notifId}` : '/user/notifications');
    };

    // Listen for custom open-push-notification dispatched from MainActivity
    const handleOpenPushNotification = (e: Event) => {
      const customEvent = e as CustomEvent<{ url?: string; notificationId?: string }>;
      const detail = customEvent.detail;
      const targetUrl = getTargetUrlForRole(detail?.url, detail?.notificationId);

      // 1. Clear notifications from Android system status tray
      try {
        PushNotifications.removeAllDeliveredNotifications();
      } catch {}

      // 2. Mark notification as read in backend & decrement local badge
      if (detail?.notificationId) {
        api.put(`/notifications/${detail.notificationId}/read`).catch(() => {});
        emitNotificationSync({ type: 'decrement', delta: 1 });
      }

      // 3. Trigger refetch so notification list updates immediately
      emitNotificationSync({ type: 'refetch' });

      // 4. Navigate to destination
      try {
        router.push(targetUrl);
      } catch {
        window.location.href = targetUrl;
      }
    };
    window.addEventListener('open-push-notification', handleOpenPushNotification);

    const setupPushNotifications = async () => {
      try {
        // 1. Create High-Priority Notification Channel for Android
        try {
          await PushNotifications.createChannel({
            id: 'driveflow_announcements',
            name: 'DriveFlow Announcements',
            description: 'Receive important updates and announcements from DriveFlow',
            importance: 5, // High: Heads-up display with sound & vibration
            visibility: 1, // Public on lock screen
            sound: 'default',
            vibration: true,
            lights: true,
            lightColor: '#7c3aed',
          });
        } catch (channelErr) {
          console.warn('[Push] Channel creation skipped or unsupported:', channelErr);
        }

        // 2. Request User Permission
        let permStatus = await PushNotifications.checkPermissions();
        if (permStatus.receive === 'prompt' || permStatus.receive === 'prompt-with-rationale') {
          permStatus = await PushNotifications.requestPermissions();
        }

        if (permStatus.receive !== 'granted') {
          console.log('[Push] Notification permission not granted:', permStatus.receive);
          return;
        }

        // 3. Setup Listeners BEFORE calling register() to prevent race conditions
        await PushNotifications.addListener('registration', async (token: Token) => {
          if (!isMounted) return;
          console.log('[Push] FCM Registration Token received:', token.value?.substring(0, 15) + '...');

          try {
            const authToken = localStorage.getItem('token_user') || localStorage.getItem('token');
            const headers: Record<string, string> = {};
            if (authToken) {
              headers['Authorization'] = `Bearer ${authToken}`;
            }

            // Save device token to backend
            await api.post('/notifications/device-token', {
              token: token.value,
              platform: Capacitor.getPlatform(),
            }, { headers });

            localStorage.setItem('driveflow_fcm_token', token.value);
            console.log('[Push] Device token successfully registered with backend.');
          } catch (err: any) {
            console.warn('[Push] Failed to send device token to backend:', err?.message || err);
          }
        });

        await PushNotifications.addListener('registrationError', (error: any) => {
          console.error('[Push] FCM Registration Error:', error);
        });

        await PushNotifications.addListener(
          'pushNotificationReceived',
          async (notification: PushNotificationSchema) => {
            console.log('[Push] Notification received in foreground:', notification);
            // Instantly sync in-app bell and badges
            emitNotificationSync({ type: 'refetch' });

            // Show a heads-up status bar notification on Android even when app is open
            try {
              const cleanNotifText = (s: string) =>
                s
                  .replace(/```[a-zA-Z0-9_-]*\r?\n?|```/g, '')
                  .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
                  .replace(/^#{1,6}\s+/gm, '')
                  .replace(/^\s*[-*]\s+/gm, '• ')
                  .replace(/\*\*([^*]+)\*\*/g, '$1')
                  .replace(/\*([^*\n]+)\*/g, '$1')
                  .replace(/`([^`]+)`/g, '$1')
                  .replace(/\*\*|###|##/g, '')
                  .trim();

              await AppUpdateNotification.showAnnouncementNotification({
                title: cleanNotifText(notification.title || 'DriveFlow Announcement'),
                body: cleanNotifText(notification.body || ''),
                url: getTargetUrlForRole(notification.data?.url, notification.data?.notificationId),
                notificationId: notification.data?.notificationId || '',
              });
            } catch (err) {
              console.warn('[Push] Failed to show foreground notification:', err);
            }
          }
        );

        await PushNotifications.addListener(
          'pushNotificationActionPerformed',
          async (action: ActionPerformed) => {
            console.log('[Push] Notification tapped/actionPerformed:', action);
            const data = action.notification.data;
            const notifId = data?.notificationId;
            const targetUrl = getTargetUrlForRole(data?.url, notifId);

            // 1. Clear notification from Android system tray
            try {
              await PushNotifications.removeAllDeliveredNotifications();
            } catch {}

            // 2. Mark notification as read immediately in backend and decrement badge
            if (notifId) {
              try {
                await api.put(`/notifications/${notifId}/read`);
              } catch {}
              emitNotificationSync({ type: 'decrement', delta: 1 });
            }

            // 3. Navigate to notification screen
            try {
              router.push(targetUrl);
            } catch {
              window.location.href = targetUrl;
            }
          }
        );

        // 4. Register with Google FCM (fires the 'registration' listener above)
        await PushNotifications.register();
      } catch (err: any) {
        console.warn('[Push] Push notification setup error:', err?.message || err);
      }
    };

    setupPushNotifications();

    return () => {
      isMounted = false;
      window.removeEventListener('open-push-notification', handleOpenPushNotification);
      if (Capacitor.isNativePlatform()) {
        PushNotifications.removeAllListeners().catch(() => {});
      }
    };
  }, [router]);

  return null;
}
