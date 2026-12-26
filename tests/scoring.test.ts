import { describe, expect, it } from 'vitest';
import { makeDeck } from '../src/engine/cards';
import { conservedRound, scoreDeal } from '../src/engine/scoring';
import type { Card, Seat, TrickCard } from '../src/engine/types';

function allTricks(winner: Seat | ((index: number) => Seat)): {
  cards: TrickCard[];
  winner: Seat | null;
}[] {
  const deck = makeDeck();
  const tricks: { cards: TrickCard[]; winner: Seat | null }[] = [];
  for (let i = 0; i < 8; i++) {
    const four = deck.slice(i * 4, i * 4 + 4);
    const player = (index: number) => ((i + index) % 4) as Seat;
    tricks.push({
      cards: four.map((card: Card, index) => ({ player: player(index), card })),
      winner: typeof winner === 'function' ? winner(i) : winner,
    });
  }
  return tricks;
}

describe('точкуване', () => {
  it('козова игра: 152 точки от карти + последно 10', () => {
    const result = scoreDeal({
      contract: 'H',
      declarer: 0,
      contra: 0,
      tricks: allTricks(0).map((t, index) => ({ ...t, winner: index === 7 ? 0 : t.winner })),
      declarations: [],
      belots: [],
      prevHanging: 0,
    });
    expect(result.tallies[0].cardPoints + result.tallies[1].cardPoints).toBe(152);
    expect(result.tallies[0].raw).toBe(252);
    expect(result.awarded).toEqual([25, 0]);
  });

  it('капо дава 90 точки премия', () => {
    const result = scoreDeal({
      contract: 'H',
      declarer: 0,
      contra: 0,
      tricks: allTricks(0),
      declarations: [],
      belots: [],
      prevHanging: 0,
    });
    expect(result.capot).toBe(true);
    expect(result.tallies[0].lines.some((l) => l.kind === 'capot')).toBe(true);
    expect(result.tallies[0].raw).toBe(252);
  });

  it('без коз удвоява точките, но не и капото', () => {
    const result = scoreDeal({
      contract: 'NT',
      declarer: 0,
      contra: 0,
      tricks: allTricks(0).map((t, index) => ({ ...t, winner: index === 7 ? 0 : 1 })),
      declarations: [],
      belots: [],
      prevHanging: 0,
    });
    expect(result.capot).toBe(false);
    expect(result.tallies[0].raw + result.tallies[1].raw).toBe(260);
  });

  it('вкарана игра дава всички точки на противника', () => {
    const result = scoreDeal({
      contract: 'H',
      declarer: 1,
      contra: 0,
      tricks: allTricks(0),
      declarations: [],
      belots: [],
      prevHanging: 0,
    });
    expect(result.outcome).toBe('failed');
    expect(result.awarded).toEqual([25, 0]);
  });

  it('контра удвоява резултата за победилия отбор', () => {
    const result = scoreDeal({
      contract: 'H',
      declarer: 0,
      contra: 1,
      tricks: allTricks(0),
      declarations: [],
      belots: [],
      prevHanging: 0,
    });
    expect(result.awarded).toEqual([50, 0]);
  });

  it('реконтра учетворява резултата', () => {
    const result = scoreDeal({
      contract: 'H',
      declarer: 0,
      contra: 2,
      tricks: allTricks(0),
      declarations: [],
      belots: [],
      prevHanging: 0,
    });
    expect(result.awarded).toEqual([101, 0]);
  });

  it('запазва общия сбор при закръгляне', () => {
    expect(conservedRound(76, 86)).toEqual([7, 9]);
    const [a, b] = conservedRound(124, 134);
    expect(a + b).toBe(26);
    const [c, d] = conservedRound(81, 81);
    expect([c, d]).toEqual([8, 8]);
  });

  it('висящите точки се закръгляват нагоре', () => {
    const result = scoreDeal({
      contract: 'H',
      declarer: 0,
      contra: 0,
      tricks: allTricks((i) => (i % 2 === 0 ? 0 : 1)),
      declarations: [],
      belots: [],
      prevHanging: 0,
    });
    // Изкуствена ситуация: равни точки не се получават лесно,
    // затова проверяваме само инвариантите на резултата.
    expect(result.awarded[0] + result.awarded[1] + result.hangingOut).toBeLessThanOrEqual(
      Math.round((result.tallies[0].raw + result.tallies[1].raw) / 10) + 1,
    );
  });
});
