import { CalendarDays } from 'lucide-react';
import { Link } from 'react-router-dom';
import AuthWaves from '../components/illustrations/AuthWaves.jsx';
import './AuthLayout.css';

function AuthLayout({ children }) {
  return (
    <main className="auth-layout">
      <div className="auth-inner">
        <Link to="/" className="auth-brand">
          <span className="auth-brand-icon" aria-hidden="true">
            <CalendarDays size={22} />
          </span>
          <span>ReserveHub</span>
        </Link>

        <section className="card auth-card">{children}</section>
      </div>

      <AuthWaves />
    </main>
  );
}

export default AuthLayout;
