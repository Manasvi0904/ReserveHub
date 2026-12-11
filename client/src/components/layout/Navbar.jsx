import { useState } from 'react';
import { CalendarDays, Menu, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getDefaultRouteForRole } from '../../context/authContext.js';
import { useAuth } from '../../hooks/useAuth.js';
import './Navbar.css';

function Navbar() {
  const { isAuthenticated, user } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  const closeMenu = () => setMenuOpen(false);

  return (
    <header className="public-navbar">
      <div className="container public-navbar-inner">
        <Link to="/" className="brand-link" onClick={closeMenu}>
          <span className="brand-icon-box" aria-hidden="true">
            <CalendarDays size={19} />
          </span>
          <span>ReserveHub</span>
        </Link>

        <button
          type="button"
          className="public-nav-toggle"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-label="Toggle navigation menu"
        >
          {menuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
        </button>

        <nav
          className={`public-nav-links ${menuOpen ? 'open' : ''}`}
          aria-label="Primary navigation"
        >
          <a href="#top" className="public-nav-link" onClick={closeMenu}>
            Home
          </a>
          <a href="#about" className="public-nav-link" onClick={closeMenu}>
            About
          </a>
          {isAuthenticated ? (
            <Link
              to={getDefaultRouteForRole(user?.role)}
              className="public-nav-cta"
              onClick={closeMenu}
            >
              Dashboard
            </Link>
          ) : (
            <>
              <Link to="/login" className="public-nav-link" onClick={closeMenu}>
                Login
              </Link>
              <Link to="/register" className="public-nav-cta" onClick={closeMenu}>
                Register
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}

export default Navbar;
