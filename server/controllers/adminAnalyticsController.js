import { getAdminAnalyticsSummary } from '../services/adminAnalyticsService.js';

export const getAnalytics = async (_req, res, next) => {
  try {
    const analytics = await getAdminAnalyticsSummary();

    res.status(200).json({
      success: true,
      analytics,
    });
  } catch (error) {
    next(error);
  }
};
