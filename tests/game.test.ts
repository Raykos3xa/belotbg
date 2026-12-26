import { describe, expect, it } from 'vitest';
import { makeDeck } from '../src/engine/cards';
import { BelotGame } from '../src/engine/game';
import type { Card, Seat, Trick } from '../src/engine/types';

function chunkDeck(): Card[][] {
  const deck = makeDeck();
  const chunks: Card[][] = [];
  for (let i = 0; i < 8; i++) chunks.push(deck.slice(i * 4, i * 4 + 4));
  return chunks;
}

function tricksFrom(chunks: Card[][], winners: Seat[]): Trick[] {
  return chunks.map((cards, index) => ({
    leader: 0,
    cards: cards.map((card, position) => ({ player: position as Seat, card })),
    winner: winners[index],
  }));
}

/** Подготвя фиктивна приключила раздаване и вика вътрешния finishDeal. */
function finishFabricated(game: BelotGame, winners: Seat[], declarer: Seat): void {
  const deal = game.state.deal!;
  deal.contract = 'H';
  deal.declarer = declarer;
  deal.contra = 0;
  deal.contraTeam = null;
  deal.declarations = ([0, 1, 2, 3] as Seat[]).map((seat) => ({ seat, combos: [], revealed: false, belot: 0 }));
  deal.belots = [];
  deal.tricks = tricksFrom(chunkDeck(), winners);
  (game as unknown as { finishDeal(): void }).finishDeal();
}

describe('BelotGame — наддаване', () => {
  it('контра и реконтра се записват и наддаването приключва след три паса', () => {
    const game = new BelotGame({ seed: 11 });
    game.start();
    const deal = game.state.deal!;
    expect(deal.bidTurn).toBe(1); // първи обявява играчът вдясно от раздаващия

    expect(game.bid(1, { type: 'contract', kind: 'H' })).toBe(true);
    expect(game.bid(2, { type: 'contra' })).toBe(true);
    expect(deal.contra).toBe(1);
    expect(deal.contraTeam).toBe(0);
    expect(game.bid(3, { type: 'recontra' })).toBe(true);
    expect(deal.contra).toBe(2);

    expect(game.bid(0, { type: 'pass' })).toBe(true);
    expect(game.bid(1, { type: 'pass' })).toBe(true);
    expect(game.state.phase).toBe('bidding');
    expect(game.bid(2, { type: 'pass' })).toBe(true);

    expect(game.state.phase).toBe('finalDeal');
    expect(deal.contra).toBe(2);
    expect(deal.declarer).toBe(1);
    for (const hand of deal.hands) expect(hand).toHaveLength(8);

    game.beginPlay();
    expect(game.state.phase).toBe('playing');
    expect(deal.turn).toBe(1);
  });

  it('съотборник не може да контрира собствената обява', () => {
    const game = new BelotGame({ seed: 5 });
    game.start();
    expect(game.bid(1, { type: 'contract', kind: 'D' })).toBe(true);
    expect(game.bid(2, { type: 'pass' })).toBe(true);
    expect(game.bid(3, { type: 'contra' })).toBe(false);
    expect(game.bid(3, { type: 'pass' })).toBe(true);
    expect(game.bid(0, { type: 'contra' })).toBe(true);
    expect(game.state.deal!.contra).toBe(1);
  });

  it('не може да се обяви по-слаб договор', () => {
    const game = new BelotGame({ seed: 9 });
    game.start();
    expect(game.bid(1, { type: 'contract', kind: 'S' })).toBe(true);
    expect(game.bid(2, { type: 'contract', kind: 'H' })).toBe(false);
    expect(game.bid(2, { type: 'contract', kind: 'NT' })).toBe(true);
  });

  it('четири паса означават пас-раздаване и смяна на раздаващия', () => {
    const game = new BelotGame({ seed: 7 });
    game.start();
    for (let i = 0; i < 4; i++) {
      expect(game.bid(game.state.deal!.bidTurn, { type: 'pass' })).toBe(true);
    }
    expect(game.state.deal!.passedOut).toBe(true);
    expect(game.state.phase).toBe('dealEnd');
    expect(game.state.scores).toEqual([0, 0]);

    game.nextDeal();
    expect(game.state.dealNumber).toBe(2);
    expect(game.state.deal!.dealer).toBe(1);
    expect(game.state.deal!.bidTurn).toBe(2);
  });
});

describe('BelotGame — край на играта', () => {
  it('с капо не се излиза — изиграва се още едно раздаване', () => {
    const game = new BelotGame({ seed: 21 });
    game.start();
    game.state.scores = [140, 100];

    finishFabricated(game, [0, 0, 0, 0, 0, 0, 0, 0], 0);
    const first = game.state.deal!.result!;
    expect(first.capot).toBe(true);
    expect(game.state.scores[0]).toBeGreaterThanOrEqual(151);
    expect(game.state.winner).toBeNull();
    expect(game.state.extraDeal).toBe(true);
    expect(game.state.phase).toBe('dealEnd');

    // Още едно раздаване: вече не е капо и водачът печели играта.
    game.nextDeal();
    expect(game.state.dealNumber).toBe(2);
    expect(game.state.phase).toBe('bidding');
    expect(game.state.extraDeal).toBe(false);
    finishFabricated(game, [1, 0, 0, 0, 0, 0, 0, 0], 0);
    expect(game.state.deal!.result!.capot).toBe(false);
    expect(game.state.winner).toBe(0);
    expect(game.state.extraDeal).toBe(false);
    expect(game.state.phase).toBe('dealEnd');

    game.nextDeal();
    expect(game.state.phase).toBe('gameEnd');
  });

  it('при 151 без капо играта приключва веднага', () => {
    const game = new BelotGame({ seed: 22 });
    game.start();
    game.state.scores = [145, 100];
    finishFabricated(game, [1, 0, 0, 0, 0, 0, 0, 0], 0);
    expect(game.state.deal!.result!.capot).toBe(false);
    expect(game.state.scores[0]).toBeGreaterThanOrEqual(151);
    expect(game.state.extraDeal).toBe(false);
    expect(game.state.winner).toBe(0);

    game.nextDeal();
    expect(game.state.phase).toBe('gameEnd');
  });

  it('при равенство над 151 играта продължава', () => {
    const game = new BelotGame({ seed: 23 });
    game.start();
    // След раздаването резултатът става 156–156 (равенство над 151).
    game.state.scores = [141, 155];
    finishFabricated(game, [1, 0, 0, 0, 0, 0, 0, 0], 0);
    expect(game.state.scores).toEqual([156, 156]);
    expect(game.state.winner).toBeNull();

    game.nextDeal();
    expect(game.state.dealNumber).toBe(2);
    expect(game.state.phase).toBe('bidding');
  });
});
