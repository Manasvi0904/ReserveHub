import { Link } from 'react-router-dom';
import { getDefaultRouteForRole } from '../context/authContext.js';
import { useAuth } from '../hooks/useAuth.js';
import AuthLayout from '../layouts/AuthLayout.jsx';

function NotFoundPage() {
  const { isAuthenticated, user } = useAuth();
  const homePath = isAuthenticated ? getDefaultRouteForRole(user?.role) : '/';

  return (
    <AuthLayout>
      <div style={{ textAlign: 'center' }}>
        <h1 className="auth-heading">404 — Page Not Found</h1>
        <p className="auth-subheading" style={{ marginTop: '0.75rem' }}>
          The ReserveHub page you requested does not exist or has moved.
        </p>
        <Link to={homePath} className="btn btn-primary btn-full">
          {isAuthenticated ? 'Return to Dashboard' : 'Back to Home'}
        </Link>
      </div>
    </AuthLayout>
  );
}

export default NotFoundPage;
