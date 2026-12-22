"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const userController_1 = require("../controllers/userController");
const authMiddleware_1 = require("../middleware/authMiddleware");
const router = express_1.default.Router();
// Synced user & admin preferences (available to any logged-in user)
router.get('/preferences', authMiddleware_1.protect, userController_1.getPreferences);
router.put('/preferences', authMiddleware_1.protect, userController_1.updatePreferences);
router.patch('/preferences', authMiddleware_1.protect, userController_1.updatePreferences);
// Logged-in device sessions (available to any logged-in user)
router.get('/sessions', authMiddleware_1.protect, userController_1.getSessions);
router.delete('/sessions', authMiddleware_1.protect, userController_1.revokeOtherSessions);
router.delete('/sessions/:sessionId', authMiddleware_1.protect, userController_1.revokeSession);
router.get('/', authMiddleware_1.protect, authMiddleware_1.admin, userController_1.getUsers);
router.post('/notify', authMiddleware_1.protect, authMiddleware_1.admin, userController_1.sendNotification);
router.put('/:id/approve', authMiddleware_1.protect, authMiddleware_1.admin, userController_1.approveUser);
router.put('/:id/reject', authMiddleware_1.protect, authMiddleware_1.admin, userController_1.rejectUser);
router.put('/:id/pending', authMiddleware_1.protect, authMiddleware_1.admin, userController_1.pendingUser);
router.put('/:id/suspend', authMiddleware_1.protect, authMiddleware_1.admin, userController_1.suspendUser);
router.put('/:id/ai-block', authMiddleware_1.protect, authMiddleware_1.admin, userController_1.toggleAiBlockUser);
router.delete('/:id', authMiddleware_1.protect, authMiddleware_1.admin, userController_1.deleteUser);
exports.default = router;
//# sourceMappingURL=userRoutes.js.map