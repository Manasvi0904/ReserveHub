import express from 'express';
import { exportAdminBookingsCsv } from '../controllers/bookingController.js';
import { authorizeRoles, protect } from '../middleware/authMiddleware.js';
import { validateExportBookingsQuery } from '../validators/bookingValidator.js';

const router = express.Router();

router.use(protect, authorizeRoles('admin'));

// Register export route before any dynamic /:id route handlers.
router.get('/export', validateExportBookingsQuery, exportAdminBookingsCsv);

export default router;
