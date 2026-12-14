import apiClient from './apiClient.js';

export const listResources = async ({ category, isActive } = {}) => {
  const params = {};
  if (category && category !== 'all') {
    params.category = category;
  }
  if (typeof isActive === 'boolean') {
    params.isActive = String(isActive);
  }

  const { data } = await apiClient.get('/resources', { params });
  return data;
};

export const getResourceById = async (resourceId) => {
  const { data } = await apiClient.get(`/resources/${resourceId}`);
  return data;
};

export const getResourceAvailability = async (resourceId, date) => {
  const { data } = await apiClient.get(`/resources/${resourceId}/availability`, {
    params: { date },
  });
  return data;
};

export const getResourceWeeklyAvailability = async (resourceId, date) => {
  const { data } = await apiClient.get(`/resources/${resourceId}/availability/week`, {
    params: { date },
  });
  return data;
};

export const getResourceAvailabilitySuggestions = async (
  resourceId,
  { date, startHour, durationHours },
) => {
  const { data } = await apiClient.get(`/resources/${resourceId}/availability/suggestions`, {
    params: { date, startHour, durationHours },
  });
  return data;
};

export const createResource = async ({ name, description, category, capacity, isActive }) => {
  const payload = {
    name,
    description,
    category,
    capacity,
    ...(typeof isActive === 'boolean' ? { isActive } : {}),
  };
  const { data } = await apiClient.post('/resources', payload);
  return data;
};

export const updateResource = async (resourceId, { name, description, category, capacity }) => {
  const payload = {
    ...(name !== undefined ? { name } : {}),
    ...(description !== undefined ? { description } : {}),
    ...(category !== undefined ? { category } : {}),
    ...(capacity !== undefined ? { capacity } : {}),
  };
  const { data } = await apiClient.patch(`/resources/${resourceId}`, payload);
  return data;
};

export const updateResourceStatus = async (resourceId, isActive) => {
  const { data } = await apiClient.patch(`/resources/${resourceId}/status`, { isActive });
  return data;
};
