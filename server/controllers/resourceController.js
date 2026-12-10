import {
  createResource as createResourceRecord,
  getResourceById as findResourceById,
  listResources,
  updateResource as updateResourceRecord,
  updateResourceStatus as changeResourceStatus,
} from '../services/resourceService.js';

export const getResources = async (req, res, next) => {
  try {
    const resources = await listResources({
      filters: req.validatedQuery,
      isAdmin: req.user.role === 'admin',
    });

    res.status(200).json({
      success: true,
      count: resources.length,
      resources,
    });
  } catch (error) {
    next(error);
  }
};

export const getResourceById = async (req, res, next) => {
  try {
    const resource = await findResourceById({
      resourceId: req.params.id,
      isAdmin: req.user.role === 'admin',
    });

    res.status(200).json({
      success: true,
      resource,
    });
  } catch (error) {
    next(error);
  }
};

export const createResource = async (req, res, next) => {
  try {
    const resource = await createResourceRecord(req.validatedBody);

    res.status(201).json({
      success: true,
      message: 'Resource created successfully',
      resource,
    });
  } catch (error) {
    next(error);
  }
};

export const updateResource = async (req, res, next) => {
  try {
    const resource = await updateResourceRecord(req.params.id, req.validatedBody);

    res.status(200).json({
      success: true,
      message: 'Resource updated successfully',
      resource,
    });
  } catch (error) {
    next(error);
  }
};

export const updateResourceStatus = async (req, res, next) => {
  try {
    const { resource, message } = await changeResourceStatus(
      req.params.id,
      req.validatedBody.isActive,
    );

    res.status(200).json({
      success: true,
      message,
      resource,
    });
  } catch (error) {
    next(error);
  }
};
