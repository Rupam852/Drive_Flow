import express from 'express';
import { getUsers, approveUser, rejectUser, pendingUser, deleteUser, sendNotification, getPreferences, updatePreferences } from '../controllers/userController';
import { protect, admin } from '../middleware/authMiddleware';

const router = express.Router();

// Synced user & admin preferences (available to any logged-in user)
router.get('/preferences', protect, getPreferences);
router.put('/preferences', protect, updatePreferences);
router.patch('/preferences', protect, updatePreferences);

router.get('/', protect, admin, getUsers);
router.post('/notify', protect, admin, sendNotification);
router.put('/:id/approve', protect, admin, approveUser);
router.put('/:id/reject', protect, admin, rejectUser);
router.put('/:id/pending', protect, admin, pendingUser);
router.delete('/:id', protect, admin, deleteUser);

export default router;
