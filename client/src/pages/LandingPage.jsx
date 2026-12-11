import { Building2, CalendarClock, ClipboardCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import HeroCalendarIllustration from '../components/illustrations/HeroCalendarIllustration.jsx';
import Navbar from '../components/layout/Navbar.jsx';
import { getDefaultRouteForRole } from '../context/authContext.js';
import { useAuth } from '../hooks/useAuth.js';
import './LandingPage.css';

const FEATURES = [
  {
    title: 'Browse Resources',
    description:
      'Explore campus seminar halls, study rooms for placement training, computer labs, auditoriums, and equipment with verified capacities.',
    icon: Building2,
  },
  {
    title: 'Book Slots',
    description:
      'Check live date-specific availability across 12 fixed one-hour slots daily (08:00–20:00 IST) and submit requests with purpose details.',
    icon: CalendarClock,
  },
  {
    title: 'Manage Bookings',
    description:
      'Track pending, approved, and rejected requests in one place, receive administrator approvals, and cancel upcoming slots effortlessly.',
    icon: ClipboardCheck,
  },
];

function LandingPage() {
  const { isAuthenticated, user } = useAuth();
  const getStartedPath = isAuthenticated
    ? getDefaultRouteForRole(user?.role)
    : '/register';

  return (
    <div id="top" className="landing-page">
      <Navbar />

      <main>
        <section className="landing-hero">
          <div className="container hero-grid">
            <div>
              <span className="hero-eyebrow">Smart Campus Resource Reservation</span>
              <h1 className="hero-title">Reserve Campus Resources Easily</h1>
              <p className="hero-description">
                A centralized campus scheduling platform for faculty and student club
                heads to check room availability, book one-hour time slots, and manage
                reservations with transparent administrator approvals.
              </p>

              <div className="hero-actions">
                <Link to={getStartedPath} className="btn btn-primary hero-btn">
                  Get Started
                </Link>
                <a href="#about" className="btn btn-outline hero-btn">
                  Learn More
                </a>
              </div>
            </div>

            <div className="hero-visual">
              <HeroCalendarIllustration />
            </div>
          </div>
        </section>

        <section id="about" className="features-section">
          <div className="container">
            <div className="section-header">
              <h2 className="section-title">Streamlined Campus Scheduling</h2>
              <p className="section-subtitle">
                Prevent overlapping approvals and reserve shared spaces across departments
                in three simple steps.
              </p>
            </div>

            <div className="features-grid">
              {FEATURES.map((feature) => {
                const Icon = feature.icon;
                return (
                  <article key={feature.title} className="card feature-card">
                    <div className="feature-icon" aria-hidden="true">
                      <Icon size={22} />
                    </div>
                    <h3 className="feature-title">{feature.title}</h3>
                    <p className="feature-text">{feature.description}</p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="container">
          ReserveHub — Campus Resource Reservation &amp; Approval Management System
        </div>
      </footer>
    </div>
  );
}

export default LandingPage;
