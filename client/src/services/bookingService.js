import apiClient from './apiClient.js';

export const createBooking = async ({ resourceId, startTime, endTime, purpose }) => {
  const { data } = await apiClient.post('/bookings', {
    resourceId,
    startTime,
    endTime,
    purpose,
  });
  return data;
};

export const listMyBookings = async ({ status } = {}) => {
  const params = {};
  if (status && status !== 'all') {
    params.status = status;
  }

  const { data } = await apiClient.get('/bookings/my', { params });
  return data;
};

export const listAllBookings = async ({ status, resourceId, userId } = {}) => {
  const params = {};
  if (status && status !== 'all') {
    params.status = status;
  }
  if (resourceId && resourceId !== 'all') {
    params.resourceId = resourceId;
  }
  if (userId && userId !== 'all') {
    params.userId = userId;
  }

  const { data } = await apiClient.get('/bookings', { params });
  return data;
};

export const getBookingById = async (bookingId) => {
  const { data } = await apiClient.get(`/bookings/${bookingId}`);
  return data;
};

export const approveBooking = async (bookingId, adminNote) => {
  const trimmedNote = typeof adminNote === 'string' ? adminNote.trim() : '';
  const payload = trimmedNote ? { adminNote: trimmedNote } : undefined;
  const { data } = await apiClient.patch(`/bookings/${bookingId}/approve`, payload);
  return data;
};

export const rejectBooking = async (bookingId, adminNote) => {
  const trimmedNote = typeof adminNote === 'string' ? adminNote.trim() : '';
  const payload = trimmedNote ? { adminNote: trimmedNote } : undefined;
  const { data } = await apiClient.patch(`/bookings/${bookingId}/reject`, payload);
  return data;
};

export const cancelBooking = async (bookingId) => {
  const { data } = await apiClient.patch(`/bookings/${bookingId}/cancel`);
  return data;
};
