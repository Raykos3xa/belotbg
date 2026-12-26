import { useState } from 'react';
import type { Suit } from '../engine/types';
import {
  avatarGlyph,
  avatarIsRed,
  type AccountErrorCode,
  type AccountProfile,
  type ProfilePatch,
} from '../online/account';
import {
  AvatarPicker,
  PasswordInput,
  PasswordStrength,
  SuitPicker,
  formatDate,
  formatMonthYear,
  levelFor,
} from './AccountControls';
import { SUIT_GLYPH } from './Card';
import { translate, type Lang } from './i18n';

interface ProfileViewProps {
  lang: Lang;
  profile: AccountProfile;
  busy: boolean;
  error: AccountErrorCode | null;
  onUpdateProfile: (patch: ProfilePatch) => Promise<boolean>;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<boolean>;
  onLogout: () => void;
  onClearError: () => void;
}

export function ProfileView({
  lang,
  profile,
  busy,
  error,
  onUpdateProfile,
  onChangePassword,
  onLogout,
  onClearError,
}: ProfileViewProps) {
  const { stats } = profile;
  const [panel, setPanel] = useState<'none' | 'edit' | 'password'>('none');
  const [flash, setFlash] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState(profile.displayName);
  const [email, setEmail] = useState(profile.email ?? '');
  const [avatar, setAvatar] = useState(profile.avatar);
  const [favoriteSuit, setFavoriteSuit] = useState<Suit | null>(profile.favoriteSuit);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const winRate =
    stats.gamesPlayed > 0 ? Math.round((stats.gamesWon / stats.gamesPlayed) * 100) : 0;
  const level = levelFor(stats.gamesPlayed);
  const errorText = localError ?? (error ? translate(lang, `account.error.${error}`) : null);

  const clear = () => {
    if (localError) setLocalError(null);
    if (error) onClearError();
  };

  const resetPasswordFields = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowCurrent(false);
    setShowNew(false);
    setShowConfirm(false);
  };

  const closePanel = () => {
    setPanel('none');
    setLocalError(null);
    onClearError();
  };

  const openEdit = () => {
    setDisplayName(profile.displayName);
    setEmail(profile.email ?? '');
    setAvatar(profile.avatar);
    setFavoriteSuit(profile.favoriteSuit);
    setFlash(null);
    setLocalError(null);
    onClearError();
    setPanel('edit');
  };

  const openPassword = () => {
    resetPasswordFields();
    setFlash(null);
    setLocalError(null);
    onClearError();
    setPanel('password');
  };

  const saveProfile = async () => {
    setLocalError(null);
    if (!displayName.trim()) {
      setLocalError(translate(lang, 'account.error.invalid_display_name'));
      return;
    }
    const ok = await onUpdateProfile({
      displayName: displayName.trim(),
      email: email.trim() || null,
      avatar,
      favoriteSuit,
    });
    if (ok) {
      setPanel('none');
      setFlash(translate(lang, 'account.saved'));
    }
  };

  const savePassword = async () => {
    setLocalError(null);
    if (newPassword.length < 4) {
      setLocalError(translate(lang, 'account.error.weak_password'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setLocalError(translate(lang, 'account.error.password_mismatch'));
      return;
    }
    const ok = await onChangePassword(currentPassword, newPassword);
    if (ok) {
      resetPasswordFields();
      setPanel('none');
      setFlash(translate(lang, 'account.passwordChanged'));
    }
  };

  return (
    <div className="account-card is-logged-in">
      <div className="account-profile-head">
        <span className={`account-avatar ${avatarIsRed(profile.avatar) ? 'is-red' : ''}`}>
          {avatarGlyph(profile.avatar)}
        </span>
        <div className="account-profile-info">
          <span className="account-kicker">{translate(lang, 'account.playingAs')}</span>
          <strong>{profile.displayName}</strong>
          <span className="account-handle">
            @{profile.username}
            {profile.favoriteSuit && (
              <em className={profile.favoriteSuit === 'H' || profile.favoriteSuit === 'D' ? 'is-red' : ''}>
                {' '}
                {SUIT_GLYPH[profile.favoriteSuit]}
              </em>
            )}
          </span>
        </div>
        <button type="button" className="account-logout" onClick={onLogout}>
          {translate(lang, 'account.logout')}
        </button>
      </div>

      <div className="account-meta-row">
        <span className="account-level">
          {translate(lang, 'account.level')} {level + 1} · {translate(lang, `account.level.${level}`)}
        </span>
        <span>
          {translate(lang, 'account.memberSince')} {formatMonthYear(profile.createdAt, lang)}
        </span>
      </div>

      <div className="account-stats">
        <div className="account-stat">
          <b>{stats.gamesPlayed}</b>
          <span>{translate(lang, 'account.stats.games')}</span>
        </div>
        <div className="account-stat">
          <b>{stats.gamesWon}</b>
          <span>{translate(lang, 'account.stats.wins')}</span>
        </div>
        <div className="account-stat">
          <b>{winRate}%</b>
          <span>{translate(lang, 'account.winRate')}</span>
        </div>
        <div className="account-stat">
          <b>{stats.dealsPlayed}</b>
          <span>{translate(lang, 'account.stats.deals')}</span>
        </div>
      </div>

      <div className="account-record">
        <span>
          {translate(lang, 'account.stats.online')}:{' '}
          <b>
            {stats.onlineGamesWon}/{stats.onlineGamesPlayed}
          </b>
        </span>
        <span>
          {translate(lang, 'account.stats.local')}:{' '}
          <b>
            {stats.localGamesWon}/{stats.localGamesPlayed}
          </b>
        </span>
      </div>

      <div className="account-actions">
        <button
          type="button"
          className={`account-action ${panel === 'edit' ? 'is-on' : ''}`}
          onClick={() => (panel === 'edit' ? closePanel() : openEdit())}
        >
          {translate(lang, 'account.editProfile')}
        </button>
        <button
          type="button"
          className={`account-action ${panel === 'password' ? 'is-on' : ''}`}
          onClick={() => (panel === 'password' ? closePanel() : openPassword())}
        >
          {translate(lang, 'account.changePassword')}
        </button>
      </div>

      {flash && panel === 'none' && <p className="account-flash">{flash}</p>}
      {errorText && <p className="account-error">{errorText}</p>}

      {panel === 'edit' && (
        <form
          className="account-edit"
          onSubmit={(event) => {
            event.preventDefault();
            void saveProfile();
          }}
        >
          <div className="account-edit-grid">
            <label className="account-field">
              <span>{translate(lang, 'account.displayName')}</span>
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
            <label className="account-field">
              <span>{translate(lang, 'account.email')}</span>
              <input
                value={email}
                type="email"
                maxLength={120}
                placeholder={translate(lang, 'account.emailPlaceholder')}
                onChange={(event) => {
                  setEmail(event.target.value);
                  clear();
                }}
              />
            </label>
          </div>
          <div className="account-picker-block">
            <span className="account-picker-label">{translate(lang, 'account.avatar')}</span>
            <AvatarPicker lang={lang} value={avatar} onChange={setAvatar} />
          </div>
          <div className="account-picker-block">
            <span className="account-picker-label">
              {translate(lang, 'account.favoriteSuit')} <em>{translate(lang, 'account.optional')}</em>
            </span>
            <SuitPicker lang={lang} value={favoriteSuit} onChange={setFavoriteSuit} />
          </div>
          <div className="account-edit-actions">
            <button type="button" className="account-cancel" onClick={closePanel}>
              {translate(lang, 'account.cancel')}
            </button>
            <button
              type="submit"
              className="secondary-button account-save"
              disabled={busy || !displayName.trim()}
            >
              {busy ? translate(lang, 'account.busy') : translate(lang, 'account.save')}
            </button>
          </div>
        </form>
      )}

      {panel === 'password' && (
        <form
          className="account-edit account-password-form"
          onSubmit={(event) => {
            event.preventDefault();
            void savePassword();
          }}
        >
          <label className="account-field">
            <span>{translate(lang, 'account.currentPassword')}</span>
            <PasswordInput
              lang={lang}
              value={currentPassword}
              onChange={(value) => {
                setCurrentPassword(value);
                clear();
              }}
              placeholder={translate(lang, 'account.passwordPlaceholder')}
              autoComplete="current-password"
              show={showCurrent}
              onToggle={() => setShowCurrent((value) => !value)}
            />
          </label>
          <div className="account-edit-grid">
            <label className="account-field">
              <span>{translate(lang, 'account.newPassword')}</span>
              <PasswordInput
                lang={lang}
                value={newPassword}
                onChange={(value) => {
                  setNewPassword(value);
                  clear();
                }}
                placeholder={translate(lang, 'account.passwordPlaceholder')}
                autoComplete="new-password"
                show={showNew}
                onToggle={() => setShowNew((value) => !value)}
              />
            </label>
            <label className="account-field">
              <span>{translate(lang, 'account.confirmPassword')}</span>
              <PasswordInput
                lang={lang}
                value={confirmPassword}
                onChange={(value) => {
                  setConfirmPassword(value);
                  clear();
                }}
                placeholder={translate(lang, 'account.confirmPlaceholder')}
                autoComplete="new-password"
                show={showConfirm}
                onToggle={() => setShowConfirm((value) => !value)}
              />
            </label>
          </div>
          <PasswordStrength password={newPassword} lang={lang} />
          <div className="account-edit-actions">
            <button type="button" className="account-cancel" onClick={closePanel}>
              {translate(lang, 'account.cancel')}
            </button>
            <button
              type="submit"
              className="secondary-button account-save"
              disabled={busy || !currentPassword || !newPassword}
            >
              {busy ? translate(lang, 'account.busy') : translate(lang, 'account.save')}
            </button>
          </div>
        </form>
      )}

      <div className="account-recent">
        <span className="account-recent-title">{translate(lang, 'account.recent')}</span>
        {profile.recentGames.length === 0 ? (
          <p className="account-recent-empty">{translate(lang, 'account.recentEmpty')}</p>
        ) : (
          <ul>
            {profile.recentGames.slice(0, 4).map((game, index) => (
              <li key={`${game.at}-${index}`}>
                <em className={game.won ? 'is-win' : 'is-loss'}>
                  {translate(lang, game.won ? 'account.win' : 'account.loss')}
                </em>
                <span>
                  {translate(lang, `account.mode.${game.mode}`)} · {game.teamScore}:
                  {game.opponentScore}
                </span>
                <time>{formatDate(game.at, lang)}</time>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
