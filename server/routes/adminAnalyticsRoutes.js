import express from 'express';
import { getAnalytics } from '../controllers/adminAnalyticsController.js';
import { authorizeRoles, protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect, authorizeRoles('admin'));

router.get('/', getAnalytics);

export default router;
