import { useState } from 'react';
import { CheckCircle2, Eye, EyeOff } from 'lucide-react';
import { Link } from 'react-router-dom';
import AlertBanner from '../components/common/AlertBanner.jsx';
import { useAuth } from '../hooks/useAuth.js';
import AuthLayout from '../layouts/AuthLayout.jsx';
import { extractErrorMessage } from '../utils/errorUtils.js';
import './AuthPages.css';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const INITIAL_FORM = {
  role: 'club_head',
  name: '',
  institutionalId: '',
  department: '',
  clubName: '',
  email: '',
  password: '',
};

function RegisterPage() {
  const { register } = useAuth();
  const [form, setForm] = useState(INITIAL_FORM);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [registeredUser, setRegisteredUser] = useState(null);

  const updateField = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const validateForm = () => {
    const trimmedName = form.name.trim();
    const trimmedInstId = form.institutionalId.trim();
    const trimmedDept = form.department.trim();
    const trimmedClubName = form.clubName.trim();

    if (trimmedName.length < 2 || trimmedName.length > 100) {
      return 'Full name must be between 2 and 100 characters long.';
    }
    if (!trimmedInstId) {
      return 'Institutional ID is required.';
    }
    if (trimmedInstId.length > 50) {
      return 'Institutional ID cannot exceed 50 characters.';
    }
    if (!trimmedDept) {
      return 'Department is required.';
    }
    if (trimmedDept.length > 100) {
      return 'Department cannot exceed 100 characters.';
    }
    if (form.role === 'club_head') {
      if (!trimmedClubName) {
        return 'Club name is required for Club Head registrations.';
      }
      if (trimmedClubName.length > 100) {
        return 'Club name cannot exceed 100 characters.';
      }
    }
    if (!EMAIL_REGEX.test(form.email.trim())) {
      return 'Please enter a valid institutional email address.';
    }
    if (form.password.length < 8) {
      return 'Password must be at least 8 characters long.';
    }
    if (new TextEncoder().encode(form.password).length > 72) {
      return 'Password cannot exceed 72 UTF-8 bytes.';
    }
    return '';
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');

    const validationError = validateForm();
    if (validationError) {
      setError(validationError);
      return;
    }

    const payload = {
      name: form.name.trim(),
      email: form.email.trim(),
      password: form.password,
      role: form.role,
      institutionalId: form.institutionalId.trim(),
      department: form.department.trim(),
      ...(form.role === 'club_head' ? { clubName: form.clubName.trim() } : {}),
    };

    setIsSubmitting(true);
    try {
      const response = await register(payload);
      setRegisteredUser(response.user);
    } catch (err) {
      setError(extractErrorMessage(err, 'Registration failed. Please verify your details.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (registeredUser) {
    return (
      <AuthLayout>
        <div className="approval-notice-box">
          <div className="approval-notice-icon" aria-hidden="true">
            <CheckCircle2 size={28} />
          </div>
          <div>
            <h1 className="auth-heading">Registration Submitted</h1>
            <p className="auth-subheading" style={{ marginBottom: 0 }}>
              Your account is currently pending administrator approval.
            </p>
          </div>

          <div className="approval-steps">
            <div>
              <strong>Account:</strong> {registeredUser.name} ({registeredUser.email})
            </div>
            <div>
              <strong>Status:</strong> Pending verification
            </div>
            <div>
              An administrator will review your institutional credentials before granting
              access. You can sign in once your account is approved.
            </div>
          </div>

          <Link to="/login" className="btn btn-primary btn-full">
            Go to Login
          </Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <h1 className="auth-heading">Create Account</h1>
      <p className="auth-subheading">Register as a Faculty Member or Club Head</p>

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
          <span className="form-label">Select Role</span>
          <div className="role-selector" role="group" aria-label="Account role">
            <button
              type="button"
              className={`role-option ${form.role === 'club_head' ? 'selected' : ''}`}
              onClick={() => updateField('role', 'club_head')}
            >
              Club Head
            </button>
            <button
              type="button"
              className={`role-option ${form.role === 'faculty' ? 'selected' : ''}`}
              onClick={() => updateField('role', 'faculty')}
            >
              Faculty
            </button>
          </div>
        </div>

        <div className="form-group">
          <label htmlFor="reg-name" className="form-label">
            Full Name
          </label>
          <input
            id="reg-name"
            type="text"
            className="form-input"
            maxLength={100}
            placeholder="Dr. Priya Nair"
            value={form.name}
            onChange={(e) => updateField('name', e.target.value)}
            required
          />
        </div>

        <div className="form-group">
          <label htmlFor="reg-inst-id" className="form-label">
            Institutional ID
          </label>
          <input
            id="reg-inst-id"
            type="text"
            className="form-input"
            maxLength={50}
            placeholder={form.role === 'club_head' ? 'CLB-208' : 'FAC-1042'}
            value={form.institutionalId}
            onChange={(e) => updateField('institutionalId', e.target.value)}
            required
          />
        </div>

        <div className="form-group">
          <label htmlFor="reg-dept" className="form-label">
            Department
          </label>
          <input
            id="reg-dept"
            type="text"
            className="form-input"
            maxLength={100}
            placeholder="Computer Science"
            value={form.department}
            onChange={(e) => updateField('department', e.target.value)}
            required
          />
        </div>

        {form.role === 'club_head' && (
          <div className="form-group">
            <label htmlFor="reg-club" className="form-label">
              Club Name
            </label>
            <input
              id="reg-club"
              type="text"
              className="form-input"
              maxLength={100}
              placeholder="Robotics Club"
              value={form.clubName}
              onChange={(e) => updateField('clubName', e.target.value)}
              required
            />
          </div>
        )}

        <div className="form-group">
          <label htmlFor="reg-email" className="form-label">
            Institutional Email
          </label>
          <input
            id="reg-email"
            type="email"
            className="form-input"
            placeholder="you@college.edu"
            value={form.email}
            onChange={(e) => updateField('email', e.target.value)}
            autoComplete="email"
            required
          />
        </div>

        <div className="form-group">
          <label htmlFor="reg-password" className="form-label">
            Password
          </label>
          <div className="password-field">
            <input
              id="reg-password"
              type={showPassword ? 'text' : 'password'}
              className="form-input password-input"
              placeholder="Minimum 8 characters"
              value={form.password}
              onChange={(e) => updateField('password', e.target.value)}
              autoComplete="new-password"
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
          <span className="form-helper">8 characters minimum (up to 72 UTF-8 bytes).</span>
        </div>

        <button
          type="submit"
          className="btn btn-primary btn-full"
          disabled={isSubmitting}
        >
          {isSubmitting ? 'Submitting Registration...' : 'Register'}
        </button>
      </form>

      <p className="auth-footer-text">
        Already have an approved account?{' '}
        <Link to="/login" className="auth-footer-link">
          Login here
        </Link>
      </p>
    </AuthLayout>
  );
}

export default RegisterPage;
