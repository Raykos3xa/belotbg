import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  AVATAR_IDS,
  DEFAULT_AVATAR,
  FAVORITE_SUITS,
  HISTORY_LIMIT,
  emptyStats,
  type AccountErrorCode,
  type AccountProfile,
  type AccountStats,
  type GameRecord,
  type LeaderboardEntry,
  type ScoreRow,
  type ProfilePatch,
  type RegisterExtras,
} from '../src/online/account';
import { CONTRACT_STRENGTH } from '../src/engine/cards';
import type { Suit } from '../src/engine/types';

interface StoredUser {
  id: string;
  username: string;
  /** Потребителското име с малки букви – за проверка за дубликати. */
  usernameKey: string;
  displayName: string;
  email: string | null;
  avatar: string;
  favoriteSuit: Suit | null;
  passwordSalt: string;
  passwordHash: string;
  createdAt: string;
  stats: AccountStats;
  recentGames: GameRecord[];
}

interface StoredSession {
  tokenHash: string;
  userId: string;
  createdAt: number;
  expiresAt: number;
}

interface DatabaseShape {
  version: 1;
  users: StoredUser[];
  sessions: StoredSession[];
}

export type AuthResult =
  | { ok: true; token: string; profile: AccountProfile }
  | { ok: false; error: AccountErrorCode };

export type ProfileResult =
  | { ok: true; profile: AccountProfile }
  | { ok: false; error: AccountErrorCode };

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const USERNAME_PATTERN = /^[\p{L}\p{N}_][\p{L}\p{N}_ .-]{1,19}$/u;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// eslint-disable-next-line no-control-regex
const CONTROL_PATTERN = /[\u0000-\u001f\u007f]/g;

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function hashPassword(password: string, salt: string): string {
  return scryptSync(password, salt, 64).toString('hex');
}

function cleanUsername(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.replace(/\s+/g, ' ').trim();
  if (!USERNAME_PATTERN.test(trimmed)) return null;
  return trimmed;
}

function cleanPassword(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  if (value.length < 4 || value.length > 100) return null;
  return value;
}

function cleanDisplayName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(CONTROL_PATTERN, '').replace(/\s+/g, ' ').trim();
  if (cleaned.length < 1 || cleaned.length > 20) return null;
  return cleaned;
}

function cleanEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 120 || !EMAIL_PATTERN.test(trimmed)) return null;
  return trimmed.toLowerCase();
}

function cleanAvatar(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  return AVATAR_IDS.includes(value) ? value : null;
}

/** `undefined` значи невалидна стойност; `null` – изчистен любим цвят. */
function cleanFavoriteSuit(value: unknown): Suit | null | undefined {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'string' && (FAVORITE_SUITS as readonly string[]).includes(value)) {
    return value as Suit;
  }
  return undefined;
}

export function cleanScores(value: unknown): ScoreRow[] | undefined {
  if (!Array.isArray(value) || !value.length || value.length > 200) return undefined;
  const scores: ScoreRow[] = [];
  for (const row of value) {
    if (!row || typeof row.contract !== 'string' || !Object.hasOwn(CONTRACT_STRENGTH, row.contract) ||
        ![row.number, row.us, row.them].every(n => Number.isSafeInteger(n) && n >= 0)) return undefined;
    scores.push({ number: row.number, contract: row.contract, us: row.us, them: row.them });
  }
  return scores;
}

function toProfile(user: StoredUser): AccountProfile {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    email: user.email,
    avatar: user.avatar,
    favoriteSuit: user.favoriteSuit,
    createdAt: user.createdAt,
    stats: { ...user.stats },
    recentGames: user.recentGames.map((game) => ({ ...game })),
  };
}

function normalizeStats(stats: Partial<AccountStats> | undefined): AccountStats {
  const base = emptyStats();
  if (!stats) return base;
  for (const key of Object.keys(base) as (keyof AccountStats)[]) {
    const value = stats[key];
    if (key === 'lastPlayedAt') {
      base.lastPlayedAt = typeof value === 'string' ? value : null;
    } else if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
      base[key] = Math.floor(value);
    }
  }
  return base;
}

/**
 * Потребителски акаунти със статистика и история на игрите.
 * Съхранява се в JSON файл на диск, за да оцелява след рестарт на сървъра.
 */
export class AccountStore {
  private readonly users: StoredUser[] = [];
  private readonly sessions: StoredSession[] = [];

  constructor(private readonly filePath: string) {
    this.load();
  }

  // ---------------------------------------------------------------- публично

  register(rawUsername: unknown, rawPassword: unknown, extras: RegisterExtras = {}): AuthResult {
    const username = cleanUsername(rawUsername);
    if (!username) return { ok: false, error: 'invalid_username' };
    const password = cleanPassword(rawPassword);
    if (!password) return { ok: false, error: 'weak_password' };

    let displayName = username;
    if (extras.displayName !== undefined && String(extras.displayName).trim() !== '') {
      const cleaned = cleanDisplayName(extras.displayName);
      if (!cleaned) return { ok: false, error: 'invalid_display_name' };
      displayName = cleaned;
    }
    let email: string | null = null;
    if (extras.email !== undefined && String(extras.email).trim() !== '') {
      email = cleanEmail(extras.email);
      if (!email) return { ok: false, error: 'invalid_email' };
    }
    let avatar: string = DEFAULT_AVATAR;
    if (extras.avatar !== undefined) {
      const cleaned = cleanAvatar(extras.avatar);
      if (!cleaned) return { ok: false, error: 'invalid_input' };
      avatar = cleaned;
    }
    let favoriteSuit: Suit | null = null;
    if (extras.favoriteSuit !== undefined) {
      const cleaned = cleanFavoriteSuit(extras.favoriteSuit);
      if (cleaned === undefined) return { ok: false, error: 'invalid_input' };
      favoriteSuit = cleaned;
    }

    const usernameKey = username.toLowerCase();
    if (this.users.some((user) => user.usernameKey === usernameKey)) {
      return { ok: false, error: 'username_taken' };
    }
    const salt = randomBytes(16).toString('hex');
    const user: StoredUser = {
      id: randomUUID(),
      username,
      usernameKey,
      displayName,
      email,
      avatar,
      favoriteSuit,
      passwordSalt: salt,
      passwordHash: hashPassword(password, salt),
      createdAt: new Date().toISOString(),
      stats: emptyStats(),
      recentGames: [],
    };
    this.users.push(user);
    const token = this.createSession(user.id);
    this.save();
    return { ok: true, token, profile: toProfile(user) };
  }

  login(rawUsername: unknown, rawPassword: unknown): AuthResult {
    const username = typeof rawUsername === 'string' ? rawUsername.trim() : '';
    const password = typeof rawPassword === 'string' ? rawPassword : '';
    const user = this.users.find((candidate) => candidate.usernameKey === username.toLowerCase());
    if (!user || !password) return { ok: false, error: 'invalid_credentials' };
    const expected = Buffer.from(user.passwordHash, 'hex');
    const actual = Buffer.from(hashPassword(password, user.passwordSalt), 'hex');
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      return { ok: false, error: 'invalid_credentials' };
    }
    const token = this.createSession(user.id);
    this.save();
    return { ok: true, token, profile: toProfile(user) };
  }

  authenticate(rawToken: unknown): AccountProfile | null {
    if (typeof rawToken !== 'string' || rawToken.length < 20) return null;
    const tokenHash = hashToken(rawToken);
    const now = Date.now();
    const session = this.sessions.find((candidate) => candidate.tokenHash === tokenHash);
    if (!session) return null;
    if (session.expiresAt <= now) {
      this.removeSession(tokenHash);
      return null;
    }
    const user = this.users.find((candidate) => candidate.id === session.userId);
    return user ? toProfile(user) : null;
  }

  logout(rawToken: unknown): boolean {
    if (typeof rawToken !== 'string' || rawToken.length < 20) return false;
    const tokenHash = hashToken(rawToken);
    const existed = this.sessions.some((session) => session.tokenHash === tokenHash);
    if (existed) {
      this.removeSession(tokenHash);
      this.save();
    }
    return existed;
  }

  /** Обновява част от профила (име, имейл, емблема, любим цвят). */
  updateProfile(userId: string, patch: ProfilePatch): ProfileResult {
    const user = this.users.find((candidate) => candidate.id === userId);
    if (!user) return { ok: false, error: 'invalid_input' };

    let displayName = user.displayName;
    let email = user.email;
    let avatar = user.avatar;
    let favoriteSuit = user.favoriteSuit;

    if (patch.displayName !== undefined) {
      const cleaned = cleanDisplayName(patch.displayName);
      if (!cleaned) return { ok: false, error: 'invalid_display_name' };
      displayName = cleaned;
    }
    if (patch.email !== undefined) {
      if (patch.email === null || String(patch.email).trim() === '') {
        email = null;
      } else {
        const cleaned = cleanEmail(patch.email);
        if (!cleaned) return { ok: false, error: 'invalid_email' };
        email = cleaned;
      }
    }
    if (patch.avatar !== undefined) {
      const cleaned = cleanAvatar(patch.avatar);
      if (!cleaned) return { ok: false, error: 'invalid_input' };
      avatar = cleaned;
    }
    if (patch.favoriteSuit !== undefined) {
      const cleaned = cleanFavoriteSuit(patch.favoriteSuit);
      if (cleaned === undefined) return { ok: false, error: 'invalid_input' };
      favoriteSuit = cleaned;
    }

    user.displayName = displayName;
    user.email = email;
    user.avatar = avatar;
    user.favoriteSuit = favoriteSuit;
    this.save();
    return { ok: true, profile: toProfile(user) };
  }

  /** Сменя паролата след проверка на текущата. */
  changePassword(userId: string, rawCurrent: unknown, rawNext: unknown): ProfileResult {
    const user = this.users.find((candidate) => candidate.id === userId);
    if (!user) return { ok: false, error: 'invalid_input' };
    const current = typeof rawCurrent === 'string' ? rawCurrent : '';
    const expected = Buffer.from(user.passwordHash, 'hex');
    const actual = Buffer.from(hashPassword(current, user.passwordSalt), 'hex');
    if (!current || expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      return { ok: false, error: 'wrong_password' };
    }
    const next = cleanPassword(rawNext);
    if (!next) return { ok: false, error: 'weak_password' };
    const salt = randomBytes(16).toString('hex');
    user.passwordSalt = salt;
    user.passwordHash = hashPassword(next, salt);
    this.save();
    return { ok: true, profile: toProfile(user) };
  }

  leaderboard(mode: GameRecord['mode'], viewerId?: string): LeaderboardEntry[] {
    const entries = this.users.map(({ id, displayName, avatar, stats }) => ({
      displayName, avatar, isYou: id === viewerId,
      games: mode === 'online' ? stats.onlineGamesPlayed : stats.localGamesPlayed,
      wins: mode === 'online' ? stats.onlineGamesWon : stats.localGamesWon,
    })).filter(entry => entry.games > 0);
    entries.sort((a, b) => b.wins - a.wins || b.wins / b.games - a.wins / a.games ||
      a.displayName.localeCompare(b.displayName, 'bg'));
    let rank = 0;
    return entries.map((entry, i) => {
      const prev = entries[i - 1];
      if (!prev || prev.wins !== entry.wins || prev.wins / prev.games !== entry.wins / entry.games) rank = i + 1;
      return { ...entry, rank };
    }).filter((entry, i) => i < 50 || entry.isYou);
  }

  /** Записва завършена игра (онлайн или локална) към статистиката на потребителя. */
  recordGame(userId: string, record: GameRecord): ProfileResult {
    const user = this.users.find((candidate) => candidate.id === userId);
    if (!user) return { ok: false, error: 'invalid_input' };
    const safe: GameRecord = {
      at: record.at || new Date().toISOString(),
      mode: record.mode === 'online' ? 'online' : 'local',
      won: !!record.won,
      teamScore: Math.max(0, Math.round(Number(record.teamScore) || 0)),
      opponentScore: Math.max(0, Math.round(Number(record.opponentScore) || 0)),
      deals: Math.max(0, Math.round(Number(record.deals) || 0)),
      scores: record.scores,
    };
    user.stats.gamesPlayed += 1;
    user.stats.dealsPlayed += safe.deals;
    if (safe.won) user.stats.gamesWon += 1;
    if (safe.mode === 'online') {
      user.stats.onlineGamesPlayed += 1;
      if (safe.won) user.stats.onlineGamesWon += 1;
    } else {
      user.stats.localGamesPlayed += 1;
      if (safe.won) user.stats.localGamesWon += 1;
    }
    user.stats.lastPlayedAt = safe.at;
    user.recentGames.unshift(safe);
    if (user.recentGames.length > HISTORY_LIMIT) user.recentGames.length = HISTORY_LIMIT;
    this.save();
    return { ok: true, profile: toProfile(user) };
  }

  // ---------------------------------------------------------------- вътрешни

  private createSession(userId: string): string {
    const token = randomBytes(32).toString('hex');
    const now = Date.now();
    this.pruneSessions(now);
    this.sessions.push({
      tokenHash: hashToken(token),
      userId,
      createdAt: now,
      expiresAt: now + SESSION_TTL_MS,
    });
    return token;
  }

  private removeSession(tokenHash: string): void {
    const index = this.sessions.findIndex((session) => session.tokenHash === tokenHash);
    if (index >= 0) this.sessions.splice(index, 1);
  }

  private pruneSessions(now = Date.now()): void {
    for (let i = this.sessions.length - 1; i >= 0; i--) {
      if (this.sessions[i]!.expiresAt <= now) this.sessions.splice(i, 1);
    }
  }

  private load(): void {
    try {
      if (!existsSync(this.filePath)) return;
      const raw = JSON.parse(readFileSync(this.filePath, 'utf8')) as Partial<DatabaseShape>;
      const users = Array.isArray(raw.users) ? raw.users : [];
      for (const item of users) {
        if (!item || typeof item.id !== 'string' || typeof item.username !== 'string') continue;
        if (typeof item.passwordHash !== 'string' || typeof item.passwordSalt !== 'string') continue;
        this.users.push({
          id: item.id,
          username: item.username,
          usernameKey:
            typeof item.usernameKey === 'string' ? item.usernameKey : item.username.toLowerCase(),
          displayName: typeof item.displayName === 'string' ? item.displayName : item.username,
          email: typeof item.email === 'string' ? item.email : null,
          avatar:
            typeof item.avatar === 'string' && AVATAR_IDS.includes(item.avatar)
              ? item.avatar
              : DEFAULT_AVATAR,
          favoriteSuit:
            typeof item.favoriteSuit === 'string' &&
            (FAVORITE_SUITS as readonly string[]).includes(item.favoriteSuit)
              ? (item.favoriteSuit as Suit)
              : null,
          passwordSalt: item.passwordSalt,
          passwordHash: item.passwordHash,
          createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
          stats: normalizeStats(item.stats),
          recentGames: Array.isArray(item.recentGames)
            ? item.recentGames
                .filter((game): game is GameRecord => !!game && typeof game === 'object')
                .slice(0, HISTORY_LIMIT)
                .map((game) => ({
                  at: typeof game.at === 'string' ? game.at : new Date().toISOString(),
                  mode: game.mode === 'online' ? 'online' : 'local',
                  won: !!game.won,
                  teamScore: Number(game.teamScore) || 0,
                  opponentScore: Number(game.opponentScore) || 0,
                  deals: Number(game.deals) || 0,
                  scores: cleanScores(game.scores),
                }))
            : [],
        });
      }
      const sessions = Array.isArray(raw.sessions) ? raw.sessions : [];
      for (const item of sessions) {
        if (!item || typeof item.tokenHash !== 'string' || typeof item.userId !== 'string') continue;
        if (typeof item.expiresAt !== 'number' || item.expiresAt <= Date.now()) continue;
        this.sessions.push({
          tokenHash: item.tokenHash,
          userId: item.userId,
          createdAt: Number(item.createdAt) || Date.now(),
          expiresAt: item.expiresAt,
        });
      }
    } catch {
      // Повреден файл – започваме с празна база, без да сриваме сървъра.
    }
  }

  private save(): void {
    const data: DatabaseShape = {
      version: 1,
      users: this.users,
      sessions: this.sessions,
    };
    const body = JSON.stringify(data);
    try {
      mkdirSync(dirname(this.filePath), { recursive: true });
      const temp = `${this.filePath}.tmp`;
      writeFileSync(temp, body, 'utf8');
      try {
        renameSync(temp, this.filePath);
      } catch {
        try {
          unlinkSync(this.filePath);
        } catch {
          // файлът може да не съществува
        }
        renameSync(temp, this.filePath);
      }
    } catch {
      // Ако дискът е недостъпен, пазим данните в паметта и продължаваме.
    }
  }
}
