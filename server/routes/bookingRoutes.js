import express from 'express';
import {
  approveBooking,
  cancelBooking,
  createBooking,
  getAllBookings,
  getBookingById,
  getMyBookings,
  rejectBooking,
} from '../controllers/bookingController.js';
import { authorizeRoles, protect } from '../middleware/authMiddleware.js';
import {
  validateBookingIdParam,
  validateCancelBooking,
  validateCreateBooking,
  validateListAllBookingsQuery,
  validateListMyBookingsQuery,
  validateReviewBooking,
} from '../validators/bookingValidator.js';

const router = express.Router();

router.use(protect);

router.post('/', authorizeRoles('faculty', 'club_head'), validateCreateBooking, createBooking);
router.get(
  '/my',
  authorizeRoles('faculty', 'club_head', 'admin'),
  validateListMyBookingsQuery,
  getMyBookings,
);
router.get('/', authorizeRoles('admin'), validateListAllBookingsQuery, getAllBookings);
router.get(
  '/:id',
  authorizeRoles('faculty', 'club_head', 'admin'),
  validateBookingIdParam,
  getBookingById,
);
router.patch(
  '/:id/approve',
  authorizeRoles('admin'),
  validateBookingIdParam,
  validateReviewBooking,
  approveBooking,
);
router.patch(
  '/:id/reject',
  authorizeRoles('admin'),
  validateBookingIdParam,
  validateReviewBooking,
  rejectBooking,
);
router.patch(
  '/:id/cancel',
  authorizeRoles('faculty', 'club_head', 'admin'),
  validateBookingIdParam,
  validateCancelBooking,
  cancelBooking,
);

export default router;
