import { useState, useEffect } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X, LogOut } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { useAuth } from '../contexts/AuthContext';

export function Layout({ children }) {
  const { user, signOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  const handleSignOut = async () => {
    await signOut();
    navigate('/');
  };

  return (
    <>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <header className="site-header">
        <div className="container header-inner">
          <Link to="/" className="brand-link" aria-label="SnapCut AI home">
            <BrandLogo />
          </Link>

          <nav className="nav-desktop" aria-label="Primary navigation">
            <NavLink to="/pricing" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
              Pricing
            </NavLink>
            {user ? (
              <>
                <NavLink to="/app" end className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                  Remove background
                </NavLink>
                <NavLink to="/app/history" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                  History
                </NavLink>
                <NavLink to="/app/account" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                  Account
                </NavLink>
                <div className="nav-actions">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={handleSignOut}>
                    <LogOut size={15} aria-hidden="true" />
                    Sign out
                  </button>
                </div>
              </>
            ) : (
              <div className="nav-actions">
                <Link to="/login" className="btn btn-secondary btn-sm">
                  Sign in
                </Link>
                <Link to="/signup" className="btn btn-primary btn-sm">
                  Start removing backgrounds
                </Link>
              </div>
            )}
          </nav>

          <button
            type="button"
            className="mobile-menu-btn"
            aria-expanded={menuOpen}
            aria-controls="mobile-nav"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            {menuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
          </button>
        </div>

        <nav
          id="mobile-nav"
          className={`nav-mobile${menuOpen ? ' open' : ''}`}
          aria-label="Mobile navigation"
        >
          <div className="nav-mobile-list">
            <NavLink to="/pricing" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
              Pricing
            </NavLink>
            {user ? (
              <>
                <NavLink to="/app" end className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                  Remove background
                </NavLink>
                <NavLink to="/app/history" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                  History
                </NavLink>
                <NavLink to="/app/account" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                  Account
                </NavLink>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ marginTop: 8, justifyContent: 'flex-start' }}
                  onClick={handleSignOut}
                >
                  <LogOut size={15} aria-hidden="true" />
                  Sign out
                </button>
              </>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
                <Link to="/login" className="btn btn-secondary btn-full">
                  Sign in
                </Link>
                <Link to="/signup" className="btn btn-primary btn-full">
                  Start removing backgrounds
                </Link>
              </div>
            )}
          </div>
        </nav>
      </header>

      <main id="main-content" className="main-content">
        <div className="container">{children}</div>
      </main>

      <footer className="site-footer">
        <div className="container footer-inner">
          <div>SnapCut AI. Focused image background removal.</div>
          <div className="footer-links">
            <Link to="/pricing">Pricing</Link>
            <Link to="/privacy">Privacy policy</Link>
            <Link to="/terms">Terms and conditions</Link>
          </div>
        </div>
      </footer>
    </>
  );
}
