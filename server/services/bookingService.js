import Booking from '../models/Booking.js';
import Resource from '../models/Resource.js';
import AppError from '../utils/AppError.js';
import { buildCsvDocument } from '../utils/csvExport.js';
import {
  notifyAdminsOfBookingCancellation,
  notifyAdminsOfNewBooking,
  notifyUserOfBookingDecision,
} from './notificationService.js';
import {
  BOOKING_TIMEZONE,
  ONE_HOUR_MS,
  OPERATING_END_HOUR,
  buildDailySlots,
  computeSlotStarts,
  formatIstDateTimeString,
  formatIstTimeString,
  getIstDateString,
  getIstOperatingDayBounds,
  getIstWeekRange,
  shiftIstDateString,
} from '../utils/slotTime.js';

const BOOKING_EXPORT_HEADERS = [
  'Booking ID',
  'Resource Name',
  'Requester Name',
  'Requester Role',
  'Booking Date (IST)',
  'Start Time (IST)',
  'End Time (IST)',
  'Duration (Hours)',
  'Purpose',
  'Status',
  'Reviewed By',
  'Reviewed At (IST)',
  'Admin Note',
];

const BOOKING_EXPORT_POPULATE = [
  { path: 'userId', select: 'name role' },
  { path: 'resourceId', select: 'name' },
  { path: 'reviewedBy', select: 'name' },
];

const BOOKING_POPULATE = [
  {
    path: 'userId',
    select: 'name email role institutionalId department clubName',
  },
  {
    path: 'resourceId',
    select: 'name category capacity isActive',
  },
  {
    path: 'reviewedBy',
    select: 'name email role',
  },
];

const isPopulatedDocument = (value) =>
  Boolean(value) && typeof value === 'object' && Object.hasOwn(value, '_id');

const formatSafeUser = (user) => ({
  id: user._id.toString(),
  name: user.name,
  email: user.email,
  role: user.role,
  ...(user.institutionalId ? { institutionalId: user.institutionalId } : {}),
  ...(user.department ? { department: user.department } : {}),
  ...(user.clubName ? { clubName: user.clubName } : {}),
});

const formatSafeResource = (resource) => ({
  id: resource._id.toString(),
  name: resource.name,
  category: resource.category,
  capacity: resource.capacity,
  isActive: resource.isActive,
});

const formatSafeReviewer = (reviewer) => ({
  id: reviewer._id.toString(),
  name: reviewer.name,
  email: reviewer.email,
  role: reviewer.role,
});

export const formatBooking = (booking) => {
  const userId = isPopulatedDocument(booking.userId)
    ? booking.userId._id.toString()
    : booking.userId.toString();
  const resourceId = isPopulatedDocument(booking.resourceId)
    ? booking.resourceId._id.toString()
    : booking.resourceId.toString();
  const reviewedBy = booking.reviewedBy
    ? isPopulatedDocument(booking.reviewedBy)
      ? booking.reviewedBy._id.toString()
      : booking.reviewedBy.toString()
    : undefined;

  return {
    id: booking._id.toString(),
    userId,
    ...(isPopulatedDocument(booking.userId) ? { user: formatSafeUser(booking.userId) } : {}),
    resourceId,
    ...(isPopulatedDocument(booking.resourceId)
      ? { resource: formatSafeResource(booking.resourceId) }
      : {}),
    startTime: booking.startTime,
    endTime: booking.endTime,
    purpose: booking.purpose,
    status: booking.status,
    ...(reviewedBy ? { reviewedBy } : {}),
    ...(isPopulatedDocument(booking.reviewedBy)
      ? { reviewer: formatSafeReviewer(booking.reviewedBy) }
      : {}),
    ...(booking.reviewedAt ? { reviewedAt: booking.reviewedAt } : {}),
    ...(booking.adminNote ? { adminNote: booking.adminNote } : {}),
    createdAt: booking.createdAt,
    updatedAt: booking.updatedAt,
  };
};

const throwNonPendingTransitionConflict = (currentStatus, action) => {
  if (currentStatus === 'approved') {
    throw new AppError(
      action === 'approve'
        ? 'Booking is already approved'
        : 'Approved bookings cannot be rejected',
      409,
    );
  }
  if (currentStatus === 'rejected') {
    throw new AppError(
      action === 'reject'
        ? 'Booking is already rejected'
        : 'Rejected bookings cannot be approved',
      409,
    );
  }
  if (currentStatus === 'cancelled') {
    throw new AppError('Cancelled bookings cannot be reviewed', 409);
  }
  if (currentStatus === 'completed') {
    throw new AppError('Completed bookings cannot be reviewed', 409);
  }
  throw new AppError('Booking status transition is not permitted', 409);
};

const resolveResourceForAvailability = async ({ resourceId, isAdmin = false }) => {
  const resource = isAdmin
    ? await Resource.findById(resourceId).lean()
    : await Resource.findOne({ _id: resourceId, isActive: true }).lean();

  if (!resource) {
    throw new AppError('Resource not found', 404);
  }

  if (isAdmin && !resource.isActive) {
    throw new AppError('Resource is currently inactive', 400);
  }

  return resource;
};

export const getResourceAvailability = async ({ resourceId, date, isAdmin = false }) => {
  const resource = await resolveResourceForAvailability({ resourceId, isAdmin });

  const { dayStart, dayEnd } = getIstOperatingDayBounds(date);
  const approvedBookings = await Booking.find({
    resourceId,
    status: 'approved',
    startTime: { $lt: dayEnd },
    endTime: { $gt: dayStart },
  })
    .select('startTime endTime')
    .lean();

  return {
    resource: formatSafeResource(resource),
    date,
    timezone: BOOKING_TIMEZONE,
    slots: buildDailySlots(date, approvedBookings, new Date()),
  };
};

export const getResourceWeeklyAvailability = async ({ resourceId, date, isAdmin = false }) => {
  const resource = await resolveResourceForAvailability({ resourceId, isAdmin });

  const { weekStart, weekEnd, dates } = getIstWeekRange(date);
  const { dayStart: weekStartBound } = getIstOperatingDayBounds(weekStart);
  const { dayEnd: weekEndBound } = getIstOperatingDayBounds(weekEnd);

  const approvedBookings = await Booking.find({
    resourceId,
    status: 'approved',
    startTime: { $lt: weekEndBound },
    endTime: { $gt: weekStartBound },
  })
    .select('startTime endTime')
    .lean();

  const now = new Date();
  const days = dates.map((dayDate) => ({
    date: dayDate,
    slots: buildDailySlots(dayDate, approvedBookings, now),
  }));

  return {
    resource: formatSafeResource(resource),
    date,
    weekStart,
    weekEnd,
    timezone: BOOKING_TIMEZONE,
    days,
  };
};

const SUGGESTION_MAX_COUNT = 3;
const SUGGESTION_LOOKAHEAD_DAYS = 7;

export const getResourceAvailabilitySuggestions = async ({
  resourceId,
  date,
  startHour,
  durationHours,
  isAdmin = false,
}) => {
  const resource = await resolveResourceForAvailability({ resourceId, isAdmin });

  const searchEndDate = shiftIstDateString(date, SUGGESTION_LOOKAHEAD_DAYS);
  const { dayStart: windowStart } = getIstOperatingDayBounds(date);
  const { dayEnd: windowEnd } = getIstOperatingDayBounds(searchEndDate);

  const approvedBookings = await Booking.find({
    resourceId,
    status: 'approved',
    startTime: { $lt: windowEnd },
    endTime: { $gt: windowStart },
  })
    .select('startTime endTime')
    .lean();

  const now = new Date();
  const suggestions = [];

  for (let dayOffset = 0; dayOffset <= SUGGESTION_LOOKAHEAD_DAYS; dayOffset += 1) {
    if (suggestions.length >= SUGGESTION_MAX_COUNT) {
      break;
    }

    const dayDate = dayOffset === 0 ? date : shiftIstDateString(date, dayOffset);
    const dailySlots = buildDailySlots(dayDate, approvedBookings, now);
    const dayCandidates = [];

    for (let i = 0; i <= dailySlots.length - durationHours; i += 1) {
      const candidateStartHour = dailySlots[i].startHour;
      if (dayOffset === 0 && candidateStartHour === startHour) {
        continue;
      }

      if (candidateStartHour + durationHours > OPERATING_END_HOUR) {
        continue;
      }

      let allOpen = true;
      for (let offset = 0; offset < durationHours; offset += 1) {
        if (!dailySlots[i + offset]?.isAvailable) {
          allOpen = false;
          break;
        }
      }

      if (allOpen) {
        const firstSlot = dailySlots[i];
        const lastSlot = dailySlots[i + durationHours - 1];
        const endHour = candidateStartHour + durationHours;
        dayCandidates.push({
          date: dayDate,
          startHour: candidateStartHour,
          endHour,
          durationHours,
          label: `${String(candidateStartHour).padStart(2, '0')}:00 - ${String(endHour).padStart(2, '0')}:00`,
          startTime: firstSlot.startTime,
          endTime: lastSlot.endTime,
        });
      }
    }

    dayCandidates.sort((a, b) => {
      const diffA = Math.abs(a.startHour - startHour);
      const diffB = Math.abs(b.startHour - startHour);
      if (diffA !== diffB) {
        return diffA - diffB;
      }
      return a.startHour - b.startHour;
    });

    for (const candidate of dayCandidates) {
      if (suggestions.length >= SUGGESTION_MAX_COUNT) {
        break;
      }
      suggestions.push(candidate);
    }
  }

  return {
    resource: formatSafeResource(resource),
    timezone: BOOKING_TIMEZONE,
    requested: {
      date,
      startHour,
      endHour: startHour + durationHours,
      durationHours,
    },
    suggestions,
  };
};

export const createBookingRequest = async ({
  userId,
  resourceId,
  startTime,
  endTime,
  purpose,
}) => {
  const resource = await Resource.findOne({ _id: resourceId, isActive: true })
    .select('_id')
    .lean();

  if (!resource) {
    throw new AppError('Resource not found', 404);
  }

  const existingApproved = await Booking.findOne({
    resourceId,
    status: 'approved',
    startTime: { $lt: endTime },
    endTime: { $gt: startTime },
  })
    .select('_id')
    .lean();

  if (existingApproved) {
    throw new AppError('This time slot is already booked by an approved reservation', 409);
  }

  // Service-level guard against overlapping duplicate pending requests; DB partial unique indexes enforce concurrency.
  const existingPending = await Booking.findOne({
    userId,
    resourceId,
    status: 'pending',
    startTime: { $lt: endTime },
    endTime: { $gt: startTime },
  })
    .select('_id')
    .lean();

  if (existingPending) {
    throw new AppError(
      'You already have a pending booking request for this resource and time slot',
      409,
    );
  }

  const slotStarts = computeSlotStarts(startTime, endTime);

  let created;
  try {
    created = await Booking.create({
      userId,
      resourceId,
      startTime,
      endTime,
      purpose,
      status: 'pending',
      ...(slotStarts.length > 0 ? { slotStarts } : {}),
    });
  } catch (error) {
    if ((error?.code ?? error?.cause?.code) === 11000) {
      throw new AppError(
        'You already have a pending booking request for this resource and time slot',
        409,
      );
    }
    throw error;
  }

  const populated = await Booking.findById(created._id).populate(BOOKING_POPULATE).lean();
  const formattedBooking = formatBooking(populated);
  await notifyAdminsOfNewBooking(formattedBooking);
  return formattedBooking;
};

export const listMyBookings = async ({ userId, filters = {} }) => {
  const query = {
    userId,
    ...(filters.status ? { status: filters.status } : {}),
  };

  const bookings = await Booking.find(query)
    .sort({ startTime: -1, createdAt: -1 })
    .populate(BOOKING_POPULATE)
    .lean();

  return bookings.map(formatBooking);
};

const buildAdminBookingFilterQuery = (filters = {}) => {
  const query = {
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.resourceId ? { resourceId: filters.resourceId } : {}),
    ...(filters.userId ? { userId: filters.userId } : {}),
  };

  if (filters.startDate || filters.endDate) {
    query.startTime = {
      ...(filters.startDate
        ? { $gte: new Date(`${filters.startDate}T00:00:00.000+05:30`) }
        : {}),
      ...(filters.endDate
        ? { $lte: new Date(`${filters.endDate}T23:59:59.999+05:30`) }
        : {}),
    };
  }

  return query;
};

export const listAllBookings = async ({ filters = {} } = {}) => {
  const query = buildAdminBookingFilterQuery(filters);

  const bookings = await Booking.find(query)
    .sort({ createdAt: -1 })
    .populate(BOOKING_POPULATE)
    .lean();

  return bookings.map(formatBooking);
};

export const exportBookingsAsCsv = async ({ filters = {} } = {}) => {
  const query = buildAdminBookingFilterQuery(filters);

  const bookings = await Booking.find(query)
    .sort({ startTime: -1, createdAt: -1 })
    .populate(BOOKING_EXPORT_POPULATE)
    .lean();

  const rows = bookings.map((booking) => {
    const start = new Date(booking.startTime);
    const end = new Date(booking.endTime);
    const durationHours = Number(((end.getTime() - start.getTime()) / ONE_HOUR_MS).toFixed(2));
    const reviewedAtText = booking.reviewedAt
      ? formatIstDateTimeString(new Date(booking.reviewedAt))
      : '';

    return [
      booking._id.toString(),
      isPopulatedDocument(booking.resourceId) ? booking.resourceId.name : '',
      isPopulatedDocument(booking.userId) ? booking.userId.name : '',
      isPopulatedDocument(booking.userId) ? booking.userId.role : '',
      getIstDateString(start),
      formatIstTimeString(start),
      formatIstTimeString(end),
      durationHours,
      booking.purpose || '',
      booking.status || '',
      isPopulatedDocument(booking.reviewedBy) ? booking.reviewedBy.name : '',
      reviewedAtText,
      booking.adminNote || '',
    ];
  });

  const csv = buildCsvDocument(BOOKING_EXPORT_HEADERS, rows);
  const filename = `reservehub-bookings-${getIstDateString(new Date())}.csv`;

  return {
    csv,
    filename,
    count: bookings.length,
  };
};

export const getBookingById = async ({ bookingId, requesterId, isAdmin = false }) => {
  const booking = await Booking.findById(bookingId).populate(BOOKING_POPULATE).lean();
  if (!booking) {
    throw new AppError('Booking not found', 404);
  }

  const ownerId = isPopulatedDocument(booking.userId)
    ? booking.userId._id.toString()
    : booking.userId.toString();

  if (!isAdmin && ownerId !== requesterId) {
    throw new AppError('You do not have permission to view this booking', 403);
  }

  return formatBooking(booking);
};

export const approveBooking = async ({ bookingId, adminId, adminNote }) => {
  const existing = await Booking.findById(bookingId).lean();
  if (!existing) {
    throw new AppError('Booking not found', 404);
  }

  if (existing.status !== 'pending') {
    throwNonPendingTransitionConflict(existing.status, 'approve');
  }

  if (new Date(existing.startTime).getTime() <= Date.now()) {
    throw new AppError('Cannot approve a booking for a past time slot', 400);
  }

  const resource = await Resource.findById(existing.resourceId).select('isActive').lean();
  if (!resource) {
    throw new AppError('Resource not found', 404);
  }
  if (!resource.isActive) {
    throw new AppError('Cannot approve booking for an inactive resource', 409);
  }

  const overlappingApproved = await Booking.findOne({
    _id: { $ne: bookingId },
    resourceId: existing.resourceId,
    status: 'approved',
    startTime: { $lt: existing.endTime },
    endTime: { $gt: existing.startTime },
  })
    .select('_id')
    .lean();

  if (overlappingApproved) {
    throw new AppError('This time slot is already booked by an approved reservation', 409);
  }

  const slotStarts = computeSlotStarts(
    new Date(existing.startTime),
    new Date(existing.endTime),
  );

  let updated;
  try {
    updated = await Booking.findOneAndUpdate(
      { _id: bookingId, status: 'pending' },
      {
        $set: {
          status: 'approved',
          ...(slotStarts.length > 0 ? { slotStarts } : {}),
          reviewedBy: adminId,
          reviewedAt: new Date(),
          ...(adminNote ? { adminNote } : {}),
        },
      },
      { returnDocument: 'after', runValidators: true },
    )
      .populate(BOOKING_POPULATE)
      .lean();
  } catch (error) {
    if ((error?.code ?? error?.cause?.code) === 11000) {
      throw new AppError('This time slot is already booked by an approved reservation', 409);
    }
    throw error;
  }

  if (updated) {
    const formattedBooking = formatBooking(updated);
    await notifyUserOfBookingDecision({ booking: formattedBooking, status: 'approved' });
    return formattedBooking;
  }

  const latest = await Booking.findById(bookingId).select('status').lean();
  if (!latest) {
    throw new AppError('Booking not found', 404);
  }
  return throwNonPendingTransitionConflict(latest.status, 'approve');
};

export const rejectBooking = async ({ bookingId, adminId, adminNote }) => {
  const updated = await Booking.findOneAndUpdate(
    { _id: bookingId, status: 'pending' },
    {
      $set: {
        status: 'rejected',
        reviewedBy: adminId,
        reviewedAt: new Date(),
        ...(adminNote ? { adminNote } : {}),
      },
    },
    { returnDocument: 'after', runValidators: true },
  )
    .populate(BOOKING_POPULATE)
    .lean();

  if (updated) {
    const formattedBooking = formatBooking(updated);
    await notifyUserOfBookingDecision({ booking: formattedBooking, status: 'rejected' });
    return formattedBooking;
  }

  const existing = await Booking.findById(bookingId).select('status').lean();
  if (!existing) {
    throw new AppError('Booking not found', 404);
  }
  return throwNonPendingTransitionConflict(existing.status, 'reject');
};

export const cancelBooking = async ({ bookingId, requesterId }) => {
  const existing = await Booking.findById(bookingId)
    .select('userId status startTime')
    .lean();

  if (!existing) {
    throw new AppError('Booking not found', 404);
  }

  if (existing.userId.toString() !== requesterId) {
    throw new AppError('You can only cancel your own bookings', 403);
  }

  if (existing.status !== 'pending' && existing.status !== 'approved') {
    throw new AppError(
      `Booking with status '${existing.status}' cannot be cancelled`,
      409,
    );
  }

  const now = new Date();
  if (new Date(existing.startTime).getTime() <= now.getTime()) {
    throw new AppError('Cannot cancel a booking that has already started or passed', 400);
  }

  const updated = await Booking.findOneAndUpdate(
    {
      _id: bookingId,
      userId: requesterId,
      status: { $in: ['pending', 'approved'] },
      startTime: { $gt: now },
    },
    {
      $set: {
        status: 'cancelled',
      },
    },
    { returnDocument: 'after', runValidators: true },
  )
    .populate(BOOKING_POPULATE)
    .lean();

  if (updated) {
    const formattedBooking = formatBooking(updated);
    await notifyAdminsOfBookingCancellation(formattedBooking);
    return formattedBooking;
  }

  const latest = await Booking.findById(bookingId)
    .select('status startTime')
    .lean();
  if (!latest) {
    throw new AppError('Booking not found', 404);
  }
  if (latest.status !== 'pending' && latest.status !== 'approved') {
    throw new AppError(
      `Booking with status '${latest.status}' cannot be cancelled`,
      409,
    );
  }
  throw new AppError('Cannot cancel a booking that has already started or passed', 400);
};

export const backfillLegacyBookingSlotStarts = async () => {
  const legacyBookings = await Booking.collection
    .find({ slotStarts: { $exists: false } })
    .project({ _id: 1, startTime: 1, endTime: 1 })
    .toArray();

  let updated = 0;
  let skipped = 0;

  for (const doc of legacyBookings) {
    const startTime = doc.startTime instanceof Date ? doc.startTime : new Date(doc.startTime);
    const endTime = doc.endTime instanceof Date ? doc.endTime : new Date(doc.endTime);

    if (Number.isNaN(startTime.getTime()) || Number.isNaN(endTime.getTime())) {
      skipped += 1;
      continue;
    }

    const durationMs = endTime.getTime() - startTime.getTime();
    if (durationMs <= 0 || durationMs % ONE_HOUR_MS !== 0 || durationMs / ONE_HOUR_MS > 24) {
      skipped += 1;
      continue;
    }

    const slotStarts = computeSlotStarts(startTime, endTime);
    if (slotStarts.length === 0) {
      skipped += 1;
      continue;
    }

    try {
      const result = await Booking.collection.updateOne(
        { _id: doc._id, slotStarts: { $exists: false } },
        { $set: { slotStarts } },
      );
      if (result.modifiedCount > 0) {
        updated += 1;
      } else {
        skipped += 1;
      }
    } catch (error) {
      if ((error?.code ?? error?.cause?.code) === 11000) {
        skipped += 1;
        console.warn(
          `Skipped legacy slotStarts backfill for booking ${doc._id.toString()} due to duplicate-key conflict`,
        );
      } else {
        throw error;
      }
    }
  }

  return {
    scanned: legacyBookings.length,
    updated,
    skipped,
  };
};
