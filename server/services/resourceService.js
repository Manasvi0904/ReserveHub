import Resource from '../models/Resource.js';
import AppError from '../utils/AppError.js';

export const formatResource = (resource) => ({
  id: resource._id.toString(),
  name: resource.name,
  description: resource.description,
  category: resource.category,
  capacity: resource.capacity,
  isActive: resource.isActive,
  createdAt: resource.createdAt,
  updatedAt: resource.updatedAt,
});

export const listResources = async ({ filters = {}, isAdmin = false } = {}) => {
  const query = {
    ...(filters.category ? { category: filters.category } : {}),
  };

  if (!isAdmin) {
    query.isActive = true;
  } else if (filters.isActive !== undefined) {
    query.isActive = filters.isActive;
  }

  const resources = await Resource.find(query).sort({ name: 1, createdAt: -1 }).lean();
  return resources.map(formatResource);
};

export const getResourceById = async ({ resourceId, isAdmin = false }) => {
  const query = isAdmin ? { _id: resourceId } : { _id: resourceId, isActive: true };
  const resource = await Resource.findOne(query).lean();

  if (!resource) {
    throw new AppError('Resource not found', 404);
  }

  return formatResource(resource);
};

export const createResource = async (data) => {
  const payload = {
    name: data.name,
    description: data.description,
    category: data.category,
    capacity: data.capacity,
    ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
  };

  const resource = await Resource.create(payload);
  return formatResource(resource);
};

export const updateResource = async (resourceId, updates) => {
  const safeUpdates = {
    ...(updates.name !== undefined ? { name: updates.name } : {}),
    ...(updates.description !== undefined ? { description: updates.description } : {}),
    ...(updates.category !== undefined ? { category: updates.category } : {}),
    ...(updates.capacity !== undefined ? { capacity: updates.capacity } : {}),
  };

  const resource = await Resource.findByIdAndUpdate(
    resourceId,
    { $set: safeUpdates },
    {
      returnDocument: 'after',
      runValidators: true,
    },
  ).lean();

  if (!resource) {
    throw new AppError('Resource not found', 404);
  }

  return formatResource(resource);
};

export const updateResourceStatus = async (resourceId, isActive) => {
  const resource = await Resource.findByIdAndUpdate(
    resourceId,
    { $set: { isActive } },
    {
      returnDocument: 'after',
      runValidators: true,
    },
  ).lean();

  if (!resource) {
    throw new AppError('Resource not found', 404);
  }

  return {
    resource: formatResource(resource),
    message: isActive
      ? 'Resource activated successfully'
      : 'Resource deactivated successfully',
  };
};
