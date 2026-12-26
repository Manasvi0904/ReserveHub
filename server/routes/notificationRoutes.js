import express from 'express';
import {
  getMyNotifications,
  getMyUnreadCount,
  markAllRead,
  markOneRead,
} from '../controllers/notificationController.js';
import { protect } from '../middleware/authMiddleware.js';
import {
  validateListNotificationsQuery,
  validateNotificationIdParam,
} from '../validators/notificationValidator.js';

const router = express.Router();

router.use(protect);

router.get('/', validateListNotificationsQuery, getMyNotifications);
router.get('/unread-count', getMyUnreadCount);
router.patch('/read-all', markAllRead);
router.patch('/:id/read', validateNotificationIdParam, markOneRead);

export default router;
