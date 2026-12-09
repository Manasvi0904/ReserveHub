import express from 'express';
import {
  approveUser,
  getUserById,
  getUsers,
  rejectUser,
} from '../controllers/adminUserController.js';
import { authorizeRoles, protect } from '../middleware/authMiddleware.js';
import {
  validateApproveUser,
  validateListUsersQuery,
  validateRejectUser,
  validateUserIdParam,
} from '../validators/adminUserValidator.js';

const router = express.Router();

router.use(protect, authorizeRoles('admin'));

router.get('/', validateListUsersQuery, getUsers);
router.get('/:id', validateUserIdParam, getUserById);
router.patch('/:id/approve', validateUserIdParam, validateApproveUser, approveUser);
router.patch('/:id/reject', validateUserIdParam, validateRejectUser, rejectUser);

export default router;
