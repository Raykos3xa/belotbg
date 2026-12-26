import { cardStrength, cardValue, isTrumpCard, teamOf, trumpSuitOf } from './cards';
import type { Card, ContractKind, Seat, Trick, TrickCard } from './types';

export interface TrickView {
  leadSuit: Card['suit'] | null;
  cards: TrickCard[];
  /** Кой печели взятката в момента (null при празна взятка). */
  winningSeat: Seat | null;
  winningCard: Card | null;
  points: number;
}

/**
 * Взятката се печели от най-силния коз, а ако няма коз – от най-силната карта
 * в искания цвят. При „Всичко коз“ важи само исканият цвят (всяка боя е коз,
 * но карта от друга боя не може да вземе взятката).
 */
export function winnerOf(cards: TrickCard[], kind: ContractKind, leadSuit: Card['suit']): Seat | null {
  if (cards.length === 0) return null;
  const trumpSuit = trumpSuitOf(kind);
  const trumps = trumpSuit ? cards.filter((tc) => tc.card.suit === trumpSuit) : [];
  const pool = trumps.length > 0 ? trumps : cards.filter((tc) => tc.card.suit === leadSuit);
  let best = pool[0];
  for (const tc of pool) {
    if (cardStrength(tc.card, kind) > cardStrength(best.card, kind)) best = tc;
  }
  return best.player;
}

export function viewTrick(trick: Trick, kind: ContractKind): TrickView {
  const leadSuit = trick.cards.length > 0 ? trick.cards[0].card.suit : null;
  const winningSeat = leadSuit ? winnerOf(trick.cards, kind, leadSuit) : null;
  const winningCard = winningSeat === null ? null : trick.cards.find((tc) => tc.player === winningSeat)!.card;
  const points = trick.cards.reduce((sum, tc) => sum + cardValue(tc.card, kind), 0);
  return { leadSuit, cards: trick.cards, winningSeat, winningCard, points };
}

/**
 * Кои карти може да изиграе даден играч.
 *
 * - Задължително е отговарянето в искания цвят.
 * - При козова игра, ако играчът няма от искания цвят и взятката е на противника,
 *   е длъжен да цака; ако противникът вече е цакал – да надцака (ако може).
 * - При „Всичко коз“ трябва да се качи над най-високата карта от искания цвят.
 * - При „Без коз“ единственото задължение е отговарянето в цвета.
 */
export function legalCards(hand: Card[], trick: Trick, kind: ContractKind, seat: Seat): Card[] {
  if (hand.length === 0) return [];
  if (trick.cards.length === 0) return hand;
  const leadSuit = trick.cards[0].card.suit;
  const inSuit = hand.filter((c) => c.suit === leadSuit);

  if (kind === 'AT') {
    if (inSuit.length === 0) return hand;
    const bestInSuit = trick.cards
      .filter((tc) => tc.card.suit === leadSuit)
      .reduce((a, b) => (cardStrength(b.card, kind) > cardStrength(a.card, kind) ? b : a));
    const higher = inSuit.filter((c) => cardStrength(c, kind) > cardStrength(bestInSuit.card, kind));
    return higher.length > 0 ? higher : inSuit;
  }

  if (kind === 'NT') {
    return inSuit.length > 0 ? inSuit : hand;
  }

  if (inSuit.length > 0) return inSuit;

  const trumps = hand.filter((c) => c.suit === kind);
  const winner = winnerOf(trick.cards, kind, leadSuit);
  const opponentWinning = winner !== null && teamOf(winner) !== teamOf(seat);
  if (trumps.length === 0) return hand;
  if (!opponentWinning) return hand;

  const trumpsInTrick = trick.cards.filter((tc) => tc.card.suit === kind);
  if (trumpsInTrick.length === 0) return trumps;

  const highestTrump = trumpsInTrick.reduce((a, b) =>
    cardStrength(b.card, kind) > cardStrength(a.card, kind) ? b : a,
  );
  const higher = trumps.filter((c) => cardStrength(c, kind) > cardStrength(highestTrump.card, kind));
  return higher.length > 0 ? higher : hand;
}

/**
 * Условия, при които обявен „белот“ (K+Q от коз) важи: картата се играе
 * като първа на взятката, при отговор в цвета или при цакане.
 */
export function belotPlayIsValid(card: Card, trick: Trick, kind: ContractKind): boolean {
  if (kind === 'NT') return false;
  if (trick.cards.length === 0) return true;
  const leadSuit = trick.cards[0].card.suit;
  if (card.suit === leadSuit) return true;
  if (kind === 'AT') return false;
  return card.suit === kind;
}

export function canAnnounce(kind: ContractKind | null): boolean {
  return kind === 'AT' || (kind !== null && kind !== 'NT');
}

export function isTrumpKind(kind: ContractKind): boolean {
  return kind !== 'NT';
}

export function trumpCard(card: Card, kind: ContractKind): boolean {
  return isTrumpCard(card, kind);
}
