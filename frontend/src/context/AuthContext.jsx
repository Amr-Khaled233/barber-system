import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { api, TOKEN_KEY, REFRESH_KEY, BRANCH_KEY } from '../api/client.js';
import { useI18n } from '../i18n/index.jsx';
import { useTheme } from '../theme/ThemeProvider.jsx';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [permissions, setPermissions] = useState([]);
  const [branches, setBranches] = useState([]);
  const [activeBranchId, setActiveBranchIdState] = useState(
    () => localStorage.getItem(BRANCH_KEY) || 'all',
  );
  const [loading, setLoading] = useState(true);

  const { setLang } = useI18n();
  const { setTheme } = useTheme();

  /** Adopt the preferences stored on the user's profile. */
  const applyPreferences = useCallback(
    (profile) => {
      if (profile?.language) setLang(profile.language);
      if (profile?.theme) setTheme(profile.theme);
    },
    [setLang, setTheme],
  );

  const loadSession = useCallback(async () => {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const { data } = await api.get('/auth/me');
      setUser(data.user);
      setPermissions(data.permissions ?? []);
      setBranches(data.branches ?? []);
      applyPreferences(data.user);
    } catch {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(REFRESH_KEY);
    } finally {
      setLoading(false);
    }
  }, [applyPreferences]);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  const login = useCallback(
    async (email, password) => {
      const { data } = await api.post('/auth/login', { email, password });

      localStorage.setItem(TOKEN_KEY, data.accessToken);
      localStorage.setItem(REFRESH_KEY, data.refreshToken);

      setUser(data.user);
      setPermissions(data.permissions ?? []);
      setBranches(data.branches ?? []);
      applyPreferences(data.user);

      // An owner starts on "all branches"; everyone else lands on theirs.
      const initialBranch =
        data.user.role === 'SUPER_ADMIN'
          ? 'all'
          : data.user.primaryBranchId ?? data.branches?.[0]?.id ?? 'all';
      localStorage.setItem(BRANCH_KEY, initialBranch);
      setActiveBranchIdState(initialBranch);

      return data.user;
    },
    [applyPreferences],
  );

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout', { refreshToken: localStorage.getItem(REFRESH_KEY) });
    } catch {
      // Logging out locally matters more than the server acknowledging it.
    }
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(REFRESH_KEY);
    localStorage.removeItem(BRANCH_KEY);
    setUser(null);
    setPermissions([]);
    setBranches([]);
  }, []);

  const setActiveBranchId = useCallback((branchId) => {
    localStorage.setItem(BRANCH_KEY, branchId);
    setActiveBranchIdState(branchId);
  }, []);

  const updatePreferences = useCallback(async (prefs) => {
    const { data } = await api.patch('/auth/me/preferences', prefs);
    setUser(data.user);
    return data.user;
  }, []);

  const can = useCallback((permission) => permissions.includes(permission), [permissions]);
  const canAny = useCallback(
    (...list) => list.some((p) => permissions.includes(p)),
    [permissions],
  );

  const value = useMemo(
    () => ({
      user,
      permissions,
      branches,
      activeBranchId,
      activeBranch: branches.find((b) => b.id === activeBranchId) ?? null,
      loading,
      isAuthenticated: Boolean(user),
      isSuperAdmin: user?.role === 'SUPER_ADMIN',
      login,
      logout,
      can,
      canAny,
      setActiveBranchId,
      updatePreferences,
      refresh: loadSession,
    }),
    [
      user, permissions, branches, activeBranchId, loading,
      login, logout, can, canAny, setActiveBranchId, updatePreferences, loadSession,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
