import { useState } from 'react';
import type { Suit } from '../engine/types';
import type {
  AccountErrorCode,
  AccountProfile,
  ProfilePatch,
  RegisterExtras,
} from '../online/account';
import { AvatarPicker, PasswordInput, PasswordStrength, SuitPicker } from './AccountControls';
import { ProfileView } from './AccountProfileView';
import { translate, type Lang } from './i18n';

export interface AccountPanelProps {
  initialMode?: 'login' | 'register';
  lang: Lang;
  profile: AccountProfile | null;
  busy: boolean;
  error: AccountErrorCode | null;
  ready: boolean;
  onLogin: (username: string, password: string) => Promise<boolean>;
  onRegister: (
    username: string,
    password: string,
    extras?: RegisterExtras,
  ) => Promise<boolean>;
  onUpdateProfile: (patch: ProfilePatch) => Promise<boolean>;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<boolean>;
  onLogout: () => void;
  onClearError: () => void;
}

export function AccountPanel({
  initialMode = 'login',
  lang,
  profile,
  busy,
  error,
  ready,
  onLogin,
  onRegister,
  onUpdateProfile,
  onChangePassword,
  onLogout,
  onClearError,
}: AccountPanelProps) {
  const [mode, setMode] = useState(initialMode);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [avatar, setAvatar] = useState('spade');
  const [favoriteSuit, setFavoriteSuit] = useState<Suit | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  if (profile) {
    return (
      <ProfileView
        lang={lang}
        profile={profile}
        busy={busy}
        error={error}
        onUpdateProfile={onUpdateProfile}
        onChangePassword={onChangePassword}
        onLogout={onLogout}
        onClearError={onClearError}
      />
    );
  }

  const clear = () => {
    if (localError) setLocalError(null);
    if (error) onClearError();
  };

  const switchMode = (next: 'login' | 'register') => {
    setMode(next);
    setLocalError(null);
    setConfirm('');
    setShowPassword(false);
    setShowConfirm(false);
    onClearError();
  };

  const resetForm = () => {
    setMode('login');
    setAvatar('spade');
    setUsername('');
    setPassword('');
    setConfirm('');
    setDisplayName('');
    setEmail('');
    setFavoriteSuit(null);
    setShowPassword(false);
    setShowConfirm(false);
    setLocalError(null);
  };

  const submit = async () => {
    if (busy || !ready || !username.trim() || !password) return;
    setLocalError(null);
    if (mode === 'register') {
      if (password !== confirm) {
        setLocalError(translate(lang, 'account.error.password_mismatch'));
        return;
      }
      const extras: RegisterExtras = {
        displayName: displayName.trim() || undefined,
        email: email.trim() || undefined,
        avatar,
        favoriteSuit,
      };
      const ok = await onRegister(username, password, extras);
      if (ok) resetForm();
      return;
    }
    const ok = await onLogin(username, password);
    if (ok) resetForm();
  };

  const errorText = localError ?? (error ? translate(lang, `account.error.${error}`) : null);
  const canSubmit =
    !busy && ready && !!username.trim() && !!password && (mode === 'login' || !!confirm);

  return (
    <div className="account-card">
      <div className="account-head">
        <div>
          <span className="account-title">{translate(lang, 'account.title')}</span>
          <p className="account-sub">{translate(lang, 'account.subtitle')}</p>
        </div>
        <div className="account-tabs">
          <button
            type="button"
            className={mode === 'login' ? 'is-on' : ''}
            onClick={() => switchMode('login')}
          >
            {translate(lang, 'account.login')}
          </button>
          <button
            type="button"
            className={mode === 'register' ? 'is-on' : ''}
            onClick={() => switchMode('register')}
          >
            {translate(lang, 'account.register')}
          </button>
        </div>
      </div>

      <form
        className={`account-form ${mode === 'register' ? 'is-register' : ''}`}
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <label className="account-field">
          <span>{translate(lang, 'account.username')}</span>
          <input
            value={username}
            autoComplete="username"
            maxLength={20}
            placeholder={translate(lang, 'account.usernamePlaceholder')}
            onChange={(event) => {
              setUsername(event.target.value);
              clear();
            }}
          />
        </label>

        {mode === 'register' && (
          <label className="account-field">
            <span>{translate(lang, 'account.displayName')} ({translate(lang, 'account.optional')})</span>
            <input
              value={displayName}
              maxLength={20}
              placeholder={translate(lang, 'account.displayNamePlaceholder')}
              onChange={(event) => {
                setDisplayName(event.target.value);
                clear();
              }}
            />
          </label>
        )}

        {mode === 'register' && (
          <label className="account-field account-field-wide">
            <span>{translate(lang, 'account.email')}</span>
            <input
              value={email}
              type="email"
              autoComplete="email"
              maxLength={120}
              placeholder={translate(lang, 'account.emailPlaceholder')}
              onChange={(event) => {
                setEmail(event.target.value);
                clear();
              }}
            />
          </label>
        )}

        <label className="account-field">
          <span>{translate(lang, 'account.password')}</span>
          <PasswordInput
            lang={lang}
            value={password}
            onChange={(value) => {
              setPassword(value);
              clear();
            }}
            placeholder={translate(lang, 'account.passwordPlaceholder')}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            show={showPassword}
            onToggle={() => setShowPassword((value) => !value)}
          />
        </label>

        {mode === 'register' && (
          <>
            <label className="account-field">
              <span>{translate(lang, 'account.confirmPassword')}</span>
              <PasswordInput
                lang={lang}
                value={confirm}
                onChange={(value) => {
                  setConfirm(value);
                  clear();
                }}
                placeholder={translate(lang, 'account.confirmPlaceholder')}
                autoComplete="new-password"
                show={showConfirm}
                onToggle={() => setShowConfirm((value) => !value)}
              />
            </label>
            <div className="account-strength-row">
              <PasswordStrength password={password} lang={lang} />
            </div>
            <div className="account-picker-block">
              <span className="account-picker-label">{translate(lang, 'account.avatar')}</span>
              <AvatarPicker
                lang={lang}
                value={avatar}
                onChange={(value) => {
                  setAvatar(value);
                  clear();
                }}
              />
            </div>
            <div className="account-picker-block">
              <span className="account-picker-label">
                {translate(lang, 'account.favoriteSuit')}{' '}
                <em>{translate(lang, 'account.optional')}</em>
              </span>
              <SuitPicker
                lang={lang}
                value={favoriteSuit}
                onChange={(value) => {
                  setFavoriteSuit(value);
                  clear();
                }}
              />
            </div>
          </>
        )}

        <button className="secondary-button account-submit" type="submit" disabled={!canSubmit}>
          {busy
            ? translate(lang, 'account.busy')
            : translate(lang, mode === 'login' ? 'account.loginButton' : 'account.registerButton')}
        </button>
      </form>

      {errorText && <p className="account-error" role="alert">{errorText}</p>}
      <p className="account-note">
        {translate(lang, mode === 'register' ? 'account.emailNote' : 'account.guestHint')}
      </p>
    </div>
  );
}
