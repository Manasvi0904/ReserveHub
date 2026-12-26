import AppError from './AppError.js';

export const BOOKING_TIMEZONE = 'Asia/Kolkata';
export const OPERATING_START_HOUR = 8;
export const OPERATING_END_HOUR = 20;
export const MAX_BOOKING_HOURS = 8;

const IST_OFFSET_MINUTES = 5 * 60 + 30;
const IST_OFFSET_MS = IST_OFFSET_MINUTES * 60 * 1000;
export const ONE_HOUR_MS = 60 * 60 * 1000;

export const computeSlotStarts = (startTime, endTime) => {
  const durationMs = endTime.getTime() - startTime.getTime();
  if (durationMs <= 0 || durationMs % ONE_HOUR_MS !== 0) {
    return [];
  }

  const slotCount = durationMs / ONE_HOUR_MS;
  const slots = [];
  for (let i = 0; i < slotCount; i += 1) {
    slots.push(new Date(startTime.getTime() + i * ONE_HOUR_MS));
  }
  return slots;
};

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const STRICT_ISO_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})$/i;

const pad2 = (value) => String(value).padStart(2, '0');

export const isValidCalendarDate = (year, month, day) => {
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const candidate = new Date(Date.UTC(year, month - 1, day));
  return (
    candidate.getUTCFullYear() === year &&
    candidate.getUTCMonth() === month - 1 &&
    candidate.getUTCDate() === day
  );
};

export const getIstDateString = (date = new Date()) => {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const year = ist.getUTCFullYear();
  const month = pad2(ist.getUTCMonth() + 1);
  const day = pad2(ist.getUTCDate());
  return `${year}-${month}-${day}`;
};

export const formatIstTimeString = (date) => {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  return `${pad2(ist.getUTCHours())}:${pad2(ist.getUTCMinutes())}`;
};

export const formatIstDateTimeString = (date) =>
  `${getIstDateString(date)} ${formatIstTimeString(date)}`;

export const parseIstDateString = (rawDate) => {
  const match = DATE_ONLY_REGEX.exec(rawDate);
  if (!match) {
    throw new AppError('Date must use YYYY-MM-DD format', 400);
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (!isValidCalendarDate(year, month, day)) {
    throw new AppError('Please provide a valid calendar date', 400);
  }

  return `${match[1]}-${match[2]}-${match[3]}`;
};

export const parseStrictIsoTimestamp = (rawValue, fieldLabel) => {
  if (typeof rawValue !== 'string' || rawValue.trim().length === 0) {
    throw new AppError(`${fieldLabel} is required and must be an ISO-8601 string`, 400);
  }

  const trimmed = rawValue.trim();
  const match = STRICT_ISO_REGEX.exec(trimmed);
  if (!match) {
    throw new AppError(
      `${fieldLabel} must be a valid ISO-8601 timestamp with timezone offset (e.g. 2026-12-20T09:00:00+05:30 or Z)`,
      400,
    );
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] ?? '0');
  const tz = match[8];

  if (!isValidCalendarDate(year, month, day)) {
    throw new AppError(`${fieldLabel} contains an invalid calendar date`, 400);
  }

  if (hour > 23 || minute > 59 || second > 59) {
    throw new AppError(`${fieldLabel} contains an invalid time value`, 400);
  }

  if (tz.toUpperCase() !== 'Z') {
    const [tzHour, tzMin] = tz.slice(1).split(':').map(Number);
    if (tzHour > 23 || tzMin > 59) {
      throw new AppError(`${fieldLabel} contains an invalid timezone offset`, 400);
    }
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError(`${fieldLabel} is not a valid timestamp`, 400);
  }

  return parsed;
};

export const validateIstBookingRange = (startTime, endTime, { now = new Date() } = {}) => {
  const istStart = new Date(startTime.getTime() + IST_OFFSET_MS);
  const istEnd = new Date(endTime.getTime() + IST_OFFSET_MS);

  if (
    istStart.getUTCMinutes() !== 0 ||
    istStart.getUTCSeconds() !== 0 ||
    istStart.getUTCMilliseconds() !== 0
  ) {
    throw new AppError(
      'Booking startTime must align to an exact hour in Asia/Kolkata',
      400,
    );
  }

  if (
    istEnd.getUTCMinutes() !== 0 ||
    istEnd.getUTCSeconds() !== 0 ||
    istEnd.getUTCMilliseconds() !== 0
  ) {
    throw new AppError(
      'Booking endTime must align to an exact hour in Asia/Kolkata',
      400,
    );
  }

  const durationMs = endTime.getTime() - startTime.getTime();
  if (durationMs <= 0) {
    throw new AppError('Booking endTime must be strictly after startTime', 400);
  }

  if (durationMs % ONE_HOUR_MS !== 0) {
    throw new AppError('Booking duration must be a whole number of hours', 400);
  }

  const hours = durationMs / ONE_HOUR_MS;
  if (hours > MAX_BOOKING_HOURS) {
    throw new AppError(
      `Booking duration cannot exceed ${MAX_BOOKING_HOURS} consecutive hours`,
      400,
    );
  }

  const istStartHour = istStart.getUTCHours();
  if (
    istStartHour < OPERATING_START_HOUR ||
    istStartHour >= OPERATING_END_HOUR ||
    istStartHour + hours > OPERATING_END_HOUR
  ) {
    throw new AppError(
      'Booking slots must fall within operating hours (08:00 to 20:00 Asia/Kolkata) on the same date',
      400,
    );
  }

  if (startTime.getTime() <= now.getTime()) {
    throw new AppError('Booking slot must be in the future', 400);
  }
};

export const getIstOperatingDayBounds = (dateStr) => ({
  dayStart: new Date(`${dateStr}T${pad2(OPERATING_START_HOUR)}:00:00+05:30`),
  dayEnd: new Date(`${dateStr}T${pad2(OPERATING_END_HOUR)}:00:00+05:30`),
});

const parseDateComponents = (dateStr) => {
  const [year, month, day] = dateStr.split('-').map(Number);
  return { year, month, day };
};

const formatUtcCalendarDate = (utcDate) =>
  `${utcDate.getUTCFullYear()}-${pad2(utcDate.getUTCMonth() + 1)}-${pad2(utcDate.getUTCDate())}`;

export const shiftIstDateString = (dateStr, deltaDays) => {
  const { year, month, day } = parseDateComponents(dateStr);
  const shifted = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return formatUtcCalendarDate(shifted);
};

export const getIstWeekRange = (dateStr) => {
  const { year, month, day } = parseDateComponents(dateStr);
  const anchor = new Date(Date.UTC(year, month - 1, day));
  const offsetFromMonday = (anchor.getUTCDay() + 6) % 7;

  const dates = [];
  for (let i = 0; i < 7; i += 1) {
    const dayDate = new Date(Date.UTC(year, month - 1, day - offsetFromMonday + i));
    dates.push(formatUtcCalendarDate(dayDate));
  }

  return {
    weekStart: dates[0],
    weekEnd: dates[6],
    dates,
  };
};

export const buildDailySlots = (dateStr, approvedBookings = [], now = new Date()) => {
  const nowMs = now.getTime();
  const slots = [];

  for (let hour = OPERATING_START_HOUR; hour < OPERATING_END_HOUR; hour += 1) {
    const slotStart = new Date(`${dateStr}T${pad2(hour)}:00:00+05:30`);
    const slotEnd = new Date(slotStart.getTime() + ONE_HOUR_MS);
    const slotStartMs = slotStart.getTime();
    const slotEndMs = slotEnd.getTime();

    const isPast = slotStartMs <= nowMs;
    const isBooked = approvedBookings.some((booking) => {
      const bookingStartMs = new Date(booking.startTime).getTime();
      const bookingEndMs = new Date(booking.endTime).getTime();
      return bookingStartMs < slotEndMs && bookingEndMs > slotStartMs;
    });

    slots.push({
      startHour: hour,
      endHour: hour + 1,
      label: `${pad2(hour)}:00 - ${pad2(hour + 1)}:00`,
      startTime: slotStart.toISOString(),
      endTime: slotEnd.toISOString(),
      isAvailable: !isPast && !isBooked,
      isPast,
    });
  }

  return slots;
};
