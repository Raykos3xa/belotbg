import { describe, expect, it } from 'vitest';
import { chooseBid } from '../src/ai/bid';
import { chooseCard } from '../src/ai/play';
import { BelotGame } from '../src/engine/game';
import { teamOf } from '../src/engine/cards';
import type { DealResult } from '../src/engine/types';

function step(game: BelotGame): boolean {
  const state = game.state;
  if (state.phase === 'bidding') {
    const seat = state.deal!.bidTurn;
    game.bid(seat, chooseBid(game, seat, 'normal'));
    return true;
  }
  if (state.phase === 'finalDeal') {
    game.beginPlay();
    return true;
  }
  if (state.phase === 'playing') {
    const seat = state.deal!.turn;
    const card = chooseCard(game, seat, 'normal');
    if (!game.playCard(seat, card)) throw new Error('нелегален ход');
    return true;
  }
  if (state.phase === 'trickEnd') {
    game.resolveTrick();
    return true;
  }
  return false;
}

interface DealStats {
  contract: string;
  outcome: string;
  declarerTeam: number;
  raw: [number, number];
  awarded: [number, number];
  belots: number;
  combos: number;
}

function playGame(seed: number): DealStats[] {
  const game = new BelotGame({ seed });
  game.start();
  const stats: DealStats[] = [];
  let guard = 0;
  while (game.state.phase !== 'gameEnd' && guard++ < 4000) {
    if (game.state.phase === 'dealEnd') {
      const deal = game.state.deal!;
      if (deal.result) {
        const result: DealResult = deal.result;
        stats.push({
          contract: result.contract,
          outcome: result.outcome,
          declarerTeam: result.declarerTeam,
          raw: [result.tallies[0].raw, result.tallies[1].raw],
          awarded: result.awarded,
          belots: deal.belots.length,
          combos: deal.declarations.reduce((sum, d) => sum + d.combos.length, 0),
        });
      }
      game.nextDeal();
      continue;
    }
    step(game);
  }
  if (game.state.phase !== 'gameEnd') throw new Error('играта не приключи');
  return stats;
}

describe('самоигра', () => {
  it('изиграва цели игри без нелегални ходове', () => {
    const all: DealStats[] = [];
    const totals: number[] = [];
    for (let i = 0; i < 24; i++) {
      const deals = playGame(1000 + i * 7);
      all.push(...deals);
      totals.push(deals.length);
    }
    const made = all.filter((d) => d.outcome === 'made').length;
    const failed = all.filter((d) => d.outcome === 'failed').length;
    const hanging = all.filter((d) => d.outcome === 'hanging').length;
    const avg = (values: number[]) => values.reduce((s, v) => s + v, 0) / values.length;

    // eslint-disable-next-line no-console
    console.log(
      JSON.stringify(
        {
          games: 24,
          deals: all.length,
          dealsPerGame: avg(totals),
          made,
          failed,
          hanging,
          makeRate: made / Math.max(1, made + failed),
          avgAwardedA: avg(all.map((d) => d.awarded[0])),
          avgAwardedB: avg(all.map((d) => d.awarded[1])),
          belots: all.reduce((s, d) => s + d.belots, 0),
          combos: all.reduce((s, d) => s + d.combos, 0),
          byContract: Object.fromEntries(
            ['C', 'D', 'H', 'S', 'NT', 'AT'].map((c) => {
              const deals = all.filter((d) => d.contract === c);
              return [
                c,
                {
                  n: deals.length,
                  made: deals.filter((d) => d.outcome === 'made').length,
                  failed: deals.filter((d) => d.outcome === 'failed').length,
                },
              ];
            }),
          ),
        },
        null,
        2,
      ),
    );

    expect(all.length).toBeGreaterThan(20);
    expect(made + failed).toBeGreaterThan(0);
    expect(all.every((d) => d.raw[0] + d.raw[1] > 150)).toBe(true);
    expect(all.every((d) => d.awarded[0] >= 0 && d.awarded[1] >= 0)).toBe(true);
    expect(all.every((d) => teamOf(d.declarerTeam === 0 ? 0 : 1) === d.declarerTeam)).toBe(true);
  });
});
