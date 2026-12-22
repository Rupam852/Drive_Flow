import express from 'express';
import { getUsers, approveUser, rejectUser, pendingUser, suspendUser, toggleAiBlockUser, deleteUser, sendNotification, getPreferences, updatePreferences, getSessions, revokeSession, revokeOtherSessions } from '../controllers/userController';
import { protect, admin } from '../middleware/authMiddleware';

const router = express.Router();

// Synced user & admin preferences (available to any logged-in user)
router.get('/preferences', protect, getPreferences);
router.put('/preferences', protect, updatePreferences);
router.patch('/preferences', protect, updatePreferences);

// Logged-in device sessions (available to any logged-in user)
router.get('/sessions', protect, getSessions);
router.delete('/sessions', protect, revokeOtherSessions);
router.delete('/sessions/:sessionId', protect, revokeSession);

router.get('/', protect, admin, getUsers);
router.post('/notify', protect, admin, sendNotification);
router.put('/:id/approve', protect, admin, approveUser);
router.put('/:id/reject', protect, admin, rejectUser);
router.put('/:id/pending', protect, admin, pendingUser);
router.put('/:id/suspend', protect, admin, suspendUser);
router.put('/:id/ai-block', protect, admin, toggleAiBlockUser);
router.delete('/:id', protect, admin, deleteUser);

export default router;
