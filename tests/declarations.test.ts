import { describe, expect, it } from 'vitest';
import { availableCombos, comboKey } from '../src/engine/announcements';
import { BelotGame } from '../src/engine/game';
import type { Seat } from '../src/engine/types';
import { CS } from './helpers';

function playingGame(kind: 'H' | 'NT' | 'AT' = 'H'): BelotGame {
  const game = new BelotGame({ seed: 42 });
  game.start();
  game.bid(1, { type: 'contract', kind });
  game.bid(2, { type: 'pass' });
  game.bid(3, { type: 'pass' });
  game.bid(0, { type: 'pass' });
  game.beginPlay();
  return game;
}

function setHand(game: BelotGame, seat: Seat, codes: string): void {
  game.state.deal!.hands[seat] = CS(codes);
}

function find(game: BelotGame, seat: Seat, kind: 'kare' | 'sequence') {
  const options = game.announcementOptions(seat);
  return options.combos.find((combo) => combo.kind === kind);
}

describe('ръчни анонси', () => {
  it('показва всички възможни комбинации и белоти преди първата карта', () => {
    const game = playingGame('H');
    setHand(game, 0, 'KH QH KC QC 7D 8D 9D 10D');
    const options = game.announcementOptions(0);
    expect(options.belots).toEqual(['H']);
    expect(options.combos.some((c) => c.kind === 'sequence' && c.length === 4)).toBe(true);
    expect(game.needsAnnouncement(0)).toBe(true);
  });

  it('при „Всичко коз“ разрешава белот във всеки цвят, а при „Без коз“ няма анонси', () => {
    const at = playingGame('AT');
    setHand(at, 0, 'KH QH KC QC 7D 8D 9D 10D');
    expect(at.announcementOptions(0).belots).toEqual(['C', 'H']);

    const nt = playingGame('NT');
    setHand(nt, 0, 'KH QH KC QC 7D 8D 9D 10D');
    expect(nt.announcementOptions(0)).toEqual({ combos: [], belots: [] });
    expect(nt.needsAnnouncement(0)).toBe(false);
    expect(nt.declare(0, [], { belots: [] })).toBe(false);
  });

  it('записва избраните комбинации и отбелязва решението', () => {
    const game = playingGame('H');
    setHand(game, 0, '9C 9D 9H 9S 10C JC 7D 8D');
    const kare = find(game, 0, 'kare')!;
    expect(kare.rank).toBe('9');
    expect(game.declare(0, [kare])).toBe(true);
    const declaration = game.state.deal!.declarations[0];
    expect(declaration.decided).toBe(true);
    expect(declaration.revealed).toBe(false);
    expect(declaration.combos).toHaveLength(1);
    expect(declaration.combos[0].kind).toBe('kare');
    expect(declaration.combos[0].points).toBe(150);
    expect(game.needsAnnouncement(0)).toBe(false);
  });

  it('позволява ръчно да избере терца вместо по-силното каре', () => {
    // По подразбиране chooseCombos би избрало каре 9 (150) пред терца 9-10-J (20).
    const game = playingGame('H');
    setHand(game, 0, '9C 9D 9H 9S 10C JC 7D 8D');
    const tierce = availableCombos(game.state.deal!.hands[0], 'H').find(
      (combo) =>
        combo.kind === 'sequence' &&
        combo.length === 3 &&
        combo.cards.some((c) => c.rank === '9' && c.suit === 'C'),
    )!;
    expect(tierce).toBeDefined();
    expect(game.declare(0, [tierce])).toBe(true);
    const declaration = game.state.deal!.declarations[0];
    expect(declaration.combos).toHaveLength(1);
    expect(declaration.combos[0].kind).toBe('sequence');
    expect(declaration.combos[0].points).toBe(20);
  });

  it('не позволява шест или седем поредни карти да се разделят на по-малки поредици', () => {
    const game = playingGame('H');
    setHand(game, 0, '7C 8C 9C 10C JC QC 7D 8D');
    const options = game.announcementOptions(0);
    expect(options.combos.map((combo) => [combo.kind, combo.length, combo.points])).toEqual([
      ['sequence', 5, 100],
    ]);
    // Терца 7-8-9 не е част от каноничния избор при шест поредни карти.
    const tierce = {
      kind: 'sequence' as const,
      points: 20,
      length: 3,
      topRank: '9' as const,
      suit: 'C' as const,
      cards: CS('7C 8C 9C'),
    };
    expect(game.declare(0, [tierce])).toBe(false);
    expect(game.state.deal!.declarations[0].decided).toBe(false);
    expect(game.declare(0, [options.combos[0]])).toBe(true);
    expect(game.state.deal!.declarations[0].combos).toHaveLength(1);
    expect(game.state.deal!.declarations[0].combos[0].points).toBe(100);
    expect(game.state.deal!.declarations[0].combos[0].cards.map((c) => c.rank)).toEqual([
      '8',
      '9',
      '10',
      'J',
      'Q',
    ]);
  });

  it('позволява квинта и терца заедно при осем поредни карти', () => {
    const game = playingGame('H');
    setHand(game, 0, '7C 8C 9C 10C JC QC KC AC');
    const options = game.announcementOptions(0);
    expect(options.belots).toEqual([]);
    expect(options.combos.map((combo) => [combo.length, combo.points])).toEqual([
      [5, 100],
      [3, 20],
    ]);
    const fakeQuinte = {
      kind: 'sequence' as const,
      points: 100,
      length: 5,
      topRank: 'Q' as const,
      suit: 'C' as const,
      cards: CS('8C 9C 10C JC QC'),
    };
    expect(game.declare(0, [fakeQuinte])).toBe(false);
    expect(game.declare(0, options.combos)).toBe(true);
    const declaration = game.state.deal!.declarations[0];
    expect(declaration.combos).toHaveLength(2);
    expect(declaration.combos.map((combo) => combo.cards.map((c) => c.rank).join(','))).toEqual([
      '10,J,Q,K,A',
      '7,8,9',
    ]);
  });

  it('не разрешава една карта да е едновременно в каре и поредица', () => {
    const game = playingGame('H');
    setHand(game, 0, '9C 9D 9H 9S 10C JC 7D 8D');
    const kare = find(game, 0, 'sequence')!;
    const sequence = availableCombos(game.state.deal!.hands[0], 'H').find(
      (combo) =>
        combo.kind === 'sequence' &&
        combo.length === 3 &&
        combo.cards.some((c) => c.rank === '9' && c.suit === 'C'),
    )!;
    const kareNine = availableCombos(game.state.deal!.hands[0], 'H').find(
      (combo) => combo.kind === 'kare',
    )!;
    expect(kare).toBeDefined();
    expect(game.declare(0, [kareNine, sequence])).toBe(false);
    expect(game.state.deal!.declarations[0].combos.every((c) => c.kind === 'kare')).toBe(true);
    // След неуспешен опит решението още не е взето.
    expect(game.state.deal!.declarations[0].decided).toBe(false);
  });

  it('отхвърля комбинации, които не са в ръката', () => {
    const game = playingGame('H');
    setHand(game, 0, '9C 9D 9H 9S 10C JC 7D 8D');
    const fakeKare = {
      kind: 'kare' as const,
      points: 200,
      rank: 'J' as const,
      cards: CS('JC JD JH JS'),
    };
    expect(game.declare(0, [fakeKare])).toBe(false);
  });

  it('не зачита белот, ако играчът го пропусне в избора си', () => {
    const game = playingGame('H');
    setHand(game, 0, 'KH QH 7C 8C 9C 10C JC QC');
    setHand(game, 1, '7H 8H 7D 8D 9D 10D JD QD');
    setHand(game, 2, '9H 10H 7S 8S 9S 10S JS QS');
    setHand(game, 3, 'JH AH KC AC KD AD KS AS');

    expect(game.declare(0, [], { belots: [] })).toBe(true);
    expect(game.state.deal!.lostBelots).toContain('0:H');

    // Водач е място 1: 7♥, после 9♥, J♥ и играчът отговаря с K♥.
    expect(game.playCard(1, CS('7H')[0])).toBe(true);
    expect(game.playCard(2, CS('9H')[0])).toBe(true);
    expect(game.playCard(3, CS('JH')[0])).toBe(true);
    expect(game.playCard(0, CS('KH')[0])).toBe(true);
    expect(game.state.deal!.belots).toHaveLength(0);
    expect(game.state.deal!.declarations[0].revealed).toBe(true);
    expect(game.announcementOptions(0).combos).toEqual([]);
  });

  it('зачита белот, когато играчът го е избрал', () => {
    const game = playingGame('H');
    setHand(game, 0, 'KH QH 7C 8C 9C 10C JC QC');
    setHand(game, 1, '7H 8H 7D 8D 9D 10D JD QD');
    setHand(game, 2, '9H 10H 7S 8S 9S 10S JS QS');
    setHand(game, 3, 'JH AH KC AC KD AD KS AS');
    // Всички налични комбинации + белот.
    const options = game.announcementOptions(0);
    expect(options.belots).toEqual(['H']);
    expect(options.combos.length).toBeGreaterThan(0);
    expect(game.declare(0, [options.combos[0]], { belots: options.belots })).toBe(true);
    expect(game.playCard(1, CS('7H')[0])).toBe(true);
    expect(game.playCard(2, CS('9H')[0])).toBe(true);
    expect(game.playCard(3, CS('JH')[0])).toBe(true);
    expect(game.playCard(0, CS('KH')[0])).toBe(true);
    expect(game.state.deal!.belots).toHaveLength(1);
    expect(game.state.deal!.belots[0]).toMatchObject({ seat: 0, suit: 'H', points: 20 });
  });

  it('може да се промени изборът до първата изиграна карта', () => {
    const game = playingGame('H');
    setHand(game, 0, 'KH QH 7C 8C 9C 10C JD QD');
    const options = game.announcementOptions(0);
    const tierce = options.combos.find((combo) => combo.kind === 'sequence')!;
    expect(game.declare(0, [tierce])).toBe(true);
    expect(game.declare(0, [], { belots: ['H'] })).toBe(true);
    const declaration = game.state.deal!.declarations[0];
    expect(declaration.combos).toHaveLength(0);
    expect(game.state.deal!.lostBelots).not.toContain('0:H');
    // Всички ключове на наличните комбинации са стабилни.
    expect(new Set(options.combos.map(comboKey)).size).toBe(options.combos.length);
  });

  it('предлага белот преди изиграване на K/Q и позволява съзнателно да се пропусне', () => {
    const game = playingGame('H');
    setHand(game, 0, 'KH QH 7C 8C 9C 10C JC QC');
    setHand(game, 1, '7H 8H 7D 8D 9D 10D JD QD');
    setHand(game, 2, '9H 10H 7S 8S 9S 10S JS QS');
    setHand(game, 3, 'JH AH KC AC KD AD KS AS');

    // Не е ред на място 0 – няма предложение и не може да се откаже.
    expect(game.belotForPlay(0, CS('KH')[0])).toBeNull();
    expect(game.declineBelot(0, 'H')).toBe(false);
    expect(game.declare(0, [], { belots: ['H'] })).toBe(true);
    expect(game.playCard(1, CS('7H')[0])).toBe(true);
    expect(game.playCard(2, CS('9H')[0])).toBe(true);
    expect(game.playCard(3, CS('JH')[0])).toBe(true);

    expect(game.belotForPlay(0, CS('QH')[0])).toBe('H');
    // Карта, която не е белот, не се предлага.
    expect(game.belotForPlay(0, CS('7C')[0])).toBeNull();
    // Отказът важи само за цвета на белота.
    expect(game.declineBelot(0, 'C')).toBe(false);
    expect(game.declineBelot(0, 'H')).toBe(true);
    expect(game.belotForPlay(0, CS('QH')[0])).toBeNull();
    expect(game.playCard(0, CS('QH')[0])).toBe(true);
    expect(game.state.deal!.belots).toHaveLength(0);
    expect(game.state.deal!.lostBelots).toContain('0:H');
  });

  it('след първата карта анонсите са разкрити и не могат да се променят', () => {
    const game = playingGame('H');
    setHand(game, 0, 'KH QH 7C 8C 9C 10C JC QC');
    setHand(game, 1, '7H 8H 7D 8D 9D 10D JD QD');
    setHand(game, 2, '9H 10H 7S 8S 9S 10S JS QS');
    setHand(game, 3, 'JH AH KC AC KD AD KS AS');
    expect(game.needsAnnouncement(0)).toBe(true);
    expect(game.playCard(1, CS('7H')[0])).toBe(true);
    expect(game.playCard(2, CS('9H')[0])).toBe(true);
    expect(game.playCard(3, CS('JH')[0])).toBe(true);
    expect(game.playCard(0, CS('KH')[0])).toBe(true);
    expect(game.state.deal!.declarations[0].revealed).toBe(true);
    expect(game.declare(0, [], { belots: [] })).toBe(false);
    expect(game.needsAnnouncement(0)).toBe(false);
  });
});
