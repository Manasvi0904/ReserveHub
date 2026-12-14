import Booking, { BOOKING_STATUSES } from '../models/Booking.js';
import Resource from '../models/Resource.js';
import User from '../models/User.js';

const MANAGED_ROLES = ['faculty', 'club_head'];
const TOP_RESOURCES_LIMIT = 5;

export const getAdminAnalyticsSummary = async () => {
  const [resourceGroups, bookingGroups, userGroups, topResources] = await Promise.all([
    Resource.aggregate([
      {
        $group: {
          _id: '$isActive',
          count: { $sum: 1 },
        },
      },
    ]),
    Booking.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
        },
      },
    ]),
    User.aggregate([
      {
        $match: {
          role: { $in: MANAGED_ROLES },
        },
      },
      {
        $group: {
          _id: '$approvalStatus',
          count: { $sum: 1 },
        },
      },
    ]),
    Booking.aggregate([
      {
        $match: {
          status: 'approved',
        },
      },
      {
        $group: {
          _id: '$resourceId',
          approvedBookings: { $sum: 1 },
        },
      },
      {
        $lookup: {
          from: Resource.collection.name,
          localField: '_id',
          foreignField: '_id',
          as: 'resource',
        },
      },
      { $unwind: '$resource' },
      {
        $sort: {
          approvedBookings: -1,
          'resource.name': 1,
          _id: 1,
        },
      },
      { $limit: TOP_RESOURCES_LIMIT },
      {
        $project: {
          _id: 0,
          resourceId: { $toString: '$_id' },
          name: '$resource.name',
          category: '$resource.category',
          capacity: '$resource.capacity',
          isActive: '$resource.isActive',
          approvedBookings: 1,
        },
      },
    ]),
  ]);

  let activeResources = 0;
  let inactiveResources = 0;
  for (const group of resourceGroups) {
    if (group._id === true) {
      activeResources = group.count;
    } else if (group._id === false) {
      inactiveResources = group.count;
    }
  }

  const bookingsByStatus = {};
  for (const status of BOOKING_STATUSES) {
    bookingsByStatus[status] = 0;
  }

  let totalBookings = 0;
  for (const group of bookingGroups) {
    if (Object.hasOwn(bookingsByStatus, group._id)) {
      bookingsByStatus[group._id] = group.count;
    }
    totalBookings += group.count;
  }

  let totalUsers = 0;
  let pendingUsers = 0;
  let approvedUsers = 0;
  let rejectedUsers = 0;

  for (const group of userGroups) {
    totalUsers += group.count;
    if (group._id === 'pending') {
      pendingUsers = group.count;
    } else if (group._id === 'approved') {
      approvedUsers = group.count;
    } else if (group._id === 'rejected') {
      rejectedUsers = group.count;
    }
  }

  return {
    resources: {
      total: activeResources + inactiveResources,
      active: activeResources,
      inactive: inactiveResources,
    },
    bookings: {
      total: totalBookings,
      byStatus: bookingsByStatus,
    },
    users: {
      total: totalUsers,
      pending: pendingUsers,
      approved: approvedUsers,
      rejected: rejectedUsers,
    },
    topResources,
  };
};
