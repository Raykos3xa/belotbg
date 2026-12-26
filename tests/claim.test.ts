import { describe, expect, it } from 'vitest';
import { cardKey } from '../src/engine/cards';
import { claimLine } from '../src/engine/claim';
import { BelotGame } from '../src/engine/game';
import type { ContractKind } from '../src/engine/types';
import { sanitizeStateFor } from '../src/online/sanitize';

function start(seed: number, kind: ContractKind) {
  const game = new BelotGame({ seed, targetScore: 1 });
  game.start();
  game.bid(1, { type: 'contract', kind });
  for (const seat of [2, 3, 0] as const) game.bid(seat, { type: 'pass' });
  game.beginPlay();
  return game;
}

function playCards(game: BelotGame, count: number) {
  for (let i = 0; i < count; i++) {
    const seat = game.deal!.turn;
    game.playCard(seat, game.legalMoves(seat)[0]);
    game.resolveTrick();
  }
}

describe('Свалям картите', () => {
  it('rejects an unplayed first trick and side-suit winners exposed to a trump', () => {
    const game = start(2, 'S');
    expect(game.claim(1)).toBe(false);
    playCards(game, 24);
    expect(game.handOf(1).map(cardKey)).toEqual(['10H', 'KH']);
    const before = structuredClone(game.state);
    expect(game.claim(1)).toBe(false);
    expect(game.state).toEqual(before);
    playCards(game, 4);
    expect(game.claim(game.deal!.turn)).toBe(false);
  });

  it('takes a partial trick and scores NT last ten and capot, including the extra deal', () => {
    const game = start(2, 'NT');
    playCards(game, 26);
    expect(claimLine(sanitizeStateFor(game.state, 0), 0)?.map(cardKey)).toEqual(['KD', 'JS']);
    expect(game.claim(1)).toBe(false);
    expect(game.claim(0)).toBe(true);
    expect(game.deal?.result?.trickWinners.slice(-2)).toEqual([0, 0]);
    expect(game.deal?.result?.tallies[0].raw).toBe((120 + 10) * 2 + 90);
    expect(game.state).toMatchObject({ phase: 'dealEnd', scores: [35, 0], extraDeal: true, winner: null });
    expect(game.claim(0)).toBe(false);
    expect(game.state.history).toHaveLength(1);
    game.nextDeal();
    expect(game.state.phase).toBe('bidding');
    expect(game.deal?.claim).toBeUndefined();
  });

  it.each([true, false])('honours belot choice (%s) when it decides a tied match', (selected) => {
    const game = start(79, 'AT');
    expect(game.declare(2, [], { belots: selected ? ['H'] : [] })).toBe(true);
    playCards(game, 19);
    expect(claimLine(game.state, 2)?.map(cardKey)).toEqual(['JH', 'KH', 'QH', '8H']);
    expect(game.claim(2)).toBe(true);
    const lines = game.deal!.result!.tallies[0].lines.filter(line => line.kind === 'belot' && line.seat === 2);
    expect(lines.map(line => line.points)).toEqual(selected ? [20] : []);
    expect(game.deal?.result?.trickWinners.slice(-4)).toEqual([2, 2, 2, 2]);
    expect(game.state.scores).toEqual(selected ? [30, 0] : [14, 14]);
    game.nextDeal();
    expect(game.state.phase).toBe(selected ? 'gameEnd' : 'bidding');
  });

  it('wins even when other players choose different legal replies to the advertised line', () => {
    for (const kind of ['S', 'AT', 'NT'] as const) {
      let claims = 0;
      for (let seed = 1; seed <= 40; seed++) {
        const game = start(seed, kind);
        const deal = game.deal!;
        while (game.state.phase === 'playing') {
          const seat = deal.turn;
          const line = claimLine(game.state, seat);
          if (!line) {
            playCards(game, 1);
            continue;
          }
          claims++;
          for (const card of line) {
            expect(game.playCard(seat, card)).toBe(true);
            while (game.state.phase === 'playing') {
              const moves = game.legalMoves(deal.turn);
              expect(game.playCard(deal.turn, moves.at(-1)!)).toBe(true);
            }
            expect(deal.current.winner).toBe(seat);
            game.resolveTrick();
          }
          expect(game.state.phase).toBe('dealEnd');
        }
      }
      expect(claims).toBeGreaterThan(0);
    }
  });
});
