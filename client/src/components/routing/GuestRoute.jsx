import { Navigate, Outlet } from 'react-router-dom';
import { getDefaultRouteForRole } from '../../context/authContext.js';
import { useAuth } from '../../hooks/useAuth.js';
import LoadingSpinner from '../common/LoadingSpinner.jsx';

export function GuestRoute() {
  const { user, isAuthenticated, isInitializing } = useAuth();

  if (isInitializing) {
    return <LoadingSpinner fullPage label="Loading ReserveHub..." />;
  }

  if (isAuthenticated) {
    return <Navigate to={getDefaultRouteForRole(user?.role)} replace />;
  }

  return <Outlet />;
}
