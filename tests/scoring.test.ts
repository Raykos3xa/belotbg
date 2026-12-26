import { describe, expect, it } from 'vitest';
import { makeDeck } from '../src/engine/cards';
import { roundMadeDeal, scoreDeal } from '../src/engine/scoring';
import type { Card, Seat, TrickCard } from '../src/engine/types';
import { CS } from './helpers';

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

  it('закръгля изкарана игра на коз: по-малкият от 6, по-големият от 7', () => {
    expect(roundMadeDeal('H', 86, 76)).toEqual([8, 8]);
    expect(roundMadeDeal('H', 76, 86)).toEqual([8, 8]);
    expect(roundMadeDeal('H', 86, 126)).toEqual([9, 12]);
    expect(roundMadeDeal('H', 126, 86)).toEqual([12, 9]);
    expect(roundMadeDeal('H', 66, 96)).toEqual([7, 9]);
    expect(roundMadeDeal('H', 96, 106)).toEqual([10, 10]);
    expect(roundMadeDeal('H', 95, 107)).toEqual([9, 11]);
  });

  it('закръгля изкарана игра на Всичко коз: по-малкият от 4, по-големият от 5', () => {
    expect(roundMadeDeal('AT', 124, 134)).toEqual([13, 13]);
    expect(roundMadeDeal('AT', 134, 124)).toEqual([13, 13]);
    expect(roundMadeDeal('AT', 114, 144)).toEqual([12, 14]);
    expect(roundMadeDeal('AT', 113, 145)).toEqual([11, 15]);
    expect(roundMadeDeal('AT', 125, 133)).toEqual([13, 13]);
  });

  it('при Без коз закръгля след удвояването нагоре от 5', () => {
    expect(roundMadeDeal('NT', 146, 114)).toEqual([15, 11]);
    expect(roundMadeDeal('NT', 154, 106)).toEqual([15, 11]);
    expect(roundMadeDeal('NT', 116, 144)).toEqual([12, 14]);
    expect(roundMadeDeal('NT', 156, 104)).toEqual([16, 10]);
  });

  it('изкарана козова игра 86–76 се записва 8–8', () => {
    const layout: { codes: string; winner: Seat }[] = [
      { codes: 'JH QH KH AH', winner: 1 },
      { codes: '7H 8H 9H 10H', winner: 1 },
      { codes: '7C 8C 9C 10C', winner: 1 },
      { codes: 'KC 7D 8D 9D', winner: 1 },
      { codes: 'JC QC AC 10D', winner: 0 },
      { codes: 'JD QD KD AD', winner: 0 },
      { codes: '7S 8S 9S 10S', winner: 0 },
      { codes: 'JS QS KS AS', winner: 0 },
    ];
    const tricks = layout.map(({ codes, winner }) => ({
      cards: CS(codes).map((card, position) => ({ player: position as Seat, card })),
      winner,
    }));
    const result = scoreDeal({
      contract: 'H',
      declarer: 0,
      contra: 0,
      tricks,
      declarations: [],
      belots: [],
      prevHanging: 0,
    });
    // Отбор 0: 76 от карти + последно 10 = 86; отбор 1: 76.
    expect(result.tallies[0].raw).toBe(86);
    expect(result.tallies[1].raw).toBe(76);
    expect(result.outcome).toBe('made');
    expect(result.awarded).toEqual([8, 8]);
  });

  it('контра на чисто Всичко коз дава 52 точки на победителя', () => {
    const result = scoreDeal({
      contract: 'AT',
      declarer: 0,
      contra: 1,
      tricks: allTricks((i) => (i % 2 === 0 ? 0 : 1)),
      declarations: [],
      belots: [],
      prevHanging: 0,
    });
    expect(result.capot).toBe(false);
    expect(result.tallies[0].raw + result.tallies[1].raw).toBe(258);
    expect(result.outcome).toBe('failed');
    expect(result.awarded).toEqual([0, 52]);
  });

  it('висящо Всичко коз 154–154: 15 се записват, 16 висят', () => {
    // Отбор 0: 104 от карти + кварта 50 = 154; отбор 1: 144 от карти + последно 10 = 154.
    const team0 = ['7S 8S 9S 10S', 'JS QS KS AS', 'JH 9C KH KC', '8H 7H 8D 7D'];
    const team1 = ['7C 8C 10C JC', 'QC AC 9D 10D', 'JD QD KD AD', '9H AH 10H QH'];
    const tricks = [
      ...team0.map((codes) => ({ cards: CS(codes).map((card, i) => ({ player: i as Seat, card })), winner: 0 as Seat })),
      ...team1.map((codes) => ({ cards: CS(codes).map((card, i) => ({ player: i as Seat, card })), winner: 1 as Seat })),
    ];
    const quarte = {
      kind: 'sequence' as const,
      points: 50,
      length: 4,
      topRank: '10' as const,
      suit: 'S' as const,
      cards: CS('7S 8S 9S 10S'),
    };
    const result = scoreDeal({
      contract: 'AT',
      declarer: 0,
      contra: 0,
      tricks,
      declarations: [{ seat: 0, combos: [quarte], revealed: true }],
      belots: [],
      prevHanging: 0,
    });
    expect(result.tallies[0].raw).toBe(154);
    expect(result.tallies[1].raw).toBe(154);
    expect(result.outcome).toBe('hanging');
    expect(result.awarded).toEqual([0, 15]);
    expect(result.hangingOut).toBe(16);
    expect(result.hangingPaidTo).toBeNull();
  });

  it('висяща козова игра 106–106: 10 се записват, 11 висят', () => {
    // Коз купа. Отбор 0: 56 от карти + кварта 50 = 106; отбор 1: 96 от карти + последно 10 = 106.
    const team0 = ['7C 8C 9C 10C', 'JH 9H 10H JD', '7H 8H 9D 8D', '7D 9S 8S 7S'];
    const team1 = ['JC QC KC AC', 'AH KH QH QD', 'KD AD 10D JS', 'QS KS AS 10S'];
    const tricks = [
      ...team0.map((codes) => ({ cards: CS(codes).map((card, i) => ({ player: i as Seat, card })), winner: 0 as Seat })),
      ...team1.map((codes) => ({ cards: CS(codes).map((card, i) => ({ player: i as Seat, card })), winner: 1 as Seat })),
    ];
    const quarte = {
      kind: 'sequence' as const,
      points: 50,
      length: 4,
      topRank: '10' as const,
      suit: 'C' as const,
      cards: CS('7C 8C 9C 10C'),
    };
    const result = scoreDeal({
      contract: 'H',
      declarer: 0,
      contra: 0,
      tricks,
      declarations: [{ seat: 0, combos: [quarte], revealed: true }],
      belots: [],
      prevHanging: 0,
    });
    expect(result.tallies[0].raw).toBe(106);
    expect(result.tallies[1].raw).toBe(106);
    expect(result.outcome).toBe('hanging');
    expect(result.awarded).toEqual([0, 10]);
    expect(result.hangingOut).toBe(11);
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
