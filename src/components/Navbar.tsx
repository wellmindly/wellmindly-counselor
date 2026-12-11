import React, { useState, useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { resolveAvatarUrl } from '../api';
import { LayoutDashboard, Calendar, Video, Users, User, LogOut, HeartHandshake, ChevronDown } from 'lucide-react';

export const Navbar: React.FC = () => {
  const { user, profile, logout } = useAuth();
  const location = useLocation();
  const [imgFailed, setImgFailed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const rawAvatarUrl = profile?.avatarUrl || user?.counselorProfile?.avatarUrl;
  const avatarUrl = resolveAvatarUrl(rawAvatarUrl);

  useEffect(() => {
    setImgFailed(false);
  }, [avatarUrl]);

  // The account menu closes on a page change, an outside press or Escape.
  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointer = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        menuRef.current?.querySelector('button')?.focus();
      }
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('touchstart', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('touchstart', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const fullName = `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim();

  // shortLabel feeds the phone tab row, where five full labels cannot fit.
  const navItems = [
    { label: 'Dashboard', shortLabel: 'Home', path: '/', icon: LayoutDashboard },
    { label: 'Availability', shortLabel: 'Availability', path: '/availability', icon: Calendar },
    { label: 'Sessions', shortLabel: 'Sessions', path: '/sessions', icon: Video },
    { label: 'Student History', shortLabel: 'Students', path: '/students', icon: Users },
    { label: 'My Profile', shortLabel: 'Profile', path: '/profile', icon: User },
  ];

  return (
    <header className="bg-white border-b border-ink-200 sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between h-14 items-center gap-3">
          {/* Brand */}
          <Link to="/" className="flex items-center gap-2.5 min-h-11 rounded-lg">
            <div className="w-9 h-9 rounded-xl bg-plum-50 border border-plum-100 flex items-center justify-center text-plum-600">
              <HeartHandshake className="w-5 h-5" />
            </div>
            <div className="leading-tight">
              <span className="block text-base font-semibold text-ink-900">WellMindly</span>
              <span className="block text-2xs text-ink-600">Counselor Portal</span>
            </div>
          </Link>

          {/* Page navigation (desktop) */}
          <nav className="hidden lg:flex gap-1" aria-label="Primary">
            {navItems.map((item) => {
              const isActive = location.pathname === item.path;
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex items-center min-h-11 px-3.5 rounded-xl text-sm transition-colors ${
                    isActive
                      ? 'bg-plum-50 text-plum-700 font-semibold'
                      : 'text-ink-600 hover:bg-ink-100 hover:text-ink-900 font-medium'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* One account menu: profile and logout. Cookie preferences live in the
              page footer. */}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label="Account menu"
              className="flex items-center gap-2 min-h-11 pl-1 pr-2 rounded-xl hover:bg-ink-100 transition-colors cursor-pointer"
            >
              {avatarUrl && !imgFailed ? (
                <img
                  src={avatarUrl}
                  alt=""
                  className="w-9 h-9 rounded-full object-cover border border-plum-200 shrink-0"
                  onError={() => setImgFailed(true)}
                />
              ) : (
                <div className="w-9 h-9 rounded-full bg-plum-100 text-plum-700 font-semibold text-xs flex items-center justify-center shrink-0">
                  {user?.firstName?.[0] || 'C'}{user?.lastName?.[0] || ''}
                </div>
              )}
              <span className="hidden sm:block text-sm font-medium text-ink-800">{user?.firstName}</span>
              <ChevronDown className={`w-4 h-4 text-ink-500 transition-transform ${menuOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
            </button>
            {menuOpen && (
              <div
                role="menu"
                aria-label="Account"
                className="absolute right-0 mt-1 w-60 rounded-2xl border border-ink-200 bg-white p-1.5 shadow-md"
              >
                <div className="px-3 py-2 border-b border-ink-100 mb-1">
                  <p className="text-sm font-semibold text-ink-900 truncate">{fullName}</p>
                  <p className="text-xs text-ink-600 truncate">{user?.email}</p>
                </div>
                <Link
                  to="/profile"
                  role="menuitem"
                  className="flex items-center gap-2.5 min-h-11 px-3 rounded-xl text-sm text-ink-800 hover:bg-ink-100"
                >
                  <User className="w-4 h-4 text-ink-500" aria-hidden="true" />
                  My Profile
                </Link>
                <button
                  type="button"
                  role="menuitem"
                  onClick={logout}
                  aria-label="Logout"
                  className="w-full flex items-center gap-2.5 min-h-11 px-3 rounded-xl text-sm text-ink-800 hover:bg-coral-50 hover:text-coral-700 cursor-pointer"
                >
                  <LogOut className="w-4 h-4 text-ink-500" aria-hidden="true" />
                  Logout
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Phone and tablet navigation: the desktop links are `hidden lg:flex`, so
          below 1024px this row is the only way between pages. */}
      <nav className="lg:hidden border-t border-ink-100 flex" aria-label="Primary">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = location.pathname === item.path;
          return (
            <Link
              key={item.path}
              to={item.path}
              aria-current={isActive ? 'page' : undefined}
              className={`flex-auto sm:flex-1 flex flex-col items-center justify-center min-h-14 px-1 py-1.5 text-2xs font-medium transition-colors ${
                isActive ? 'text-plum-700 font-semibold border-t-2 border-plum-500 -mt-px' : 'text-ink-600 hover:text-ink-900'
              }`}
            >
              <Icon className={`w-5 h-5 mb-0.5 ${isActive ? 'text-plum-600' : 'text-ink-500'}`} aria-hidden="true" />
              {/* Content-sized items: at 320 px equal fifths cut "Availability" short. */}
              <span className="whitespace-nowrap">{item.shortLabel}</span>
            </Link>
          );
        })}
      </nav>
    </header>
  );
};
