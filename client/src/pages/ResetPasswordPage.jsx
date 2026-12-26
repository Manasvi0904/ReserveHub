import { useEffect, useState } from 'react';
import { CheckCircle2, Eye, EyeOff } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import AlertBanner from '../components/common/AlertBanner.jsx';
import AuthLayout from '../layouts/AuthLayout.jsx';
import * as authService from '../services/authService.js';
import { extractErrorMessage } from '../utils/errorUtils.js';
import './AuthPages.css';

function ResetPasswordPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [token, setToken] = useState(() => (searchParams.get('token') || '').trim());

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (searchParams.has('token')) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('token');
      setSearchParams(nextParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const validatePasswordFields = () => {
    if (!token) {
      return 'Password reset token is missing or invalid. Please request a new reset link.';
    }
    if (password.length < 8) {
      return 'Password must be at least 8 characters long.';
    }
    if (new TextEncoder().encode(password).length > 72) {
      return 'Password cannot exceed 72 UTF-8 bytes.';
    }
    if (password !== confirmPassword) {
      return 'Passwords do not match.';
    }
    return '';
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');

    const validationError = validatePasswordFields();
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await authService.resetPassword({ token, password });
      setSuccessMessage(
        response?.message ||
          'Password has been reset successfully. You can now log in with your new password.',
      );
      setToken('');
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(
        extractErrorMessage(
          err,
          'Unable to reset password. Your reset link may be invalid or expired.',
        ),
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (successMessage) {
    return (
      <AuthLayout>
        <div className="approval-notice-box">
          <div className="approval-notice-icon">
            <CheckCircle2 size={28} aria-hidden="true" />
          </div>
          <div>
            <h1 className="auth-heading">Password Updated</h1>
            <p className="auth-subheading">{successMessage}</p>
          </div>
          <Link to="/login" className="btn btn-primary btn-full">
            Back to Login
          </Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <h1 className="auth-heading">Reset Password</h1>
      <p className="auth-subheading">Choose a new password for your ReserveHub account</p>

      {!token ? (
        <div className="form-stack">
          <AlertBanner
            variant="error"
            message="Password reset token is missing or invalid. Please request a new reset link."
          />
          <Link to="/forgot-password" className="btn btn-primary btn-full">
            Request New Reset Link
          </Link>
        </div>
      ) : (
        <>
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
              <label htmlFor="reset-password" className="form-label">
                New Password
              </label>
              <div className="password-field">
                <input
                  id="reset-password"
                  type={showPassword ? 'text' : 'password'}
                  className="form-input password-input"
                  placeholder="Minimum 8 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? (
                    <EyeOff size={18} aria-hidden="true" />
                  ) : (
                    <Eye size={18} aria-hidden="true" />
                  )}
                </button>
              </div>
              <span className="form-helper">8 characters minimum (up to 72 UTF-8 bytes).</span>
            </div>

            <div className="form-group">
              <label htmlFor="reset-confirm-password" className="form-label">
                Confirm New Password
              </label>
              <div className="password-field">
                <input
                  id="reset-confirm-password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  className="form-input password-input"
                  placeholder="Re-enter your new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                >
                  {showConfirmPassword ? (
                    <EyeOff size={18} aria-hidden="true" />
                  ) : (
                    <Eye size={18} aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <button type="submit" className="btn btn-primary btn-full" disabled={isSubmitting}>
              {isSubmitting ? 'Resetting Password...' : 'Reset Password'}
            </button>
          </form>
        </>
      )}

      <p className="auth-footer-text">
        Remembered your password?{' '}
        <Link to="/login" className="auth-footer-link">
          Back to Login
        </Link>
      </p>
    </AuthLayout>
  );
}

export default ResetPasswordPage;
