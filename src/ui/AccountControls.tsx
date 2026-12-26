import type { Suit } from '../engine/types';
import { AVATARS, FAVORITE_SUITS, avatarIsRed } from '../online/account';
import { SUIT_GLYPH } from './Card';
import { translate, type Lang } from './i18n';

export function formatDate(value: string, lang: Lang): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(lang === 'bg' ? 'bg-BG' : 'en-GB', {
    day: '2-digit',
    month: 'short',
  });
}

export function formatMonthYear(value: string, lang: Lang): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(lang === 'bg' ? 'bg-BG' : 'en-GB', {
    month: 'long',
    year: 'numeric',
  });
}

const LEVEL_THRESHOLDS = [0, 5, 15, 40, 100];

export function levelFor(gamesPlayed: number): number {
  let level = 0;
  for (let index = 0; index < LEVEL_THRESHOLDS.length; index++) {
    if (gamesPlayed >= LEVEL_THRESHOLDS[index]!) level = index;
  }
  return level;
}

function passwordScore(password: string): number {
  if (!password) return 0;
  let score = 0;
  if (password.length >= 4) score += 1;
  if (password.length >= 8) score += 1;
  if (/[A-Za-zА-Яа-я]/.test(password) && /\d/.test(password)) score += 1;
  if (
    /[^A-Za-zА-Яа-я0-9]/.test(password) ||
    (/[a-z]/.test(password) && /[A-Z]/.test(password))
  ) {
    score += 1;
  }
  if (password.length >= 12) score += 1;
  return Math.min(score, 5);
}

export function PasswordStrength({ password, lang }: { password: string; lang: Lang }) {
  if (!password) return null;
  const score = passwordScore(password);
  const level = score <= 1 ? 'weak' : score <= 3 ? 'medium' : 'strong';
  const bars = level === 'weak' ? 1 : level === 'medium' ? 2 : 3;
  return (
    <div className={`password-strength is-${level}`}>
      <span className="password-strength-label">
        {translate(lang, 'account.strength.label')}:{' '}
        <b>{translate(lang, `account.strength.${level}`)}</b>
      </span>
      <span className="password-strength-bars" aria-hidden="true">
        {[0, 1, 2].map((index) => (
          <i key={index} className={index < bars ? 'is-on' : ''} />
        ))}
      </span>
    </div>
  );
}

export function PasswordInput({
  value,
  onChange,
  placeholder,
  autoComplete,
  show,
  onToggle,
  lang,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  autoComplete: string;
  show: boolean;
  onToggle: () => void;
  lang: Lang;
}) {
  return (
    <span className="account-input-wrap">
      <input
        value={value}
        type={show ? 'text' : 'password'}
        autoComplete={autoComplete}
        maxLength={100}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
      <button
        type="button"
        className="account-eye"
        onClick={onToggle}
        aria-pressed={show}
        aria-label={translate(lang, show ? 'account.hide' : 'account.show')}
      >
        {translate(lang, show ? 'account.hide' : 'account.show')}
      </button>
    </span>
  );
}

export function AvatarPicker({
  lang,
  value,
  onChange,
}: {
  lang: Lang;
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="avatar-picker" role="group" aria-label={translate(lang, 'account.avatar')}>
      {AVATARS.map((avatar) => (
        <button
          key={avatar.id}
          type="button"
          className={`avatar-choice ${avatarIsRed(avatar.id) ? 'is-red' : ''} ${value === avatar.id ? 'is-on' : ''}`}
          aria-pressed={value === avatar.id}
          aria-label={avatar.id}
          onClick={() => onChange(avatar.id)}
        >
          {avatar.glyph}
        </button>
      ))}
    </div>
  );
}

export function SuitPicker({
  lang,
  value,
  onChange,
}: {
  lang: Lang;
  value: Suit | null;
  onChange: (suit: Suit | null) => void;
}) {
  return (
    <div className="suit-picker" role="group" aria-label={translate(lang, 'account.favoriteSuit')}>
      {FAVORITE_SUITS.map((suit) => (
        <button
          key={suit}
          type="button"
          className={`suit-choice ${suit === 'H' || suit === 'D' ? 'is-red' : ''} ${value === suit ? 'is-on' : ''}`}
          aria-pressed={value === suit}
          aria-label={translate(lang, `contract.${suit}`)}
          onClick={() => onChange(value === suit ? null : suit)}
        >
          {SUIT_GLYPH[suit]}
        </button>
      ))}
    </div>
  );
}
