import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RoomManager, type SendFn } from '../server/rooms';
import { BelotGame } from '../src/engine/game';
import { claimLine } from '../src/engine/claim';
import { legalCards } from '../src/engine/rules';
import type { BidAction, Card, GameState, Seat } from '../src/engine/types';
import {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  type RoomSnapshot,
  type ServerMessage,
} from '../src/online/protocol';
import { sanitizeStateFor } from '../src/online/sanitize';

const DELAY = 40;
const CODE_PATTERN = new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`);

function setup() {
  const inbox: Record<string, ServerMessage[]> = {};
  const send: SendFn = (clientId, message) => {
    (inbox[clientId] ??= []).push(message);
  };
  const manager = new RoomManager(send, { delayMs: DELAY, difficulty: 'normal' });
  return { manager, inbox };
}

function roomFor(inbox: Record<string, ServerMessage[]>, clientId: string): RoomSnapshot {
  const messages = inbox[clientId] ?? [];
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (message.type === 'room') return message.room;
  }
  throw new Error(`no room snapshot for ${clientId}`);
}

function gameFor(inbox: Record<string, ServerMessage[]>, clientId: string): GameState {
  const game = roomFor(inbox, clientId).game;
  if (!game) throw new Error(`no game for ${clientId}`);
  return game;
}

function errorsFor(inbox: Record<string, ServerMessage[]>, clientId: string): string[] {
  return (inbox[clientId] ?? [])
    .filter((message): message is Extract<ServerMessage, { type: 'error' }> => message.type === 'error')
    .map((message) => message.code);
}

function isHidden(cards: Card[]): boolean {
  return cards.length > 0 && cards.every((card) => card.suit === 'S' && card.rank === '7');
}

function advance(): void {
  vi.advanceTimersByTime(DELAY + 5);
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('частни стаи', () => {
  it('checks a claim on the server and broadcasts the completed deal to all four seats', () => {
    const { manager, inbox } = setup();
    manager.handle('0', { type: 'createRoom', name: 'Host' });
    const { code } = roomFor(inbox, '0');
    for (const id of ['1', '2', '3']) manager.handle(id, { type: 'joinRoom', code, name: `Player ${id}` });
    const random = vi.spyOn(Math, 'random').mockReturnValueOnce(1.5 / 0x7fffffff);
    manager.handle('0', { type: 'startGame' });
    random.mockRestore();
    manager.handle('1', { type: 'bid', action: { type: 'contract', kind: 'NT' } });
    for (const id of ['2', '3', '0']) manager.handle(id, { type: 'bid', action: { type: 'pass' } });
    advance();
    for (let n = 0; n < 19; n++) {
      const seat = gameFor(inbox, '0').deal!.turn;
      const deal = gameFor(inbox, String(seat)).deal!;
      const card = legalCards(deal.hands[seat], deal.current, 'NT', seat)[0];
      manager.handle(String(seat), { type: 'play', card });
      if (n % 4 === 3) advance();
    }
    const state = gameFor(inbox, '1');
    expect(claimLine(state, 1)?.map(card => card.rank + card.suit)).toEqual(['10H', 'AD', '10D', '7D']);
    const claim = { type: 'claim', dealNumber: 1, tricks: 4 };
    manager.handle('0', claim);
    manager.handle('1', { ...claim, tricks: 3 });
    manager.handle('1', { ...claim, dealNumber: 2 });
    expect(errorsFor(inbox, '0')).toEqual(['invalid_action']);
    expect(errorsFor(inbox, '1')).toEqual(['invalid_action', 'invalid_action']);
    manager.handle('1', claim);
    for (const id of ['0', '1', '2', '3']) {
      const result = gameFor(inbox, id);
      expect(result.phase).toBe('dealEnd');
      expect(result.deal?.claim).toEqual({ seat: 1, count: 4 });
      expect(result.deal?.hands).toEqual([[], [], [], []]);
      expect(result.deal?.result?.trickWinners.slice(-4)).toEqual([1, 1, 1, 1]);
      expect(result.history).toHaveLength(1);
    }
    manager.dispose();
  });

  it('създава стая, включва играчи по код и отказва невалидни или пълни стаи', () => {
    const { manager, inbox } = setup();
    manager.handle('alice', { type: 'createRoom', name: '  Алиса\u0007  ', difficulty: 'hard' });

    const created = roomFor(inbox, 'alice');
    expect(created.code).toMatch(CODE_PATTERN);
    expect(created.status).toBe('lobby');
    expect(created.game).toBeNull();
    expect(created.you).toEqual({ playerId: expect.any(String), seat: 0, isHost: true });
    expect(created.seats[0]).toMatchObject({
      seat: 0,
      name: 'Алиса',
      isBot: false,
      isHost: true,
      connected: true,
      isYou: true,
    });
    expect(created.seats.slice(1)).toEqual([null, null, null]);

    manager.handle('bob', {
      type: 'joinRoom',
      code: `  ${created.code.toLowerCase()} `,
      name: 'Борис',
    });
    const bob = roomFor(inbox, 'bob');
    expect(bob.code).toBe(created.code);
    expect(bob.you.seat).toBe(1);
    expect(bob.you.isHost).toBe(false);
    expect(bob.you.playerId).not.toBe(created.you.playerId);
    expect(bob.seats[1]).toMatchObject({ name: 'Борис', isYou: true, isHost: false });
    expect(bob.seats[0]).toMatchObject({ name: 'Алиса', isYou: false, isHost: true });

    const aliceView = roomFor(inbox, 'alice');
    expect(aliceView.seats[0]?.isYou).toBe(true);
    expect(aliceView.seats[1]).toMatchObject({ name: 'Борис', isYou: false });

    manager.handle('carol', { type: 'joinRoom', code: created.code, name: 'Каролина' });
    manager.handle('dave', { type: 'joinRoom', code: created.code, name: 'Даниел' });
    expect(roomFor(inbox, 'dave').you.seat).toBe(3);

    manager.handle('eve', { type: 'joinRoom', code: created.code, name: 'Ева' });
    expect(errorsFor(inbox, 'eve')).toEqual(['room_full']);

    manager.handle('bad-short', { type: 'joinRoom', code: 'AB', name: 'Иван' });
    expect(errorsFor(inbox, 'bad-short')).toEqual(['bad_code']);

    manager.handle('bad-type', { type: 'joinRoom', code: 42, name: 'Иван' });
    expect(errorsFor(inbox, 'bad-type')).toEqual(['bad_code']);

    manager.handle('missing', { type: 'joinRoom', code: '00000', name: 'Иван' });
    expect(errorsFor(inbox, 'missing')).toEqual(['room_not_found']);
  });

  it('позволява на госта и домакина да сменят отбора преди старта', () => {
    const { manager, inbox } = setup();
    manager.handle('alice', { type: 'createRoom', name: 'Алиса' });
    const { code, you: host } = roomFor(inbox, 'alice');
    manager.handle('bob', { type: 'joinRoom', code, name: 'Борис' });
    const guest = roomFor(inbox, 'bob').you;

    manager.handle('bob', { type: 'switchTeam', seat: 2 });
    expect(roomFor(inbox, 'bob').you).toEqual({ ...guest, seat: 2 });
    expect(roomFor(inbox, 'alice').seats[1]).toBeNull();
    expect(roomFor(inbox, 'alice').seats[2]).toMatchObject({ name: 'Борис', seat: 2 });

    manager.handle('alice', { type: 'switchTeam', seat: 1 });
    expect(roomFor(inbox, 'alice').you).toEqual({ ...host, seat: 1 });
    expect(roomFor(inbox, 'bob').seats[0]).toBeNull();
    expect(roomFor(inbox, 'bob').seats[1]).toMatchObject({ name: 'Алиса', isHost: true });

    manager.handle('alice', { type: 'startGame' });
    expect(roomFor(inbox, 'alice').status).toBe('playing');
    expect(roomFor(inbox, 'bob').you.seat).toBe(2);
    manager.handle('bob', { type: 'switchTeam', seat: 3 });
    expect(errorsFor(inbox, 'bob')).toEqual(['invalid_action']);
  });

  it('при избор на едно място само първият играч се премества', () => {
    const { manager, inbox } = setup();
    manager.handle('alice', { type: 'createRoom', name: 'Алиса' });
    const { code } = roomFor(inbox, 'alice');
    manager.handle('bob', { type: 'joinRoom', code, name: 'Борис' });
    manager.handle('carol', { type: 'joinRoom', code, name: 'Каролина' });
    manager.handle('carol', { type: 'switchTeam', seat: 3 });
    manager.handle('alice', { type: 'switchTeam', seat: 3 });
    expect(errorsFor(inbox, 'alice')).toEqual(['invalid_action']);
    manager.handle('dave', { type: 'joinRoom', code, name: 'Даниел' });
    expect(roomFor(inbox, 'dave').seats.map((seat) => seat?.name)).toEqual([
      'Алиса', 'Борис', 'Даниел', 'Каролина',
    ]);
  });

  it('в лобито напускането освобождава място и прехвърля домакинството', () => {
    const { manager, inbox } = setup();
    manager.handle('alice', { type: 'createRoom', name: 'Алиса' });
    const code = roomFor(inbox, 'alice').code;
    manager.handle('bob', { type: 'joinRoom', code, name: 'Борис' });
    manager.handle('carol', { type: 'joinRoom', code, name: 'Каролина' });

    manager.disconnect('alice');
    const bobView = roomFor(inbox, 'bob');
    expect(bobView.seats[0]).toBeNull();
    expect(bobView.you.isHost).toBe(true);
    expect(bobView.seats[1]).toMatchObject({ name: 'Борис', isYou: true, isHost: true });
    expect(roomFor(inbox, 'carol').you.isHost).toBe(false);

    manager.handle('carol', { type: 'leaveRoom' });
    expect(inbox['carol']?.at(-1)).toEqual({ type: 'left' });
    expect(roomFor(inbox, 'bob').seats[2]).toBeNull();

    manager.handle('bob', { type: 'leaveRoom' });
    expect(inbox['bob']?.at(-1)).toEqual({ type: 'left' });

    manager.handle('dave', { type: 'joinRoom', code, name: 'Даниел' });
    expect(errorsFor(inbox, 'dave')).toEqual(['room_not_found']);
  });

  it('запазва мястото при прекъсване в игра, бот играе вместо играча, а reconnect го връща', () => {
    const { manager, inbox } = setup();
    manager.handle('alice', { type: 'createRoom', name: 'Алиса' });
    const { code } = roomFor(inbox, 'alice');
    manager.handle('bob', { type: 'joinRoom', code, name: 'Борис' });
    const bobId = roomFor(inbox, 'bob').you.playerId;

    manager.handle('alice', { type: 'startGame' });
    const started = roomFor(inbox, 'alice');
    expect(started.status).toBe('playing');
    expect(started.game?.phase).toBe('bidding');

    const aliceGame = gameFor(inbox, 'alice');
    const bobGame = gameFor(inbox, 'bob');
    expect(aliceGame.deal!.hands[0]).toHaveLength(5);
    expect(isHidden(aliceGame.deal!.hands[0])).toBe(false);
    expect(isHidden(aliceGame.deal!.hands[1])).toBe(true);
    expect(isHidden(aliceGame.deal!.hands[2])).toBe(true);
    expect(isHidden(bobGame.deal!.hands[0])).toBe(true);
    expect(isHidden(bobGame.deal!.hands[1])).toBe(false);
    expect(aliceGame.seed).toBe(0);
    expect(aliceGame.rngState).toBe(0);
    expect(aliceGame.deal!.undealt).toEqual([]);
    expect(started.seats[2]).toMatchObject({ name: 'Мария', isBot: true, connected: true });
    expect(started.seats[3]).toMatchObject({ name: 'Георги', isBot: true, connected: true });

    // Ред е на Борис (място 1) – сървърът не играе вместо свързан човек.
    expect(started.game!.deal!.bidTurn).toBe(1);
    advance();
    expect(gameFor(inbox, 'alice').deal!.bids).toHaveLength(0);

    manager.disconnect('bob');
    const afterDisconnect = roomFor(inbox, 'alice');
    expect(afterDisconnect.status).toBe('playing');
    expect(afterDisconnect.seats[1]).toMatchObject({
      name: 'Борис',
      isBot: false,
      connected: false,
    });

    advance();
    const afterBotBid = gameFor(inbox, 'alice');
    expect(afterBotBid.deal!.bids).toHaveLength(1);
    expect(afterBotBid.deal!.bids[0].player).toBe(1);
    expect(afterBotBid.deal!.bidTurn).not.toBe(1);

    manager.handle('newcomer', { type: 'joinRoom', code, name: 'Късен' });
    expect(errorsFor(inbox, 'newcomer')).toEqual(['room_in_progress']);

    manager.handle('bob2', { type: 'joinRoom', code, name: '', playerId: bobId });
    const reconnected = roomFor(inbox, 'bob2');
    expect(reconnected.you).toMatchObject({ playerId: bobId, seat: 1, isHost: false });
    expect(reconnected.seats[1]).toMatchObject({
      name: 'Борис',
      connected: true,
      isYou: true,
      isHost: false,
    });
    expect(reconnected.game?.deal!.bids).toHaveLength(1);
    expect(isHidden(reconnected.game!.deal!.hands[1])).toBe(false);
    expect(roomFor(inbox, 'alice').seats[1]?.connected).toBe(true);

    // Старата връзка вече не може да действа.
    manager.handle('bob', { type: 'bid', action: { type: 'pass' } });
    expect(errorsFor(inbox, 'bob')).toEqual(['invalid_action']);

    // Следващият по ред бот продължава играта.
    advance();
    expect(gameFor(inbox, 'alice').deal!.bids).toHaveLength(2);
  });

  it('само домакинът стартира нова игра и заявява следващо раздаване/рестарт', () => {
    const { manager, inbox } = setup();
    manager.handle('alice', { type: 'createRoom', name: 'Алиса' });
    const { code } = roomFor(inbox, 'alice');
    manager.handle('bob', { type: 'joinRoom', code, name: 'Борис' });
    manager.handle('alice', { type: 'startGame' });

    manager.handle('bob', { type: 'startGame' });
    manager.handle('bob', { type: 'nextDeal' });
    manager.handle('bob', { type: 'restart' });
    expect(errorsFor(inbox, 'bob')).toEqual(['not_host', 'not_host', 'not_host']);

    manager.handle('alice', { type: 'startGame' });
    manager.handle('alice', { type: 'nextDeal' });
    manager.handle('alice', { type: 'restart' });
    expect(errorsFor(inbox, 'alice')).toEqual([
      'invalid_action',
      'invalid_action',
      'invalid_action',
    ]);

    manager.handle('nobody', null);
    manager.handle('nobody', { type: 'unknown' });
    expect(errorsFor(inbox, 'nobody')).toEqual(['generic', 'generic']);

    manager.handle('alice', { type: 'play', card: { suit: 'Z', rank: '7' } });
    manager.handle('alice', { type: 'declare', combos: 'bad', belots: [] });
    expect(errorsFor(inbox, 'alice').slice(-2)).toEqual(['invalid_action', 'invalid_action']);

    manager.handle('pinger', { type: 'ping' });
    expect(inbox['pinger']).toEqual([{ type: 'pong' }]);
  });

  it('напускане в игра: бот поема мястото, а при напускане на домакина друг играч поема домакинството', () => {
    const first = setup();
    first.manager.handle('alice', { type: 'createRoom', name: 'Алиса' });
    const firstCode = roomFor(first.inbox, 'alice').code;
    first.manager.handle('bob', { type: 'joinRoom', code: firstCode, name: 'Борис' });
    first.manager.handle('alice', { type: 'startGame' });
    expect(gameFor(first.inbox, 'alice').deal!.bidTurn).toBe(1);

    first.manager.handle('bob', { type: 'leaveRoom' });
    expect(first.inbox['bob']?.at(-1)).toEqual({ type: 'left' });
    const afterBobLeft = roomFor(first.inbox, 'alice');
    expect(afterBobLeft.seats[1]).toMatchObject({ name: 'Иван', isBot: true, connected: true });
    expect(afterBobLeft.you.isHost).toBe(true);
    advance();
    expect(gameFor(first.inbox, 'alice').deal!.bids[0]).toMatchObject({
      player: 1,
      action: expect.any(Object),
    });
    first.manager.dispose();

    const second = setup();
    second.manager.handle('alice', { type: 'createRoom', name: 'Алиса' });
    const secondCode = roomFor(second.inbox, 'alice').code;
    second.manager.handle('bob', { type: 'joinRoom', code: secondCode, name: 'Борис' });
    second.manager.handle('alice', { type: 'startGame' });

    second.manager.handle('alice', { type: 'leaveRoom' });
    expect(second.inbox['alice']?.at(-1)).toEqual({ type: 'left' });
    const bobView = roomFor(second.inbox, 'bob');
    expect(bobView.you.isHost).toBe(true);
    expect(bobView.seats[0]).toMatchObject({ name: 'Компютър', isBot: true, connected: true });
    expect(bobView.seats[1]).toMatchObject({ name: 'Борис', isHost: true, isBot: false });
    second.manager.dispose();
  });

  it('при прекъсване на домакина в игра друг свързан играч може да продължи, а след връщането му домакинството се пази', () => {
    const { manager, inbox } = setup();
    manager.handle('alice', { type: 'createRoom', name: 'Алиса' });
    const created = roomFor(inbox, 'alice');
    const code = created.code;
    const aliceId = created.you.playerId;
    manager.handle('bob', { type: 'joinRoom', code, name: 'Борис' });
    manager.handle('alice', { type: 'startGame' });

    manager.disconnect('alice');
    const bobView = roomFor(inbox, 'bob');
    expect(bobView.you.isHost).toBe(true);
    expect(bobView.seats[0]).toMatchObject({
      name: 'Алиса',
      isBot: false,
      isHost: true,
      connected: false,
    });
    expect(bobView.seats[1]).toMatchObject({
      name: 'Борис',
      isBot: false,
      isHost: false,
      connected: true,
    });

    // Боб (място 1) обявява NT; ако ботовете наддадат (например AT), Боб пасва,
    // докато търгът приключи и раздаването започне.
    manager.handle('bob', { type: 'bid', action: { type: 'contract', kind: 'NT' } });
    let guard = 0;
    while (gameFor(inbox, 'bob').phase !== 'dealEnd' && guard++ < 5000) {
      const game = gameFor(inbox, 'bob');
      if (game.phase === 'bidding' && game.deal!.bidTurn === 1) {
        // Ботовете може да наддадат над NT (например AT), затова Боб пасва,
        // когато редът му за наддаване дойде отново.
        manager.handle('bob', { type: 'bid', action: { type: 'pass' } });
      } else if (game.phase === 'playing' && game.deal!.turn === 1) {
        const card = legalCards(game.deal!.hands[1], game.deal!.current, game.deal!.contract!, 1)[0];
        manager.handle('bob', { type: 'play', card });
      } else {
        advance();
      }
    }
    expect(guard).toBeLessThan(5000);
    expect(gameFor(inbox, 'bob').phase).toBe('dealEnd');
    expect(errorsFor(inbox, 'bob')).toEqual([]);

    // Домакинът още го няма, но Боб може да пусне следващото раздаване.
    manager.handle('bob', { type: 'nextDeal' });
    expect(errorsFor(inbox, 'bob')).toEqual([]);
    expect(roomFor(inbox, 'bob').game).toMatchObject({ dealNumber: 2, phase: 'bidding' });

    // Домакинът се връща и отново е единственият с домакински права.
    manager.handle('alice2', { type: 'joinRoom', code, name: '', playerId: aliceId });
    expect(roomFor(inbox, 'alice2').you).toMatchObject({
      playerId: aliceId,
      seat: 0,
      isHost: true,
    });
    expect(roomFor(inbox, 'bob').you.isHost).toBe(false);
    expect(roomFor(inbox, 'bob').seats[0]).toMatchObject({ isHost: true, connected: true });
    manager.handle('bob', { type: 'nextDeal' });
    expect(errorsFor(inbox, 'bob')).toEqual(['not_host']);
  });

  it('изиграва цяла игра с ботове до gameEnd и връща стаята в лобито при restart', () => {
    const { manager, inbox } = setup();
    manager.handle('host', { type: 'createRoom', name: 'Домакин', difficulty: 'normal' });
    manager.handle('host', { type: 'startGame' });

    let sawDeclared = false;
    let dealsFinished = 0;
    let steps = 0;
    let finalRoom: RoomSnapshot | null = null;

    for (; steps < 30000; steps++) {
      const room = roomFor(inbox, 'host');
      const game = room.game;
      if (!game) throw new Error('game missing during simulation');
      const phase = game.phase;
      const deal = game.deal;

      if (phase === 'gameEnd') {
        finalRoom = room;
        break;
      }
      if (phase === 'bidding') {
        if (!deal) throw new Error('deal missing during bidding');
        if (deal.bidTurn === 0) {
          const action: BidAction =
            deal.contract === 'AT' ? { type: 'pass' } : { type: 'contract', kind: 'AT' };
          manager.handle('host', { type: 'bid', action });
        } else {
          advance();
        }
        continue;
      }
      if (phase === 'finalDeal' || phase === 'trickEnd') {
        advance();
        continue;
      }
      if (phase === 'dealEnd') {
        dealsFinished += 1;
        manager.handle('host', { type: 'nextDeal' });
        continue;
      }
      if (phase === 'playing') {
        if (!deal) throw new Error('deal missing during play');
        const declaration = deal.declarations[0];
        if (deal.contract !== 'NT' && declaration && !declaration.revealed && !declaration.decided) {
          manager.handle('host', { type: 'declare', combos: [], belots: [] });
          continue;
        }
        if (declaration?.decided) sawDeclared = true;
        if (deal.turn === 0) {
          const card = legalCards(deal.hands[0], deal.current, deal.contract!, 0)[0];
          if (!card) throw new Error('no legal card on turn');
          manager.handle('host', { type: 'play', card });
        } else {
          advance();
        }
        continue;
      }
      throw new Error(`unexpected phase: ${String(phase)}`);
    }

    expect(errorsFor(inbox, 'host')).toEqual([]);
    expect(finalRoom, 'game should reach gameEnd').not.toBeNull();
    expect(steps).toBeLessThan(30000);
    expect(dealsFinished).toBeGreaterThan(0);
    expect(sawDeclared).toBe(true);
    expect(finalRoom!.game?.phase).toBe('gameEnd');
    expect([0, 1]).toContain(finalRoom!.game?.winner);
    expect(Math.max(...finalRoom!.game!.scores)).toBeGreaterThanOrEqual(151);

    manager.handle('host', { type: 'restart' });
    const lobby = roomFor(inbox, 'host');
    expect(lobby.status).toBe('lobby');
    expect(lobby.game).toBeNull();
    expect(lobby.seats[0]).toMatchObject({ name: 'Домакин', isYou: true, isHost: true });
    expect(lobby.seats.slice(1)).toEqual([null, null, null]);

    manager.handle('host', { type: 'startGame' });
    const next = roomFor(inbox, 'host');
    expect(next.status).toBe('playing');
    expect(next.game?.dealNumber).toBe(1);
    expect(next.seats[1]).toMatchObject({ isBot: true });
  });
});

describe('sanitizeStateFor', () => {
  it('скрива чуждите карти, неразкритите анонси и вътрешния RNG, без да променя оригинала', () => {
    const game = new BelotGame({ seed: 123 });
    game.start();
    game.bid(1, { type: 'contract', kind: 'H' });
    game.bid(2, { type: 'pass' });
    game.bid(3, { type: 'pass' });
    game.bid(0, { type: 'pass' });
    expect(game.state.phase).toBe('finalDeal');

    const deal = game.state.deal!;
    deal.declarations[1].combos = [
      {
        kind: 'kare',
        points: 200,
        rank: 'J',
        seat: 1,
        cards: [
          { suit: 'C', rank: 'J' },
          { suit: 'D', rank: 'J' },
          { suit: 'H', rank: 'J' },
          { suit: 'S', rank: 'J' },
        ],
      },
    ];
    deal.declarations[1].revealed = false;
    deal.lostBelots = ['0:H', '1:H', '2:C'];

    const originalHands = deal.hands.map((hand) => hand.map((card) => ({ ...card })));
    const clean = sanitizeStateFor(game.state, 0);

    expect(clean.seed).toBe(0);
    expect(clean.rngState).toBe(0);
    expect(clean.deal!.undealt).toEqual([]);
    expect(clean.deal!.hands[0]).toEqual(originalHands[0]);
    for (const seat of [1, 2, 3] as Seat[]) {
      expect(clean.deal!.hands[seat]).toHaveLength(originalHands[seat].length);
      expect(isHidden(clean.deal!.hands[seat])).toBe(true);
    }
    expect(clean.deal!.declarations[0]).toEqual(deal.declarations[0]);
    expect(clean.deal!.declarations[1].combos).toEqual([]);
    expect(clean.deal!.lostBelots).toEqual(['0:H']);

    // Оригиналът е непокътнат.
    expect(game.state.deal!.lostBelots).toEqual(['0:H', '1:H', '2:C']);
    expect(game.state.deal!.hands[1]).toEqual(originalHands[1]);
    expect(game.state.deal!.declarations[1].combos).toHaveLength(1);

    // Разкритите чужди анонси се виждат, а собствените – от своя играч.
    deal.declarations[1].revealed = true;
    const revealed = sanitizeStateFor(game.state, 0);
    expect(revealed.deal!.declarations[1].combos).toHaveLength(1);
    expect(revealed.deal!.declarations[1].combos[0]).toMatchObject({ kind: 'kare', rank: 'J', seat: 1 });

    const forSeatOne = sanitizeStateFor(game.state, 1);
    expect(forSeatOne.deal!.hands[1]).toEqual(originalHands[1]);
    expect(isHidden(forSeatOne.deal!.hands[0])).toBe(true);
    expect(forSeatOne.deal!.declarations[1].combos).toHaveLength(1);
    expect(forSeatOne.deal!.declarations[0].combos).toEqual([]);
  });
});
