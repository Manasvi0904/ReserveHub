const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

const pad2 = (value) => String(value).padStart(2, '0');

export const getTodayIstDateString = (now = new Date()) => {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  return `${ist.getUTCFullYear()}-${pad2(ist.getUTCMonth() + 1)}-${pad2(ist.getUTCDate())}`;
};

export const formatIstDate = (isoValue) => {
  if (!isoValue) {
    return '—';
  }
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }

  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
};

const IST_TIME_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export const formatIstTime = (isoValue) => {
  if (!isoValue) {
    return '—';
  }
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return IST_TIME_FORMATTER.format(date);
};

export const formatIstTimeSlot = (startIso, endIso) => {
  if (!startIso || !endIso) {
    return '—';
  }

  const start = new Date(startIso);
  const end = new Date(endIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return '—';
  }

  return `${IST_TIME_FORMATTER.format(start)} - ${IST_TIME_FORMATTER.format(end)} IST`;
};

export const isBookingCancellable = (booking) => {
  if (!booking) {
    return false;
  }

  const eligibleStatus = booking.status === 'pending' || booking.status === 'approved';
  if (!eligibleStatus) {
    return false;
  }

  const startMs = new Date(booking.startTime).getTime();
  return Number.isFinite(startMs) && startMs > Date.now();
};
