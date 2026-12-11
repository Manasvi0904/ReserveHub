import { createContext } from 'react';

export const AuthContext = createContext(null);

export const getDefaultRouteForRole = (role) => {
  if (role === 'admin') {
    return '/admin/dashboard';
  }
  if (role === 'faculty' || role === 'club_head') {
    return '/dashboard';
  }
  return '/';
};

export const formatRoleLabel = (role) => {
  if (role === 'club_head') return 'Club Head';
  if (role === 'faculty') return 'Faculty';
  if (role === 'admin') return 'Administrator';
  return 'User';
};
