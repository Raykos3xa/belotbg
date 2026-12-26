import { randomInt, randomUUID } from 'node:crypto';
import { chooseBid } from '../src/ai/bid';
import { chooseCard } from '../src/ai/play';
import type { Difficulty } from '../src/ai/types';
import { teamOf } from '../src/engine/cards';
import { BelotGame } from '../src/engine/game';
import type { BidAction, Card, Combo, DealSummary, Rank, Seat, Suit, Team } from '../src/engine/types';
import {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  type ClientMessage,
  type LobbySeat,
  type OnlineErrorCode,
  type RoomSnapshot,
  type ServerMessage,
} from '../src/online/protocol';
import { sanitizeStateFor } from '../src/online/sanitize';

const RANKS = new Set<string>(['7', '8', '9', '10', 'J', 'Q', 'K', 'A']);
const SUITS = new Set<string>(['C', 'D', 'H', 'S']);
const CONTRACTS = new Set<string>(['C', 'D', 'H', 'S', 'NT', 'AT']);
const DIFFICULTIES = new Set<string>(['easy', 'normal', 'hard']);
const BOT_NAMES: Record<number, string> = { 1: 'Иван', 2: 'Мария', 3: 'Георги' };

interface Player {
  id: string;
  name: string;
  seat: Seat;
  isBot: boolean;
  /** Текуща връзка (само за хора); `null` значи изключен играч. */
  clientId: string | null;
  /** Акаунт, ако играчът е влязъл в профила си. */
  userId: string | null;
}

interface Room {
  code: string;
  hostId: string | null;
  seats: (Player | null)[];
  game: BelotGame | null;
  gameId?: string;
  difficulty: Difficulty;
  timer: ReturnType<typeof setTimeout> | null;
  updatedAt: number;
}

interface ClientSession {
  playerId: string;
  roomCode: string;
}

export type SendFn = (clientId: string, message: ServerMessage) => void;

export interface RoomManagerOptions {
  /** Забавяне на автоматичните ходове (ботове / сървърни стъпки) в ms. */
  delayMs?: number;
  difficulty?: Difficulty;
  /** Връща акаунта зад токен (ако има такъв) за онлайн стаите. */
  resolveAccount?: (token: string) => { id: string; displayName: string } | null;
  /** Извиква се веднъж, когато онлайн игра достигне до край (gameEnd). */
  onGameFinished?: (summary: FinishedGameSummary) => void;
}

export interface FinishedGameSummary {
  history: DealSummary[];
  roomCode: string;
  winner: Team;
  scores: [number, number];
  deals: number;
  players: { seat: Seat; userId: string; name: string }[];
}

type StepKind = 'bid' | 'play' | 'deal' | 'trick';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isCard(value: unknown): value is Card {
  return (
    isRecord(value) &&
    typeof value.suit === 'string' &&
    SUITS.has(value.suit) &&
    typeof value.rank === 'string' &&
    RANKS.has(value.rank)
  );
}

function isBidAction(value: unknown): value is BidAction {
  if (!isRecord(value)) return false;
  if (value.type === 'pass' || value.type === 'contra' || value.type === 'recontra') return true;
  return (
    value.type === 'contract' && typeof value.kind === 'string' && CONTRACTS.has(value.kind)
  );
}

/** Връща канонично орязани комбинации или null при невалиден вход. */
function parseCombos(value: unknown): Combo[] | null {
  if (!Array.isArray(value)) return null;
  const out: Combo[] = [];
  for (const item of value) {
    if (!isRecord(item) || !Array.isArray(item.cards)) return null;
    const cards: Card[] = [];
    for (const rawCard of item.cards) {
      if (!isCard(rawCard)) return null;
      cards.push({ suit: rawCard.suit, rank: rawCard.rank });
    }
    if (item.kind === 'kare') {
      if (typeof item.rank !== 'string' || !RANKS.has(item.rank) || cards.length !== 4) {
        return null;
      }
      out.push({ kind: 'kare', points: 0, rank: item.rank as Rank, cards });
    } else if (item.kind === 'sequence') {
      if (cards.length < 3) return null;
      const suit = cards[0].suit;
      if (!cards.every((card) => card.suit === suit)) return null;
      out.push({ kind: 'sequence', points: 0, suit, cards });
    } else {
      return null;
    }
  }
  return out;
}

function parseBelots(value: unknown): Suit[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return null;
  const suits: Suit[] = [];
  for (const suit of value) {
    if (typeof suit !== 'string' || !SUITS.has(suit)) return null;
    if (suits.includes(suit as Suit)) return null;
    suits.push(suit as Suit);
  }
  return suits;
}

function cleanName(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  // eslint-disable-next-line no-control-regex
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 16);
  return cleaned || fallback;
}

function normalizeCode(value: unknown): string {
  return typeof value === 'string' ? value.trim().toUpperCase() : '';
}

/**
 * Стаи за частни онлайн игри. Пази авторитетното състояние на всяка игра,
 * обслужва съобщенията на клиентите и кара ботовете (и изключените играчи)
 * да играят вместо тях. Транспортът (WebSocket) е извън този клас, което
 * позволява лесно тестване.
 */
export class RoomManager {
  private readonly rooms = new Map<string, Room>();
  private readonly sessions = new Map<string, ClientSession>();
  private readonly delay: number;
  private readonly defaultDifficulty: Difficulty;
  private readonly resolveAccount?: RoomManagerOptions['resolveAccount'];
  private readonly onGameFinished?: RoomManagerOptions['onGameFinished'];

  constructor(
    private readonly send: SendFn,
    options: RoomManagerOptions = {},
  ) {
    this.delay = options.delayMs ?? 800;
    this.defaultDifficulty = options.difficulty ?? 'normal';
    this.resolveAccount = options.resolveAccount;
    this.onGameFinished = options.onGameFinished;
  }

  // ---------------------------------------------------------------- вход

  handle(clientId: string, raw: unknown): void {
    try {
      if (!isRecord(raw) || typeof raw.type !== 'string') {
        this.sendError(clientId, 'generic');
        return;
      }
      const message = raw as unknown as ClientMessage;
      switch (message.type) {
        case 'createRoom':
          this.createRoom(clientId, message.name, message.difficulty, message.token);
          break;
        case 'joinRoom':
          this.joinRoom(clientId, message.code, message.name, message.playerId, message.token);
          break;
        case 'leaveRoom':
          this.removeClient(clientId, true);
          break;
        case 'switchTeam':
          this.switchTeam(clientId, message.seat);
          break;
        case 'startGame':
          this.startGame(clientId);
          break;
        case 'bid':
          this.bid(clientId, message.action);
          break;
        case 'declare':
          this.declare(clientId, message.combos, message.belots);
          break;
        case 'play':
          this.play(clientId, message.card, message.noBelot === true);
          break;
        case 'claim': {
          const ctx = this.context(clientId);
          const game = ctx?.room.game;
          if (!ctx || !game || game.state.dealNumber !== message.dealNumber ||
              game.deal?.tricks.length !== message.tricks || !game.claim(ctx.player.seat)) {
            this.sendError(clientId, 'invalid_action');
            return;
          }
          this.afterAction(ctx.room);
          break;
        }
        case 'nextDeal':
          this.nextDeal(clientId);
          break;
        case 'restart':
          this.restart(clientId);
          break;
        case 'ping':
          this.send(clientId, { type: 'pong' });
          break;
        default:
          this.sendError(clientId, 'generic');
      }
    } catch {
      this.sendError(clientId, 'generic');
    }
  }

  /** Извиква се от транспорта при затваряне на връзката. */
  disconnect(clientId: string): void {
    this.removeClient(clientId, false);
  }

  dispose(): void {
    for (const room of this.rooms.values()) {
      if (room.timer) clearTimeout(room.timer);
      room.timer = null;
    }
    this.rooms.clear();
    this.sessions.clear();
  }

  // ---------------------------------------------------------------- стаи

  private createRoom(
    clientId: string,
    rawName: unknown,
    rawDifficulty: unknown,
    rawToken: unknown,
  ): void {
    this.removeClient(clientId, true, false);
    this.cleanup();
    const code = this.generateCode();
    const playerId = randomUUID();
    const account = this.accountFor(rawToken);
    const name = account?.displayName ?? cleanName(rawName, 'Играч');
    const difficulty: Difficulty =
      typeof rawDifficulty === 'string' && DIFFICULTIES.has(rawDifficulty)
        ? (rawDifficulty as Difficulty)
        : this.defaultDifficulty;

    const host: Player = {
      id: playerId,
      name,
      seat: 0,
      isBot: false,
      clientId,
      userId: account?.id ?? null,
    };
    const room: Room = {
      code,
      hostId: playerId,
      seats: [host, null, null, null],
      game: null,
      difficulty,
      timer: null,
      updatedAt: Date.now(),
    };
    this.rooms.set(code, room);
    this.sessions.set(clientId, { playerId, roomCode: code });
    this.broadcast(code);
  }

  private joinRoom(
    clientId: string,
    rawCode: unknown,
    rawName: unknown,
    rawPlayerId: unknown,
    rawToken: unknown,
  ): void {
    const code = normalizeCode(rawCode);
    if (code.length !== ROOM_CODE_LENGTH) {
      this.sendError(clientId, 'bad_code');
      return;
    }
    const room = this.rooms.get(code);
    if (!room) {
      this.sendError(clientId, 'room_not_found');
      return;
    }
    room.updatedAt = Date.now();
    const account = this.accountFor(rawToken);

    // Връщане на вече седнал играч (презареждане / прекъсната връзка).
    if (typeof rawPlayerId === 'string' && rawPlayerId) {
      const existing = room.seats.find(
        (player): player is Player => !!player && !player.isBot && player.id === rawPlayerId,
      );
      if (existing) {
        if (existing.clientId && existing.clientId !== clientId) {
          const oldSession = this.sessions.get(existing.clientId);
          if (oldSession) this.sessions.delete(existing.clientId);
        }
        existing.clientId = clientId;
        if (!existing.userId && account) {
          existing.userId = account.id;
          existing.name = account.displayName;
        }
        this.sessions.set(clientId, { playerId: existing.id, roomCode: code });
        this.broadcast(code);
        return;
      }
    }

    if (room.game) {
      this.sendError(clientId, 'room_in_progress');
      return;
    }

    const freeSeat = room.seats.findIndex((seat) => seat === null);
    if (freeSeat < 0) {
      this.sendError(clientId, 'room_full');
      return;
    }

    this.removeClient(clientId, true, false);
    const playerId = randomUUID();
    const player: Player = {
      id: playerId,
      name: account?.displayName ?? cleanName(rawName, 'Играч'),
      seat: freeSeat as Seat,
      isBot: false,
      clientId,
      userId: account?.id ?? null,
    };
    room.seats[freeSeat] = player;
    this.sessions.set(clientId, { playerId, roomCode: code });
    this.broadcast(code);
  }

  private accountFor(rawToken: unknown): { id: string; displayName: string } | null {
    if (typeof rawToken !== 'string' || !rawToken || !this.resolveAccount) return null;
    try {
      return this.resolveAccount(rawToken);
    } catch {
      return null;
    }
  }

  private removeClient(clientId: string, explicit: boolean, notify = explicit): void {
    const session = this.sessions.get(clientId);
    if (!session) return;
    this.sessions.delete(clientId);
    const room = this.rooms.get(session.roomCode);
    if (!room) return;
    const player = room.seats.find((p) => p && p.id === session.playerId);
    if (!player) return;

    if (room.game) {
      if (explicit) {
        // Играчът напуска окончателно – мястото му се поема от бот.
        this.assignBot(room, player.seat);
        if (room.hostId === player.id && !this.promoteHost(room)) {
          this.deleteRoom(room);
          if (notify) this.send(clientId, { type: 'left' });
          return;
        }
        room.updatedAt = Date.now();
        this.broadcast(room.code);
        this.schedule(room.code);
      } else {
        // Прекъсната връзка – пазим мястото за повторно свързване.
        player.clientId = null;
        room.updatedAt = Date.now();
        this.broadcast(room.code);
        this.schedule(room.code);
      }
      if (notify) this.send(clientId, { type: 'left' });
      return;
    }

    // В лобито излизането освобождава мястото веднага.
    room.seats[player.seat] = null;
    if (room.hostId === player.id && !this.promoteHost(room)) {
      this.deleteRoom(room);
    } else {
      room.updatedAt = Date.now();
      this.broadcast(room.code);
    }
    if (notify) this.send(clientId, { type: 'left' });
  }

  private promoteHost(room: Room): boolean {
    const next = room.seats.find(
      (player): player is Player => !!player && !player.isBot && player.clientId !== null,
    );
    room.hostId = next ? next.id : null;
    return !!next;
  }

  /**
   * Домакинът управлява стаята. Ако връзката му е прекъсната по време на игра,
   * останалите свързани хора могат да продължат вместо него, докато той не се
   * върне – мястото и ролята му се пазят.
   */
  private canManage(room: Room, player: Player): boolean {
    if (room.hostId === player.id) return true;
    const host = room.seats.find(
      (candidate): candidate is Player =>
        !!candidate && !candidate.isBot && candidate.id === room.hostId,
    );
    return !host || host.clientId === null;
  }

  private deleteRoom(room: Room): void {
    if (room.timer) clearTimeout(room.timer);
    room.timer = null;
    this.rooms.delete(room.code);
    for (const player of room.seats) {
      if (!player) continue;
      if (player.clientId) this.sessions.delete(player.clientId);
    }
  }

  private assignBot(room: Room, seat: Seat): void {
    const bot: Player = {
      id: `bot-${randomUUID()}`,
      name: BOT_NAMES[seat] ?? 'Компютър',
      seat,
      isBot: true,
      clientId: null,
      userId: null,
    };
    room.seats[seat] = bot;
  }

  private generateCode(): string {
    for (let attempt = 0; attempt < 200; attempt++) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
        code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('room code space exhausted');
  }

  private cleanup(): void {
    const now = Date.now();
    for (const room of [...this.rooms.values()]) {
      const hasConnectedHuman = room.seats.some(
        (player) => !!player && !player.isBot && player.clientId !== null,
      );
      if (!hasConnectedHuman && now - room.updatedAt > 10 * 60 * 1000) {
        this.deleteRoom(room);
      }
    }
  }

  // ---------------------------------------------------------------- игра

  private context(clientId: string): { room: Room; player: Player } | null {
    const session = this.sessions.get(clientId);
    if (!session) return null;
    const room = this.rooms.get(session.roomCode);
    if (!room) return null;
    const player = room.seats.find(
      (p): p is Player => !!p && !p.isBot && p.id === session.playerId && p.clientId === clientId,
    );
    if (!player) return null;
    return { room, player };
  }

  private switchTeam(clientId: string, seat: Seat): void {
    const ctx = this.context(clientId);
    if (
      !ctx || ctx.room.game || !Number.isInteger(seat) ||
      ctx.room.seats[seat] !== null || teamOf(seat) === teamOf(ctx.player.seat)
    ) {
      this.sendError(clientId, 'invalid_action');
      return;
    }
    const { room, player } = ctx;
    room.seats[player.seat] = null;
    player.seat = seat;
    room.seats[seat] = player;
    room.updatedAt = Date.now();
    this.broadcast(room.code);
  }

  private startGame(clientId: string): void {
    const ctx = this.context(clientId);
    if (!ctx) {
      this.sendError(clientId, 'invalid_action');
      return;
    }
    const { room, player } = ctx;
    if (!this.canManage(room, player)) {
      this.sendError(clientId, 'not_host');
      return;
    }
    if (room.game) {
      this.sendError(clientId, 'invalid_action');
      return;
    }
    for (let seat = 0; seat < 4; seat++) {
      if (!room.seats[seat]) this.assignBot(room, seat as Seat);
    }
    const game = new BelotGame({ targetScore: 151 });
    game.start();
    room.game = game;
    room.gameId = randomUUID();
    room.updatedAt = Date.now();
    this.broadcast(room.code);
    this.schedule(room.code);
  }

  private bid(clientId: string, rawAction: unknown): void {
    const ctx = this.context(clientId);
    if (!ctx || !ctx.room.game || !isBidAction(rawAction)) {
      this.sendError(clientId, 'invalid_action');
      return;
    }
    if (!ctx.room.game.bid(ctx.player.seat, rawAction)) {
      this.sendError(clientId, 'invalid_action');
      return;
    }
    this.afterAction(ctx.room);
  }

  private declare(clientId: string, rawCombos: unknown, rawBelots: unknown): void {
    const ctx = this.context(clientId);
    const combos = parseCombos(rawCombos);
    const belots = parseBelots(rawBelots);
    if (!ctx || !ctx.room.game || !combos || !belots) {
      this.sendError(clientId, 'invalid_action');
      return;
    }
    if (!ctx.room.game.declare(ctx.player.seat, combos, { belots })) {
      this.sendError(clientId, 'invalid_action');
      return;
    }
    this.afterAction(ctx.room);
  }

  private play(clientId: string, rawCard: unknown, noBelot = false): void {
    const ctx = this.context(clientId);
    if (!ctx || !ctx.room.game || !isCard(rawCard)) {
      this.sendError(clientId, 'invalid_action');
      return;
    }
    const seat = ctx.player.seat;
    const card: Card = { suit: rawCard.suit, rank: rawCard.rank };
    if (noBelot) {
      const suit = ctx.room.game.belotForPlay(seat, card);
      if (suit) ctx.room.game.declineBelot(seat, suit);
    }
    if (!ctx.room.game.playCard(seat, card)) {
      this.sendError(clientId, 'invalid_action');
      return;
    }
    this.afterAction(ctx.room);
  }

  private nextDeal(clientId: string): void {
    const ctx = this.context(clientId);
    if (!ctx) {
      this.sendError(clientId, 'invalid_action');
      return;
    }
    const { room, player } = ctx;
    if (!this.canManage(room, player)) {
      this.sendError(clientId, 'not_host');
      return;
    }
    if (!room.game || room.game.state.phase !== 'dealEnd') {
      this.sendError(clientId, 'invalid_action');
      return;
    }
    room.game.nextDeal();
    room.updatedAt = Date.now();
    this.reportFinishedGame(room);
    this.broadcast(room.code);
    this.schedule(room.code);
  }

  private reportFinishedGame(room: Room): void {
    if (!this.onGameFinished || !room.game) return;
    const state = room.game.state;
    if (state.phase !== 'gameEnd' || state.winner === null) return;
    const players: FinishedGameSummary['players'] = [];
    for (const player of room.seats) {
      if (!player || player.isBot || !player.userId) continue;
      players.push({ seat: player.seat, userId: player.userId, name: player.name });
    }
    if (players.length === 0) return;
    const summary: FinishedGameSummary = {
      roomCode: room.code,
      winner: state.winner,
      scores: [state.scores[0], state.scores[1]],
      deals: state.history.length,
      history: state.history,
      players,
    };
    try {
      this.onGameFinished(summary);
    } catch {
      // Грешка при запис на статистика не бива да чупи играта.
    }
  }

  private restart(clientId: string): void {
    const ctx = this.context(clientId);
    if (!ctx) {
      this.sendError(clientId, 'invalid_action');
      return;
    }
    const { room, player } = ctx;
    if (!this.canManage(room, player)) {
      this.sendError(clientId, 'not_host');
      return;
    }
    if (!room.game || room.game.state.phase !== 'gameEnd') {
      this.sendError(clientId, 'invalid_action');
      return;
    }
    if (room.timer) clearTimeout(room.timer);
    room.timer = null;
    room.game = null;
    // Връщаме се в лобито: ботовете и отпадналите играчи освобождават места.
    for (let seat = 0; seat < 4; seat++) {
      const occupant = room.seats[seat];
      if (occupant && (occupant.isBot || occupant.clientId === null)) {
        room.seats[seat] = null;
      }
    }
    const hostPresent = room.seats.some(
      (player) => !!player && !player.isBot && player.id === room.hostId && player.clientId !== null,
    );
    if (!hostPresent) this.promoteHost(room);
    room.updatedAt = Date.now();
    this.broadcast(room.code);
  }

  private afterAction(room: Room): void {
    room.updatedAt = Date.now();
    this.broadcast(room.code);
    this.schedule(room.code);
  }

  // ---------------------------------------------------------------- ботове

  private isAuto(room: Room, seat: Seat): boolean {
    const player = room.seats[seat];
    return !player || player.isBot || player.clientId === null;
  }

  private schedule(code: string): void {
    const room = this.rooms.get(code);
    if (!room) return;
    if (room.timer) {
      clearTimeout(room.timer);
      room.timer = null;
    }
    const game = room.game;
    if (!game) return;
    const state = game.state;
    let seat: Seat | null = null;
    let kind: StepKind | null = null;

    if (state.phase === 'bidding') {
      const turn = state.deal!.bidTurn;
      if (this.isAuto(room, turn)) {
        seat = turn;
        kind = 'bid';
      }
    } else if (state.phase === 'finalDeal') {
      kind = 'deal';
    } else if (state.phase === 'playing') {
      const turn = state.deal!.turn;
      if (this.isAuto(room, turn)) {
        seat = turn;
        kind = 'play';
      }
    } else if (state.phase === 'trickEnd') {
      kind = 'trick';
    }

    if (!kind) return;
    const timer = setTimeout(() => {
      const current = this.rooms.get(code);
      if (!current || current.game !== game) return;
      current.timer = null;
      if (
        (kind === 'bid' || kind === 'play') &&
        seat !== null &&
        !this.isAuto(current, seat)
      ) {
        // Играчът се е върнал в играта – чакаме неговия ход.
        return;
      }
      try {
        this.runStep(current, kind!, seat);
      } catch {
        // Не позволяваме грешка в един ход да срине сървъра.
      }
      current.updatedAt = Date.now();
      this.broadcast(code);
      this.schedule(code);
    }, this.delay);
    const handle = timer as unknown as { unref?: () => void };
    if (typeof handle.unref === 'function') handle.unref();
    room.timer = timer;
  }

  private runStep(room: Room, kind: StepKind, seat: Seat | null): void {
    const game = room.game;
    if (!game) return;
    if (kind === 'bid' && seat !== null) {
      const action = chooseBid(game, seat, room.difficulty);
      if (!game.bid(seat, action)) game.bid(seat, { type: 'pass' });
      return;
    }
    if (kind === 'deal') {
      for (let s = 0; s < 4; s++) {
        if (this.isAuto(room, s as Seat)) game.autoDeclare(s as Seat);
      }
      game.beginPlay();
      return;
    }
    if (kind === 'play' && seat !== null) {
      game.autoDeclare(seat);
      const card = chooseCard(game, seat, room.difficulty);
      if (!game.playCard(seat, card)) {
        const legal = game.legalMoves(seat);
        if (legal[0]) game.playCard(seat, legal[0]);
      }
      return;
    }
    if (kind === 'trick') {
      game.resolveTrick();
    }
  }

  // ---------------------------------------------------------------- разпращане

  private sendError(clientId: string, code: OnlineErrorCode): void {
    this.send(clientId, { type: 'error', code });
  }

  private snapshot(room: Room, viewer: Player): RoomSnapshot {
    const seats: (LobbySeat | null)[] = room.seats.map((player) => {
      if (!player) return null;
      return {
        seat: player.seat,
        name: player.name,
        isBot: player.isBot,
        isHost: player.id === room.hostId,
        connected: player.isBot ? true : player.clientId !== null,
        isYou: player.id === viewer.id,
      };
    });
    return {
      code: room.code,
      status: room.game ? 'playing' : 'lobby',
      gameId: room.game ? room.gameId : undefined,
      you: {
        playerId: viewer.id,
        seat: viewer.seat,
        isHost: this.canManage(room, viewer),
      },
      seats,
      game: room.game ? sanitizeStateFor(room.game.state, viewer.seat) : null,
    };
  }

  private broadcast(code: string): void {
    const room = this.rooms.get(code);
    if (!room) return;
    for (const player of room.seats) {
      if (!player || player.isBot || !player.clientId) continue;
      this.send(player.clientId, { type: 'room', room: this.snapshot(room, player) });
    }
  }
}
