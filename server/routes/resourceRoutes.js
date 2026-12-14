import express from 'express';
import {
  getResourceAvailability,
  getResourceAvailabilitySuggestions,
  getResourceWeeklyAvailability,
} from '../controllers/bookingController.js';
import {
  createResource,
  getResourceById,
  getResources,
  updateResource,
  updateResourceStatus,
} from '../controllers/resourceController.js';
import { authorizeRoles, protect } from '../middleware/authMiddleware.js';
import {
  validateAvailabilityQuery,
  validateSuggestionsQuery,
  validateWeeklyAvailabilityQuery,
} from '../validators/bookingValidator.js';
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
  '/:id/availability',
  authorizeRoles('admin', 'faculty', 'club_head'),
  validateResourceIdParam,
  validateAvailabilityQuery,
  getResourceAvailability,
);
router.get(
  '/:id/availability/week',
  authorizeRoles('admin', 'faculty', 'club_head'),
  validateResourceIdParam,
  validateWeeklyAvailabilityQuery,
  getResourceWeeklyAvailability,
);
router.get(
  '/:id/availability/suggestions',
  authorizeRoles('admin', 'faculty', 'club_head'),
  validateResourceIdParam,
  validateSuggestionsQuery,
  getResourceAvailabilitySuggestions,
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
