/** Данни за акаунт, споделени между сървъра и браузъра. */

import type { ContractKind, DealSummary, Suit, Team } from '../engine/types';

export const HISTORY_LIMIT = 100;

export interface ScoreRow {
  number: number;
  contract: ContractKind;
  us: number;
  them: number;
}

export function scorecard(history: DealSummary[], team: Team): ScoreRow[] {
  return history.map(({ dealNumber, result, scoresAfter }) => ({
    number: dealNumber, contract: result.contract, us: scoresAfter[team], them: scoresAfter[1 - team],
  }));
}

export interface LeaderboardEntry {
  rank: number;
  displayName: string;
  avatar: string;
  games: number;
  wins: number;
  isYou: boolean;
}

/** Емблеми, които играчът може да избере за профила си. */
export const AVATARS = [
  { id: 'spade', glyph: '♠' },
  { id: 'heart', glyph: '♥' },
  { id: 'diamond', glyph: '♦' },
  { id: 'club', glyph: '♣' },
  { id: 'crown', glyph: '♛' },
  { id: 'star', glyph: '★' },
  { id: 'moon', glyph: '☾' },
  { id: 'bolt', glyph: '⚡' },
] as const;

export type AvatarId = (typeof AVATARS)[number]['id'];
export const AVATAR_IDS: readonly string[] = AVATARS.map((avatar) => avatar.id);
export const DEFAULT_AVATAR: AvatarId = 'spade';
export const FAVORITE_SUITS: readonly Suit[] = ['C', 'D', 'H', 'S'];

export function avatarGlyph(id: string | null | undefined): string {
  return AVATARS.find((avatar) => avatar.id === id)?.glyph ?? AVATARS[0].glyph;
}

export function avatarIsRed(id: string | null | undefined): boolean {
  return id === 'heart' || id === 'diamond';
}

export interface AccountStats {
  gamesPlayed: number;
  gamesWon: number;
  dealsPlayed: number;
  onlineGamesPlayed: number;
  onlineGamesWon: number;
  localGamesPlayed: number;
  localGamesWon: number;
  lastPlayedAt: string | null;
}

export interface GameRecord extends LocalGameResult {
  at: string;
  mode: 'online' | 'local';
}

export interface AccountProfile {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  avatar: string;
  favoriteSuit: Suit | null;
  createdAt: string;
  stats: AccountStats;
  recentGames: GameRecord[];
}

export interface RegisterExtras {
  displayName?: string;
  email?: string;
  avatar?: string;
  favoriteSuit?: Suit | null;
}

export interface ProfilePatch {
  displayName?: string;
  email?: string | null;
  avatar?: string;
  favoriteSuit?: Suit | null;
}

export interface LocalGameResult {
  scores?: ScoreRow[];
  won: boolean;
  teamScore: number;
  opponentScore: number;
  deals: number;
}

export type AccountErrorCode =
  | 'invalid_username'
  | 'invalid_display_name'
  | 'invalid_email'
  | 'weak_password'
  | 'wrong_password'
  | 'username_taken'
  | 'invalid_credentials'
  | 'unauthorized'
  | 'invalid_input'
  | 'connection'
  | 'generic';

export const ACCOUNT_ERROR_CODES: AccountErrorCode[] = [
  'invalid_username',
  'invalid_display_name',
  'invalid_email',
  'weak_password',
  'wrong_password',
  'username_taken',
  'invalid_credentials',
  'unauthorized',
  'invalid_input',
  'connection',
  'generic',
];

export function emptyStats(): AccountStats {
  return {
    gamesPlayed: 0,
    gamesWon: 0,
    dealsPlayed: 0,
    onlineGamesPlayed: 0,
    onlineGamesWon: 0,
    localGamesPlayed: 0,
    localGamesWon: 0,
    lastPlayedAt: null,
  };
}
