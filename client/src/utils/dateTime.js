const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

const pad2 = (value) => String(value).padStart(2, '0');

export const getTodayIstDateString = (now = new Date()) => {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  return `${ist.getUTCFullYear()}-${pad2(ist.getUTCMonth() + 1)}-${pad2(ist.getUTCDate())}`;
};

export const shiftIstDateString = (dateStr, deltaDays) => {
  const [year, month, day] = dateStr.split('-').map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())}`;
};

export const getIstWeekStartString = (dateStr) => {
  const [year, month, day] = dateStr.split('-').map(Number);
  const anchor = new Date(Date.UTC(year, month - 1, day));
  const offsetFromMonday = (anchor.getUTCDay() + 6) % 7;
  return shiftIstDateString(dateStr, -offsetFromMonday);
};

export const formatIstDayHeader = (dateStr) => {
  const date = new Date(`${dateStr}T00:00:00+05:30`);
  if (Number.isNaN(date.getTime())) {
    return { weekday: '—', shortDate: dateStr };
  }

  const weekday = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
  }).format(date);

  const shortDate = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
  }).format(date);

  return { weekday, shortDate };
};

export const formatIstWeekRangeLabel = (weekStart, weekEnd) => {
  if (!weekStart || !weekEnd) {
    return '—';
  }
  return `${formatIstDate(`${weekStart}T00:00:00+05:30`)} – ${formatIstDate(`${weekEnd}T00:00:00+05:30`)} (IST)`;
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

export const formatRelativeTime = (isoValue, nowMs = Date.now()) => {
  if (!isoValue) {
    return '—';
  }
  const timestamp = new Date(isoValue).getTime();
  if (!Number.isFinite(timestamp)) {
    return '—';
  }

  const diffSeconds = Math.max(0, Math.floor((nowMs - timestamp) / 1000));
  if (diffSeconds < 60) {
    return 'Just now';
  }

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return `${diffMinutes}m ago`;
  }

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `${diffHours}h ago`;
  }

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) {
    return 'Yesterday';
  }
  if (diffDays < 7) {
    return `${diffDays}d ago`;
  }

  return formatIstDate(isoValue);
};
