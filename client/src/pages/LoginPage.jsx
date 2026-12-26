import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import AlertBanner from '../components/common/AlertBanner.jsx';
import { getDefaultRouteForRole } from '../context/authContext.js';
import { useAuth } from '../hooks/useAuth.js';
import AuthLayout from '../layouts/AuthLayout.jsx';
import { extractErrorMessage } from '../utils/errorUtils.js';
import './AuthPages.css';

function LoginPage() {
  const { login, sessionMessage, clearSessionMessage } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    clearSessionMessage();

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Please enter both your email address and password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const authenticatedUser = await login({ email: trimmedEmail, password });
      const requestedPath = location.state?.from?.pathname;
      const target =
        requestedPath && requestedPath !== '/login'
          ? requestedPath
          : getDefaultRouteForRole(authenticatedUser.role);
      navigate(target, { replace: true });
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to sign in. Please check your credentials.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthLayout>
      <h1 className="auth-heading">Welcome Back</h1>
      <p className="auth-subheading">Sign in to your ReserveHub account</p>

      {sessionMessage && (
        <AlertBanner
          variant="warning"
          message={sessionMessage}
          onClose={clearSessionMessage}
          className="auth-alert"
        />
      )}

      {error && (
        <AlertBanner
          variant="error"
          message={error}
          onClose={() => setError('')}
          className="auth-alert"
        />
      )}

      <form className="form-stack" onSubmit={handleSubmit} noValidate>
        <div className="form-group">
          <label htmlFor="login-email" className="form-label">
            Email Address
          </label>
          <input
            id="login-email"
            type="email"
            className="form-input"
            placeholder="you@college.edu"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            required
          />
        </div>

        <div className="form-group">
          <div className="form-label-row">
            <label htmlFor="login-password" className="form-label">
              Password
            </label>
            <Link to="/forgot-password" className="auth-inline-link">
              Forgot password?
            </Link>
          </div>
          <div className="password-field">
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              className="form-input password-input"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
            <button
              type="button"
              className="password-toggle"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          className="btn btn-primary btn-full"
          disabled={isSubmitting}
        >
          {isSubmitting ? 'Signing in...' : 'Login'}
        </button>
      </form>

      <p className="auth-footer-text">
        Don&apos;t have an account?{' '}
        <Link to="/register" className="auth-footer-link">
          Register here
        </Link>
      </p>
    </AuthLayout>
  );
}

export default LoginPage;
