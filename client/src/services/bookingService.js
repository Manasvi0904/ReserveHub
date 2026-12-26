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

const buildAdminBookingFilterParams = ({
  status,
  resourceId,
  userId,
  startDate,
  endDate,
} = {}) => {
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
  if (typeof startDate === 'string' && startDate.trim()) {
    params.startDate = startDate.trim();
  }
  if (typeof endDate === 'string' && endDate.trim()) {
    params.endDate = endDate.trim();
  }
  return params;
};

const parseCsvFilename = (contentDisposition) => {
  if (typeof contentDisposition !== 'string') {
    return 'reservehub-bookings.csv';
  }
  const match = /filename="?([a-zA-Z0-9._-]+)"?/i.exec(contentDisposition);
  return match?.[1] || 'reservehub-bookings.csv';
};

export const listAllBookings = async (filters = {}) => {
  const params = buildAdminBookingFilterParams(filters);
  const { data } = await apiClient.get('/bookings', { params });
  return data;
};

export const exportBookingsCsv = async (filters = {}) => {
  const params = buildAdminBookingFilterParams(filters);
  try {
    const response = await apiClient.get('/admin/bookings/export', {
      params,
      responseType: 'blob',
    });

    return {
      blob: response.data,
      filename: parseCsvFilename(response.headers?.['content-disposition']),
    };
  } catch (error) {
    if (error?.response?.data instanceof Blob) {
      try {
        const text = await error.response.data.text();
        error.response.data = JSON.parse(text);
      } catch {
        // Retain original error when response blob is not JSON.
      }
    }
    throw error;
  }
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
