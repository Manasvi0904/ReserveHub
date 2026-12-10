import express from 'express';
import {
  createResource,
  getResourceById,
  getResources,
  updateResource,
  updateResourceStatus,
} from '../controllers/resourceController.js';
import { authorizeRoles, protect } from '../middleware/authMiddleware.js';
import {
  validateCreateResource,
  validateListResourcesQuery,
  validateResourceIdParam,
  validateUpdateResource,
  validateUpdateResourceStatus,
} from '../validators/resourceValidator.js';

const router = express.Router();

router.use(protect);

router.get(
  '/',
  authorizeRoles('admin', 'faculty', 'club_head'),
  validateListResourcesQuery,
  getResources,
);
router.get(
  '/:id',
  authorizeRoles('admin', 'faculty', 'club_head'),
  validateResourceIdParam,
  getResourceById,
);
router.post('/', authorizeRoles('admin'), validateCreateResource, createResource);
router.patch(
  '/:id',
  authorizeRoles('admin'),
  validateResourceIdParam,
  validateUpdateResource,
  updateResource,
);
router.patch(
  '/:id/status',
  authorizeRoles('admin'),
  validateResourceIdParam,
  validateUpdateResourceStatus,
  updateResourceStatus,
);

export default router;
