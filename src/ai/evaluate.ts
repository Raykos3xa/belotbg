import { cardValue, rankAnnounceIndex } from '../engine/cards';
import type { Card, ContractKind, Suit } from '../engine/types';

/**
 * Средна стойност на 5-картова ръка по вид игра (измерена чрез симулация).
 * Използва се, за да се нормализират оценките между различните договори.
 */
const AVERAGE_HAND: Record<ContractKind, number> = {
  C: 24.34,
  D: 24.37,
  H: 24.29,
  S: 24.41,
  NT: 21.89,
  AT: 44.32,
};

/**
 * Оценка на ръка (5 карти по време на наддаването) за даден вид игра.
 * Стойността е в „точки“, които играчът очаква да донесе на отбора си.
 * Средна ръка носи около 24 точки при коз и около 19 при без коз.
 */
export function handValue(hand: Card[], kind: ContractKind): number {
  if (kind === 'NT') {
    let value = 0;
    for (const card of hand) value += cardValue(card, 'NT');
    const aces = hand.filter((c) => c.rank === 'A').length;
    const tens = hand.filter((c) => c.rank === '10').length;
    return value + aces * 3 + tens * 2;
  }

  if (kind === 'AT') {
    let value = 0;
    for (const card of hand) value += cardValue(card, 'AT');
    const jacks = hand.filter((c) => c.rank === 'J').length;
    const nines = hand.filter((c) => c.rank === '9').length;
    return value + jacks * 6 + nines * 3;
  }

  const suit = kind as Suit;
  const trumps = hand.filter((c) => c.suit === suit);
  let value = 0;
  for (const card of trumps) value += cardValue(card, kind);
  value += Math.max(0, trumps.length - 2) * 4;
  if (trumps.some((c) => c.rank === 'J')) value += 6;
  if (trumps.some((c) => c.rank === '9')) value += 3;
  for (const card of hand) {
    if (card.suit === suit) continue;
    value += cardValue(card, kind) * 0.85;
    if (card.rank === 'A') value += 2;
  }
  return value;
}

/**
 * Нормализирана оценка: 1.0 е средна ръка, 1.5 е много силна.
 */
export function evaluateHand(hand: Card[], kind: ContractKind): number {
  return handValue(hand, kind) / AVERAGE_HAND[kind];
}

export interface SuitQuality {
  suit: Suit;
  count: number;
  hasJack: boolean;
  hasNine: boolean;
  value: number;
}

export function suitQualities(hand: Card[]): SuitQuality[] {
  return (['C', 'D', 'H', 'S'] as Suit[]).map((suit) => {
    const trumps = hand.filter((c) => c.suit === suit);
    return {
      suit,
      count: trumps.length,
      hasJack: trumps.some((c) => c.rank === 'J'),
      hasNine: trumps.some((c) => c.rank === '9'),
      value: trumps.reduce((sum, c) => sum + cardValue(c, suit), 0),
    };
  });
}

/** Колко „тежка“ е една карта за анонси – използва се само за подсказки. */
export function announceWeight(card: Card): number {
  return rankAnnounceIndex(card.rank);
}
