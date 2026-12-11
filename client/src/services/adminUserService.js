import apiClient from './apiClient.js';

export const listManagedUsers = async ({ approvalStatus, role } = {}) => {
  const params = {};
  if (approvalStatus && approvalStatus !== 'all') {
    params.approvalStatus = approvalStatus;
  }
  if (role && role !== 'all') {
    params.role = role;
  }

  const { data } = await apiClient.get('/admin/users', { params });
  return data;
};

export const getManagedUserById = async (userId) => {
  const { data } = await apiClient.get(`/admin/users/${userId}`);
  return data;
};

export const approveUser = async (userId) => {
  // Backend strictly rejects non-empty JSON bodies on /approve
  const { data } = await apiClient.patch(`/admin/users/${userId}/approve`);
  return data;
};

export const rejectUser = async (userId, rejectionReason) => {
  const trimmedReason =
    typeof rejectionReason === 'string' ? rejectionReason.trim() : '';
  const payload = trimmedReason ? { rejectionReason: trimmedReason } : undefined;
  const { data } = await apiClient.patch(`/admin/users/${userId}/reject`, payload);
  return data;
};
