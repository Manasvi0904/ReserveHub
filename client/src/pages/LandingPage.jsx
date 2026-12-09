import { CalendarClock } from 'lucide-react';
import './LandingPage.css';

function LandingPage() {
  return (
    <main className="landing flex-center">
      <section className="landing-card">
        <div className="landing-icon flex-center">
          <CalendarClock size={24} aria-hidden="true" />
        </div>
        <h1 className="landing-title">ReserveHub</h1>
        <p className="landing-subtitle">Smart Resource Reservation System</p>
        <p className="landing-note">
          Phase 1 environment initialized. Resource browsing, availability
          checks, and one-hour slot bookings are planned for upcoming phases.
        </p>
      </section>
    </main>
  );
}

export default LandingPage;
