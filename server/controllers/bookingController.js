import {
  approveBooking as approveBookingRecord,
  cancelBooking as cancelBookingRecord,
  createBookingRequest,
  exportBookingsAsCsv,
  getBookingById as findBookingById,
  getResourceAvailability as fetchResourceAvailability,
  getResourceAvailabilitySuggestions as fetchResourceAvailabilitySuggestions,
  getResourceWeeklyAvailability as fetchResourceWeeklyAvailability,
  listAllBookings,
  listMyBookings,
  rejectBooking as rejectBookingRecord,
} from '../services/bookingService.js';

export const getResourceAvailability = async (req, res, next) => {
  try {
    const availability = await fetchResourceAvailability({
      resourceId: req.params.id,
      date: req.validatedQuery.date,
      isAdmin: req.user.role === 'admin',
    });

    res.status(200).json({
      success: true,
      ...availability,
    });
  } catch (error) {
    next(error);
  }
};

export const getResourceWeeklyAvailability = async (req, res, next) => {
  try {
    const availability = await fetchResourceWeeklyAvailability({
      resourceId: req.params.id,
      date: req.validatedQuery.date,
      isAdmin: req.user.role === 'admin',
    });

    res.status(200).json({
      success: true,
      ...availability,
    });
  } catch (error) {
    next(error);
  }
};

export const getResourceAvailabilitySuggestions = async (req, res, next) => {
  try {
    const result = await fetchResourceAvailabilitySuggestions({
      resourceId: req.params.id,
      date: req.validatedQuery.date,
      startHour: req.validatedQuery.startHour,
      durationHours: req.validatedQuery.durationHours,
      isAdmin: req.user.role === 'admin',
    });

    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    next(error);
  }
};

export const createBooking = async (req, res, next) => {
  try {
    const booking = await createBookingRequest({
      userId: req.user._id,
      ...req.validatedBody,
    });

    res.status(201).json({
      success: true,
      message: 'Booking request submitted successfully',
      booking,
    });
  } catch (error) {
    next(error);
  }
};

export const getMyBookings = async (req, res, next) => {
  try {
    const bookings = await listMyBookings({
      userId: req.user._id,
      filters: req.validatedQuery,
    });

    res.status(200).json({
      success: true,
      count: bookings.length,
      bookings,
    });
  } catch (error) {
    next(error);
  }
};

export const getAllBookings = async (req, res, next) => {
  try {
    const bookings = await listAllBookings({
      filters: req.validatedQuery,
    });

    res.status(200).json({
      success: true,
      count: bookings.length,
      bookings,
    });
  } catch (error) {
    next(error);
  }
};

export const exportAdminBookingsCsv = async (req, res, next) => {
  try {
    const { csv, filename } = await exportBookingsAsCsv({
      filters: req.validatedQuery,
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.status(200).send(csv);
  } catch (error) {
    next(error);
  }
};

export const getBookingById = async (req, res, next) => {
  try {
    const booking = await findBookingById({
      bookingId: req.params.id,
      requesterId: req.user.id,
      isAdmin: req.user.role === 'admin',
    });

    res.status(200).json({
      success: true,
      booking,
    });
  } catch (error) {
    next(error);
  }
};

export const approveBooking = async (req, res, next) => {
  try {
    const booking = await approveBookingRecord({
      bookingId: req.params.id,
      adminId: req.user._id,
      adminNote: req.validatedBody.adminNote,
    });

    res.status(200).json({
      success: true,
      message: 'Booking approved successfully',
      booking,
    });
  } catch (error) {
    next(error);
  }
};

export const rejectBooking = async (req, res, next) => {
  try {
    const booking = await rejectBookingRecord({
      bookingId: req.params.id,
      adminId: req.user._id,
      adminNote: req.validatedBody.adminNote,
    });

    res.status(200).json({
      success: true,
      message: 'Booking rejected successfully',
      booking,
    });
  } catch (error) {
    next(error);
  }
};

export const cancelBooking = async (req, res, next) => {
  try {
    const booking = await cancelBookingRecord({
      bookingId: req.params.id,
      requesterId: req.user.id,
    });

    res.status(200).json({
      success: true,
      message: 'Booking cancelled successfully',
      booking,
    });
  } catch (error) {
    next(error);
  }
};
