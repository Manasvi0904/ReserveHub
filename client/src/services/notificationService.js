import apiClient from './apiClient.js';

export const listNotifications = async ({ page = 1, limit = 8, unreadOnly = false } = {}) => {
  const params = { page, limit };
  if (unreadOnly) {
    params.unreadOnly = true;
  }

  const { data } = await apiClient.get('/notifications', { params });
  return data;
};

export const getUnreadCount = async () => {
  const { data } = await apiClient.get('/notifications/unread-count');
  return data;
};

export const markNotificationAsRead = async (notificationId) => {
  const { data } = await apiClient.patch(`/notifications/${notificationId}/read`);
  return data;
};

export const markAllNotificationsAsRead = async () => {
  const { data } = await apiClient.patch('/notifications/read-all');
  return data;
};
