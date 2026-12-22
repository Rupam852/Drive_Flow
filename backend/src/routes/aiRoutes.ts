import express from 'express';
import {
  getAiConfig,
  updateAiConfig,
  testAiConnection,
  assistNotification,
  getAiChatStatus,
  clearAiChatHistory,
  toggleAiChatGlobal,
  chatWithDriveFlowAi,
} from '../controllers/aiController';
import { protect, admin } from '../middleware/authMiddleware';

const router = express.Router();

// DriveFlow AI Chat (User + Admin)
router.get('/chat/status', protect, getAiChatStatus);
router.post('/chat', protect, chatWithDriveFlowAi);
router.delete('/chat/history', protect, clearAiChatHistory);
router.put('/chat/toggle', protect, admin, toggleAiChatGlobal);

// Admin-protected AI Configuration and assistance endpoints
router.get('/config', protect, admin, getAiConfig);
router.put('/config', protect, admin, updateAiConfig);
router.post('/test', protect, admin, testAiConnection);
router.post('/assist', protect, admin, assistNotification);

export default router;
