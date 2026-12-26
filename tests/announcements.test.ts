import { describe, expect, it } from 'vitest';
import { chooseCombos, resolveDeclarations } from '../src/engine/announcements';
import type { PlayerDeclarations, Seat } from '../src/engine/types';
import { CS } from './helpers';

function decl(seat: Seat, codes: string, revealed = true): PlayerDeclarations {
  const combos = chooseCombos(CS(codes)).map((c) => ({ ...c, seat }));
  return { seat, combos, revealed, belot: 0 };
}

describe('анонси', () => {
  it('намира терца, кварта и квинта', () => {
    const combos = chooseCombos(CS('7C 8C 9C 10C JC 2H'));
    const best = combos.find((c) => c.kind === 'sequence');
    expect(best?.points).toBe(100);
    expect(best?.length).toBe(5);
  });

  it('не отчита поредица под три карти', () => {
    expect(chooseCombos(CS('7C 8C')).filter((c) => c.kind === 'sequence')).toHaveLength(0);
  });

  it('не създава поредици по-дълги от квинта и комбинира квинта с терца', () => {
    const hand = CS('7C 8C 9C 10C JC QC KC AC');
    const combos = chooseCombos(hand);
    expect(combos.filter((c) => c.kind === 'sequence').map((c) => c.length)).toEqual([5, 3]);
    expect(combos.reduce((sum, c) => sum + c.points, 0)).toBe(120);
  });

  it('отчита каре от валета като 200 точки', () => {
    const combos = chooseCombos(CS('JC JD JH JS'));
    const kare = combos.find((c) => c.kind === 'kare');
    expect(kare?.points).toBe(200);
  });

  it('избира каре пред поредица при споделена карта', () => {
    const combos = chooseCombos(CS('9C 9D 9H 9S 10C JC'));
    const total = combos.reduce((sum, c) => sum + c.points, 0);
    // Каре девятки (150) е по-добро от терца 9-10-J (20).
    expect(combos.some((c) => c.kind === 'kare')).toBe(true);
    expect(total).toBeGreaterThanOrEqual(150);
  });

  it('по-дългата поредица бие по-късата', () => {
    const outcome = resolveDeclarations([
      decl(0, '10C JC QC KC'),
      decl(1, '7D 8D 9D'),
    ]);
    expect(outcome.sequencePoints[0]).toBe(50);
    expect(outcome.sequencePoints[1]).toBe(0);
  });

  it('при равни поредици премиите отпадат', () => {
    const outcome = resolveDeclarations([
      decl(0, '7C 8C 9C'),
      decl(1, '7D 8D 9D'),
    ]);
    expect(outcome.cancelledSequences).toBe(true);
    expect(outcome.sequencePoints).toEqual([0, 0]);
  });

  it('по-високата поредица при еднаква дължина печели', () => {
    const outcome = resolveDeclarations([
      decl(0, '7C 8C 9C'),
      decl(1, '9D 10D JD'),
    ]);
    expect(outcome.sequencePoints[1]).toBe(20);
    expect(outcome.sequencePoints[0]).toBe(0);
  });

  it('по-силното каре печели всички премии за карета', () => {
    const outcome = resolveDeclarations([
      decl(0, 'AC AD AH AS 7C 8C 9C'),
      decl(1, 'JC JD JH JS'),
    ]);
    expect(outcome.karePoints[1]).toBe(200);
    expect(outcome.karePoints[0]).toBe(0);
    expect(outcome.cancelledKares[0]).toBe(true);
    // Поредицата на отбор 0 не се анулира от карето на отбор 1.
    expect(outcome.sequencePoints[0]).toBe(20);
  });

  it('при равностойни карета премиите и за двата отбора отпадат', () => {
    const outcome = resolveDeclarations([
      decl(0, 'AC AD AH AS'),
      decl(1, '10C 10D 10H 10S'),
    ]);
    expect(outcome.karePoints).toEqual([0, 0]);
    expect(outcome.kares).toEqual([[], []]);
    expect(outcome.cancelledKares).toEqual([true, true]);
  });

  it('не отчита необявени комбинации', () => {
    const outcome = resolveDeclarations([decl(0, '7C 8C 9C', false)]);
    expect(outcome.sequencePoints[0]).toBe(0);
  });
});
