export const extractErrorMessage = (error, fallback = 'Something went wrong. Please try again.') => {
  const data = error?.response?.data;
  if (Array.isArray(data?.errors) && data.errors.length > 0) {
    const firstMsg = data.errors[0]?.message;
    if (firstMsg) {
      return firstMsg;
    }
  }

  if (typeof data?.message === 'string' && data.message.trim().length > 0) {
    return data.message;
  }

  if (error?.code === 'ERR_NETWORK') {
    return 'Unable to connect to the server. Please verify the API is running.';
  }

  return fallback;
};

export const extractFieldErrors = (error) => {
  const errors = error?.response?.data?.errors;
  if (!Array.isArray(errors)) {
    return {};
  }

  return errors.reduce((acc, item) => {
    if (item?.field && item?.message && !acc[item.field]) {
      acc[item.field] = item.message;
    }
    return acc;
  }, {});
};
