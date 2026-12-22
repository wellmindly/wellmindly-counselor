import React, { createContext, useContext, useState, useEffect } from 'react';
import { api, describeError, SESSION_EXPIRED_EVENT } from '../api';

interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  timezone?: string;
  counselorProfile?: any;
}

interface AuthContextType {
  token: string | null;
  user: User | null;
  profile: any | null;
  login: (token: string, userData: User) => void;
  logout: () => void;
  refreshProfile: () => Promise<void>;
  loading: boolean;
  /** True when the last profile load failed for a reason other than an expired session. */
  profileError: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(localStorage.getItem('counselor_token'));
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<any | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [profileError, setProfileError] = useState(false);

  const refreshProfile = async () => {
    if (!localStorage.getItem('counselor_token')) {
      setLoading(false);
      return;
    }
    try {
      const res = await api.get('/counselors/me/profile');
      if (res.data.success) {
        setProfile(res.data.data);
        setUser(res.data.data.user);
        setProfileError(false);
      } else {
        setProfileError(true);
      }
    } catch (err) {
      // Status or code only: the full error object carries request details.
      console.warn('Could not load profile:', describeError(err));
      setProfileError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshProfile();
  }, [token]);

  const login = (newToken: string, userData: User) => {
    localStorage.setItem('counselor_token', newToken);
    setToken(newToken);
    setUser(userData);
    refreshProfile();
  };

  const logout = () => {
    localStorage.removeItem('counselor_token');
    setToken(null);
    setUser(null);
    setProfile(null);
    setProfileError(false);
  };

  // The api interceptor has already dropped the dead token; clear the in-memory
  // copy too so ProtectedLayout sends the counselor back to /login.
  useEffect(() => {
    const onExpired = () => logout();
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, []);

  return (
    <AuthContext.Provider value={{ token, user, profile, login, logout, refreshProfile, loading, profileError }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
