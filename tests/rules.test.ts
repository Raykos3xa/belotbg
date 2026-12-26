import { describe, expect, it } from 'vitest';
import { cardValue, cardStrength, makeDeck } from '../src/engine/cards';
import { legalCards, winnerOf } from '../src/engine/rules';
import type { Card, Seat, Trick } from '../src/engine/types';
import { CS } from './helpers';

function trick(leader: Seat, codes: string[]): Trick {
  const cards = CS(codes.join(' ')).map((card, index) => ({
    player: ((leader + index) % 4) as Seat,
    card,
  }));
  return { leader, cards, winner: null };
}

describe('стойности на картите', () => {
  it('изчислява козови и странични стойности', () => {
    expect(cardValue(CS('JH')[0], 'H')).toBe(20);
    expect(cardValue(CS('9H')[0], 'H')).toBe(14);
    expect(cardValue(CS('AH')[0], 'H')).toBe(11);
    expect(cardValue(CS('7H')[0], 'H')).toBe(0);
    expect(cardValue(CS('JC')[0], 'H')).toBe(2);
    expect(cardValue(CS('9C')[0], 'H')).toBe(0);
    expect(cardValue(CS('10C')[0], 'H')).toBe(10);
  });

  it('общият брой точки е 162 при коз и 258 при всичко коз', () => {
    const deck = makeDeck();
    const suitTotal = deck.reduce((sum, c) => sum + cardValue(c, 'H'), 0) + 10;
    expect(suitTotal).toBe(162);
    const allTrumpTotal = deck.reduce((sum, c) => sum + cardValue(c, 'AT'), 0) + 10;
    expect(allTrumpTotal).toBe(258);
    const noTrumpTotal =
      deck.reduce((sum, c) => sum + cardValue(c, 'NT'), 0) * 2 + 20;
    expect(noTrumpTotal).toBe(260);
  });

  it('подрежда картите по сила според вида игра', () => {
    expect(cardStrength(CS('JH')[0], 'H')).toBeGreaterThan(cardStrength(CS('9H')[0], 'H'));
    expect(cardStrength(CS('9H')[0], 'H')).toBeGreaterThan(cardStrength(CS('AH')[0], 'H'));
    expect(cardStrength(CS('7H')[0], 'H')).toBeLessThan(cardStrength(CS('QH')[0], 'H'));
    expect(cardStrength(CS('AC')[0], 'NT')).toBeGreaterThan(cardStrength(CS('10C')[0], 'NT'));
    expect(cardStrength(CS('JC')[0], 'NT')).toBeLessThan(cardStrength(CS('10C')[0], 'NT'));
  });
});

describe('взятка', () => {
  it('козът бие всички странични карти', () => {
    const t = trick(0, ['AS', '7H', 'KS']);
    expect(winnerOf(t.cards, 'H', 'S')).toBe(1);
  });

  it('по-високият коз печели', () => {
    const t = trick(0, ['AS', '7H', '9H']);
    expect(winnerOf(t.cards, 'H', 'S')).toBe(2);
  });

  it('при всичко коз печели най-високата карта от искания цвят', () => {
    const t = trick(0, ['10C', 'JC', 'JH']);
    expect(winnerOf(t.cards, 'AT', 'C')).toBe(1);
    const t2 = trick(0, ['10C', '9C', 'JH', 'KC']);
    expect(winnerOf(t2.cards, 'AT', 'C')).toBe(1);
  });

  it('при без коз печели най-силната карта от искания цвят', () => {
    const t = trick(0, ['10C', 'JC', 'AH']);
    expect(winnerOf(t.cards, 'NT', 'C')).toBe(0);
    const t2 = trick(0, ['JC', '10C', 'AH']);
    expect(winnerOf(t2.cards, 'NT', 'C')).toBe(1);
  });
});

describe('задължения при игра', () => {
  it('изисква отговор в искания цвят', () => {
    const hand = CS('7S 9H 10C');
    const t = trick(0, ['AS', '10S']);
    expect(legalCards(hand, t, 'H', 2)).toEqual(CS('7S'));
  });

  it('при липса на цвят и взятка на противника задължава цакане', () => {
    const hand = CS('9H 7C');
    const t = trick(0, ['AS', '7S', '10S']);
    expect(legalCards(hand, t, 'H', 3)).toEqual(CS('9H'));
  });

  it('не задължава цакане, когато партньорът печели взятката', () => {
    const hand = CS('9H 7C');
    const t = trick(0, ['AS', '7S']);
    const legal = legalCards(hand, t, 'H', 2);
    expect(legal).toHaveLength(2);
  });

  it('задължава надцакане, когато противник е цакал', () => {
    const hand = CS('9H 8H QH');
    const t = trick(0, ['AS', 'QH']);
    const legal = legalCards(hand, t, 'H', 2);
    expect(legal).toEqual(CS('9H'));
  });

  it('позволява произволна карта, ако не може да надцака', () => {
    const hand = CS('8H 7C');
    const t = trick(0, ['AS', '9H']);
    expect(legalCards(hand, t, 'H', 2)).toHaveLength(2);
  });

  it('при всичко коз задължава качване в искания цвят', () => {
    const hand = CS('7S JS 9H');
    const t = trick(0, ['10S', '8S']);
    expect(legalCards(hand, t, 'AT', 2)).toEqual(CS('JS'));
  });

  it('при всичко коз без искания цвят може всяка карта', () => {
    const hand = CS('9H 7C');
    const t = trick(0, ['10S', '8S']);
    expect(legalCards(hand, t, 'AT', 2)).toHaveLength(2);
  });

  it('при без коз не задължава цакане', () => {
    const hand = CS('9H 7C');
    const t = trick(0, ['AS', '10S']);
    expect(legalCards(hand, t, 'NT', 2)).toHaveLength(2);
  });
});

describe('карти', () => {
  it('пакетът съдържа 32 уникални карти', () => {
    const deck = makeDeck();
    expect(deck).toHaveLength(32);
    expect(new Set(deck.map((c: Card) => `${c.rank}${c.suit}`)).size).toBe(32);
  });
});
