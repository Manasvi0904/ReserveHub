import apiClient from './apiClient.js';

export const getAdminAnalytics = async () => {
  const { data } = await apiClient.get('/admin/analytics');
  return data;
};
