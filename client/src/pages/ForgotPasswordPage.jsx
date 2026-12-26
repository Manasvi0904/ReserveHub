import { useState } from 'react';
import { MailCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import AlertBanner from '../components/common/AlertBanner.jsx';
import AuthLayout from '../layouts/AuthLayout.jsx';
import * as authService from '../services/authService.js';
import { extractErrorMessage } from '../utils/errorUtils.js';
import './AuthPages.css';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');

    const trimmedEmail = email.trim();
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setError('Please enter a valid institutional email address.');
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await authService.forgotPassword({ email: trimmedEmail });
      setSuccessMessage(
        response?.message ||
          'If an account with that email exists, a password reset link has been sent.',
      );
    } catch (err) {
      setError(
        extractErrorMessage(
          err,
          'Unable to process your password reset request right now. Please try again.',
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
            <MailCheck size={28} aria-hidden="true" />
          </div>
          <div>
            <h1 className="auth-heading">Check Your Email</h1>
            <p className="auth-subheading">{successMessage}</p>
          </div>
          <div className="approval-steps">
            <p>
              <strong>1.</strong> Open the password reset email and click the recovery link within 15
              minutes.
            </p>
            <p>
              <strong>2.</strong> Set a new password (each reset link works for a single use only).
            </p>
            <p>
              <strong>3.</strong> Approved accounts can sign in immediately afterward; pending
              accounts still await administrator verification.
            </p>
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
      <h1 className="auth-heading">Forgot Password</h1>
      <p className="auth-subheading">
        Enter your registered institutional email to receive a 15-minute reset link
      </p>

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
          <label htmlFor="forgot-email" className="form-label">
            Email Address
          </label>
          <input
            id="forgot-email"
            type="email"
            className="form-input"
            placeholder="you@college.edu"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            required
          />
        </div>

        <button type="submit" className="btn btn-primary btn-full" disabled={isSubmitting}>
          {isSubmitting ? 'Sending Reset Link...' : 'Send Reset Link'}
        </button>
      </form>

      <p className="auth-footer-text">
        Remembered your password?{' '}
        <Link to="/login" className="auth-footer-link">
          Back to Login
        </Link>
      </p>
    </AuthLayout>
  );
}

export default ForgotPasswordPage;
