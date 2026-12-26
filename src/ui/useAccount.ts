import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AccountErrorCode,
  AccountProfile,
  LocalGameResult,
  ProfilePatch,
  RegisterExtras,
} from '../online/account';

const STORAGE_KEY = 'belot.account.v1';

function readStoredToken(): string | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: unknown };
    return typeof parsed.token === 'string' && parsed.token ? parsed.token : null;
  } catch {
    return null;
  }
}

function writeStoredToken(token: string | null): void {
  try {
    if (token) window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ token }));
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

async function postJson(
  path: string,
  body: unknown,
  token?: string | null,
): Promise<{ status: number; data: Record<string, unknown> | null }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(path, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  let data: Record<string, unknown> | null = null;
  try {
    data = (await response.json()) as Record<string, unknown>;
  } catch {
    data = null;
  }
  return { status: response.status, data };
}

function asProfile(value: unknown): AccountProfile | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Partial<AccountProfile>;
  if (typeof candidate.id !== 'string' || typeof candidate.username !== 'string') return null;
  if (!candidate.stats || typeof candidate.stats !== 'object') return null;
  return candidate as AccountProfile;
}

/**
 * Потребителски акаунт в браузъра: вход/регистрация, автоматично възстановяване
 * на сесията от localStorage и записване на локални резултати.
 */
export function useAccount() {
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AccountErrorCode | null>(null);
  const [ready, setReady] = useState(false);
  const tokenRef = useRef<string | null>(null);
  tokenRef.current = token;

  useEffect(() => {
    let cancelled = false;
    const stored = readStoredToken();
    if (!stored) {
      setReady(true);
      return;
    }
    (async () => {
      try {
        const response = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${stored}` },
        });
        if (cancelled) return;
        if (response.ok) {
          const data = (await response.json()) as { profile?: unknown };
          const next = asProfile(data.profile);
          if (next) {
            setToken(stored);
            setProfile(next);
          } else {
            writeStoredToken(null);
          }
        } else if (response.status === 401) {
          writeStoredToken(null);
        } else {
          setError('connection');
        }
      } catch {
        if (!cancelled) setError('connection');
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const authenticate = useCallback(
    async (
      path: '/api/auth/register' | '/api/auth/login',
      username: string,
      password: string,
      extras?: RegisterExtras,
    ) => {
      setBusy(true);
      setError(null);
      try {
        const { status, data } = await postJson(path, { username, password, ...(extras ?? {}) });
        if (status >= 200 && status < 300 && data && typeof data.token === 'string') {
          const next = asProfile(data.profile);
          if (next) {
            writeStoredToken(data.token);
            setToken(data.token);
            setProfile(next);
            return true;
          }
        }
        const code =
          data && typeof data.error === 'string'
            ? (data.error as AccountErrorCode)
            : status === 401
              ? 'invalid_credentials'
              : 'generic';
        setError(code);
        return false;
      } catch {
        setError('connection');
        return false;
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  const register = useCallback(
    (username: string, password: string, extras?: RegisterExtras) =>
      authenticate('/api/auth/register', username, password, extras),
    [authenticate],
  );

  const login = useCallback(
    (username: string, password: string) => authenticate('/api/auth/login', username, password),
    [authenticate],
  );

  const logout = useCallback(() => {
    const current = tokenRef.current;
    writeStoredToken(null);
    setToken(null);
    setProfile(null);
    setError(null);
    if (current) {
      void postJson('/api/auth/logout', {}, current).catch(() => {
        // изходът е локален дори при липса на връзка
      });
    }
  }, []);

  const refresh = useCallback(async () => {
    const current = tokenRef.current;
    if (!current) return;
    try {
      const response = await fetch('/api/auth/me', { headers: { Authorization: `Bearer ${current}` } });
      if (!response.ok) return;
      const next = asProfile((await response.json()).profile);
      if (next && tokenRef.current === current) setProfile(next);
    } catch {
      // Keep the last known profile while offline.
    }
  }, []);

  const recordLocalResult = useCallback(async (result: LocalGameResult) => {
    const current = tokenRef.current;
    if (!current) return;
    try {
      const { status, data } = await postJson('/api/account/local-result', result, current);
      if (status >= 200 && status < 300 && data) {
        const next = asProfile(data.profile);
        if (next && tokenRef.current === current) setProfile(next);
      }
    } catch {
      // резултатът ще бъде пропуснат, ако няма връзка
    }
  }, []);

  const updateProfile = useCallback(async (patch: ProfilePatch): Promise<boolean> => {
    const current = tokenRef.current;
    if (!current) return false;
    setBusy(true);
    setError(null);
    try {
      const { status, data } = await postJson('/api/account/profile', patch, current);
      if (status >= 200 && status < 300 && data) {
        const next = asProfile(data.profile);
        if (next) {
          setProfile(next);
          return true;
        }
      }
      const code =
        data && typeof data.error === 'string'
          ? (data.error as AccountErrorCode)
          : status === 401
            ? 'unauthorized'
            : 'generic';
      setError(code);
      return false;
    } catch {
      setError('connection');
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string): Promise<boolean> => {
      const current = tokenRef.current;
      if (!current) return false;
      setBusy(true);
      setError(null);
      try {
        const { status, data } = await postJson(
          '/api/account/password',
          { currentPassword, newPassword },
          current,
        );
        if (status >= 200 && status < 300 && data) {
          const next = asProfile(data.profile);
          if (next) setProfile(next);
          return true;
        }
        const code =
          data && typeof data.error === 'string'
            ? (data.error as AccountErrorCode)
            : status === 401
              ? 'unauthorized'
              : 'generic';
        setError(code);
        return false;
      } catch {
        setError('connection');
        return false;
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  const clearError = useCallback(() => setError(null), []);

  return {
    profile,
    token,
    busy,
    error,
    ready,
    register,
    login,
    logout,
    recordLocalResult,
    refresh,
    updateProfile,
    changePassword,
    clearError,
  };
}
