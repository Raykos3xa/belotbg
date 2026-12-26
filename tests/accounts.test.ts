import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountStore } from '../server/accounts';
import { RoomManager, type FinishedGameSummary, type SendFn } from '../server/rooms';
import { teamOf } from '../src/engine/cards';
import { legalCards } from '../src/engine/rules';
import type { BidAction } from '../src/engine/types';
import type { RoomSnapshot, ServerMessage } from '../src/online/protocol';
import { scorecard } from '../src/online/account';

const DELAY = 40;
const dirs: string[] = [];

function tempFile(): string {
  const dir = mkdtempSync(join(tmpdir(), 'belot-accounts-'));
  dirs.push(dir);
  return join(dir, 'db.json');
}

function registerOrThrow(store: AccountStore, username: string, password: string) {
  const result = store.register(username, password);
  if (!result.ok) throw new Error(`register failed: ${result.error}`);
  return result;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('акаунти', () => {
  it('регистрира, влиза, пази сесията след презареждане и излиза', () => {
    const file = tempFile();
    const store = new AccountStore(file);

    const reg = registerOrThrow(store, '  Иван_Белот ', 'secret1');
    expect(reg.profile.username).toBe('Иван_Белот');
    expect(reg.profile.displayName).toBe('Иван_Белот');
    expect(reg.profile.stats.gamesPlayed).toBe(0);
    expect(store.authenticate(reg.token)?.id).toBe(reg.profile.id);

    expect(store.register('иван_белот', 'other')).toEqual({ ok: false, error: 'username_taken' });
    expect(store.register('x', 'other')).toEqual({ ok: false, error: 'invalid_username' });
    expect(store.register('Без парола', '12')).toEqual({ ok: false, error: 'weak_password' });
    expect(store.login('Иван_Белот', 'wrong')).toEqual({ ok: false, error: 'invalid_credentials' });
    expect(store.login('няма', 'secret1')).toEqual({ ok: false, error: 'invalid_credentials' });

    const login = store.login('иван_белот', 'secret1');
    expect(login.ok).toBe(true);
    if (!login.ok) return;
    expect(login.profile.id).toBe(reg.profile.id);
    expect(login.token).not.toBe(reg.token);

    // Нов екземпляр от същия файл – сесията и акаунтът оцеляват.
    const reloaded = new AccountStore(file);
    expect(reloaded.authenticate(login.token)?.username).toBe('Иван_Белот');
    expect(reloaded.authenticate(reg.token)?.username).toBe('Иван_Белот');

    expect(reloaded.logout(login.token)).toBe(true);
    expect(reloaded.authenticate(login.token)).toBeNull();
    expect(reloaded.authenticate(reg.token)?.username).toBe('Иван_Белот');
    expect(reloaded.authenticate('short')).toBeNull();
  });

  it('пази допълнителните полета на профила и позволява редакция и смяна на парола', () => {
    const file = tempFile();
    const store = new AccountStore(file);
    const reg = store.register('vanko', 'pass1234', {
      displayName: '  Ванко   Играча ',
      email: ' Vanko@Example.COM ',
      avatar: 'crown',
      favoriteSuit: 'H',
    });
    expect(reg.ok).toBe(true);
    if (!reg.ok) return;
    expect(reg.profile.displayName).toBe('Ванко Играча');
    expect(reg.profile.email).toBe('vanko@example.com');
    expect(reg.profile.avatar).toBe('crown');
    expect(reg.profile.favoriteSuit).toBe('H');

    // Невалидни допълнителни полета при регистрация.
    expect(store.register('badmail', 'pass1234', { email: 'not-an-email' })).toEqual({
      ok: false,
      error: 'invalid_email',
    });
    // Празното име при регистрация просто води до потребителското име.
    const blank = store.register('blankname', 'pass1234', { displayName: '   ' });
    expect(blank.ok && blank.profile.displayName).toBe('blankname');
    expect(
      store.register('badname', 'pass1234', { displayName: 'това име е прекалено дълго за профил' }),
    ).toEqual({
      ok: false,
      error: 'invalid_display_name',
    });
    expect(store.register('badavatar', 'pass1234', { avatar: 'nope' })).toEqual({
      ok: false,
      error: 'invalid_input',
    });

    // Стари записи без новите полета получават стойности по подразбиране.
    const legacy = new AccountStore(file);
    expect(legacy.authenticate(reg.token)?.avatar).toBe('crown');

    // Редакция на профила.
    const edited = store.updateProfile(reg.profile.id, {
      displayName: 'Ванко',
      email: null,
      avatar: 'bolt',
      favoriteSuit: 'S',
    });
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    expect(edited.profile).toMatchObject({
      displayName: 'Ванко',
      email: null,
      avatar: 'bolt',
      favoriteSuit: 'S',
    });
    expect(store.updateProfile(reg.profile.id, { displayName: '' })).toEqual({
      ok: false,
      error: 'invalid_display_name',
    });
    expect(store.updateProfile(reg.profile.id, { email: 'oops' })).toEqual({
      ok: false,
      error: 'invalid_email',
    });
    expect(store.updateProfile(reg.profile.id, { avatar: 'nope' })).toEqual({
      ok: false,
      error: 'invalid_input',
    });
    expect(store.updateProfile('missing-user', { displayName: 'Х' })).toEqual({
      ok: false,
      error: 'invalid_input',
    });

    // Смяна на паролата: грешна текуща, слаба нова, успешна.
    expect(store.changePassword(reg.profile.id, 'wrong', 'newpass99')).toEqual({
      ok: false,
      error: 'wrong_password',
    });
    expect(store.changePassword(reg.profile.id, 'pass1234', '12')).toEqual({
      ok: false,
      error: 'weak_password',
    });
    const changed = store.changePassword(reg.profile.id, 'pass1234', 'newpass99');
    expect(changed.ok).toBe(true);
    expect(store.login('vanko', 'pass1234')).toEqual({ ok: false, error: 'invalid_credentials' });
    const relogin = store.login('vanko', 'newpass99');
    expect(relogin.ok).toBe(true);

    // Промените оцеляват след презареждане от файла.
    const reloaded = new AccountStore(file).authenticate(reg.token);
    expect(reloaded).toMatchObject({
      displayName: 'Ванко',
      email: null,
      avatar: 'bolt',
      favoriteSuit: 'S',
    });
  });

  it('keeps separate rankings by wins then win rate and returns only public fields', () => {
    const store = new AccountStore(tempFile());
    const [anna, boris, dan] = ['Anna', 'Boris', 'Dan'].map(name => registerOrThrow(store, name, 'pass1234').profile);
    const win = { at: new Date().toISOString(), won: true, teamScore: 151, opponentScore: 102, deals: 8 };
    for (const user of [anna, boris, dan]) store.recordGame(user.id, { ...win, mode: 'online' });
    store.recordGame(anna.id, { ...win, mode: 'online', won: false, teamScore: 102, opponentScore: 151 });
    store.recordGame(anna.id, { ...win, mode: 'local' });
    expect(store.leaderboard('online', anna.id)).toEqual([
      { rank: 1, displayName: 'Boris', avatar: boris.avatar, wins: 1, games: 1, isYou: false },
      { rank: 1, displayName: 'Dan', avatar: dan.avatar, wins: 1, games: 1, isYou: false },
      { rank: 3, displayName: 'Anna', avatar: anna.avatar, wins: 1, games: 2, isYou: true },
    ]);
    expect(store.leaderboard('local')).toEqual([
      { rank: 1, displayName: 'Anna', avatar: anna.avatar, wins: 1, games: 1, isYou: false },
    ]);
    store.recordGame(anna.id, { ...win, mode: 'online' });
    expect(store.leaderboard('online')[0]).toMatchObject({ rank: 1, displayName: 'Anna', wins: 2 });
  });

  it('записва статистика и история на игрите', () => {
    const file = tempFile();
    const store = new AccountStore(file);
    const reg = registerOrThrow(store, 'Мария', 'pass1234');

    const first = store.recordGame(reg.profile.id, {
      at: '2026-01-01T10:00:00.000Z',
      mode: 'online',
      won: true,
      teamScore: 152,
      opponentScore: 90,
      deals: 7,
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.profile.stats).toMatchObject({
      gamesPlayed: 1,
      gamesWon: 1,
      dealsPlayed: 7,
      onlineGamesPlayed: 1,
      onlineGamesWon: 1,
      localGamesPlayed: 0,
      localGamesWon: 0,
      lastPlayedAt: '2026-01-01T10:00:00.000Z',
    });
    expect(first.profile.recentGames).toHaveLength(1);

    store.recordGame(reg.profile.id, {
      at: '2026-01-02T10:00:00.000Z',
      mode: 'local',
      won: false,
      teamScore: 110,
      opponentScore: 151,
      deals: 9,
    });
    const afterReload = new AccountStore(file).authenticate(reg.token);
    expect(afterReload?.stats).toMatchObject({
      gamesPlayed: 2,
      gamesWon: 1,
      dealsPlayed: 16,
      onlineGamesPlayed: 1,
      onlineGamesWon: 1,
      localGamesPlayed: 1,
      localGamesWon: 0,
    });
    expect(afterReload?.recentGames.map((game) => game.mode)).toEqual(['local', 'online']);
    expect(afterReload?.recentGames[0]).toMatchObject({
      won: false,
      teamScore: 110,
      opponentScore: 151,
      deals: 9,
    });

    expect(store.recordGame('missing-user', {
      at: '2026-01-03T10:00:00.000Z',
      mode: 'local',
      won: true,
      teamScore: 151,
      opponentScore: 0,
      deals: 1,
    })).toEqual({ ok: false, error: 'invalid_input' });
  });

  it('онлайн стая използва името от акаунта и записва резултата в края на играта', () => {
    const file = tempFile();
    const store = new AccountStore(file);
    const reg = registerOrThrow(store, 'Петър', 'pass1234');
    const inbox: Record<string, ServerMessage[]> = {};
    const send: SendFn = (clientId, message) => {
      (inbox[clientId] ??= []).push(message);
    };
    const finished: FinishedGameSummary[] = [];
    const manager = new RoomManager(send, {
      delayMs: DELAY,
      difficulty: 'normal',
      resolveAccount: (token) => {
        const profile = store.authenticate(token);
        return profile ? { id: profile.id, displayName: profile.displayName } : null;
      },
      onGameFinished: (summary) => {
        finished.push(summary);
        const at = new Date().toISOString();
        for (const player of summary.players) {
          const team = teamOf(player.seat);
          store.recordGame(player.userId, {
            at,
            mode: 'online',
            won: team === summary.winner,
            teamScore: summary.scores[team],
            opponentScore: summary.scores[1 - team],
            deals: summary.deals,
            scores: scorecard(summary.history, team),
          });
        }
      },
    });

    const roomFor = (clientId: string): RoomSnapshot => {
      const messages = inbox[clientId] ?? [];
      for (let i = messages.length - 1; i >= 0; i--) {
        const message = messages[i];
        if (message.type === 'room') return message.room;
      }
      throw new Error(`no room snapshot for ${clientId}`);
    };
    const advance = () => vi.advanceTimersByTime(DELAY + 5);

    manager.handle('host', {
      type: 'createRoom',
      name: 'Гост',
      difficulty: 'normal',
      token: reg.token,
    });
    const created = roomFor('host');
    expect(created.seats[0]?.name).toBe('Петър');

    manager.handle('host', { type: 'startGame' });
    let finalRoom: RoomSnapshot | null = null;

    for (let steps = 0; steps < 30000; steps++) {
      const room = roomFor('host');
      const game = room.game;
      if (!game) throw new Error('game missing');
      if (game.phase === 'gameEnd') {
        finalRoom = room;
        break;
      }
      if (game.phase === 'bidding') {
        const deal = game.deal!;
        if (deal.bidTurn === 0) {
          const action: BidAction =
            deal.contract === 'AT' ? { type: 'pass' } : { type: 'contract', kind: 'AT' };
          manager.handle('host', { type: 'bid', action });
        } else {
          advance();
        }
        continue;
      }
      if (game.phase === 'finalDeal' || game.phase === 'trickEnd') {
        advance();
        continue;
      }
      if (game.phase === 'dealEnd') {
        manager.handle('host', { type: 'nextDeal' });
        continue;
      }
      if (game.phase === 'playing') {
        const deal = game.deal!;
        const declaration = deal.declarations[0];
        if (deal.contract !== 'NT' && declaration && !declaration.revealed && !declaration.decided) {
          manager.handle('host', { type: 'declare', combos: [], belots: [] });
          continue;
        }
        if (deal.turn === 0) {
          const card = legalCards(deal.hands[0], deal.current, deal.contract!, 0)[0];
          if (!card) throw new Error('no legal card');
          manager.handle('host', { type: 'play', card });
        } else {
          advance();
        }
        continue;
      }
      throw new Error(`unexpected phase: ${String(game.phase)}`);
    }

    expect(finalRoom?.game?.phase).toBe('gameEnd');
    expect(finished).toHaveLength(1);
    expect(finished[0]!.players).toEqual([
      { seat: 0, userId: reg.profile.id, name: 'Петър' },
    ]);
    expect(finished[0]!.deals).toBeGreaterThan(0);

    const profile = new AccountStore(file).authenticate(reg.token);
    const scores = profile?.recentGames[0]?.scores;
    expect(scores).toHaveLength(finished[0].deals);
    expect(scores?.at(-1)).toMatchObject({ us: finished[0].scores[0], them: finished[0].scores[1] });
    expect(profile?.stats.onlineGamesPlayed).toBe(1);
    expect(profile?.stats.gamesPlayed).toBe(1);
    expect(profile?.stats.dealsPlayed).toBe(finished[0]!.deals);
    expect(profile?.recentGames[0]).toMatchObject({
      mode: 'online',
      won: finalRoom?.game?.winner === teamOf(0),
      deals: finished[0]!.deals,
    });
  });
});
