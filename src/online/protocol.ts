import type { Difficulty } from '../ai/types';
import type { BidAction, Card, Combo, GameState, Seat, Suit } from '../engine/types';

/** Азбука без объркващи символи (0/O, 1/I/L). */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 5;

export type OnlineErrorCode =
  | 'room_not_found'
  | 'room_in_progress'
  | 'room_full'
  | 'bad_code'
  | 'invalid_action'
  | 'not_host'
  | 'connection'
  | 'generic';

export const ONLINE_ERROR_CODES: OnlineErrorCode[] = [
  'room_not_found',
  'room_in_progress',
  'room_full',
  'bad_code',
  'invalid_action',
  'not_host',
  'connection',
  'generic',
];

/** Съобщения от браузъра към сървъра. */
export type ClientMessage =
  | { type: 'createRoom'; name: string; difficulty?: Difficulty; token?: string }
  | { type: 'joinRoom'; code: string; name: string; playerId?: string; token?: string }
  | { type: 'leaveRoom' }
  | { type: 'switchTeam'; seat: Seat }
  | { type: 'startGame' }
  | { type: 'bid'; action: BidAction }
  | { type: 'declare'; combos: Combo[]; belots: Suit[] }
  | { type: 'play'; card: Card; noBelot?: boolean }
  | { type: 'claim'; dealNumber: number; tricks: number }
  | { type: 'nextDeal' }
  | { type: 'restart' }
  | { type: 'ping' };

/** Съобщения от сървъра към браузъра. */
export type ServerMessage =
  | { type: 'room'; room: RoomSnapshot }
  | { type: 'left' }
  | { type: 'error'; code: OnlineErrorCode }
  | { type: 'pong' };

export interface LobbySeat {
  seat: Seat;
  name: string;
  isBot: boolean;
  isHost: boolean;
  connected: boolean;
  isYou: boolean;
}

export interface RoomSnapshot {
  code: string;
  gameId?: string;
  status: 'lobby' | 'playing';
  you: { playerId: string; seat: Seat; isHost: boolean };
  /** Четири места; `null` е свободно място в лобито. */
  seats: (LobbySeat | null)[];
  /** Санитизирано състояние на играта (само собствените карти на играча). */
  game: GameState | null;
}
