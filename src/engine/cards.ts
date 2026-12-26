import type { Card, ContractKind, Rank, Seat, Suit, Team } from './types';

export const SUITS: Suit[] = ['C', 'D', 'H', 'S'];
export const RANKS: Rank[] = ['7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

export const SUIT_ORDER_INDEX: Record<Suit, number> = { C: 1, D: 2, H: 3, S: 4 };
export const CONTRACT_STRENGTH: Record<ContractKind, number> = { C: 1, D: 2, H: 3, S: 4, NT: 5, AT: 6 };

export const TRUMP_ORDER: Rank[] = ['7', '8', 'Q', 'K', '10', 'A', '9', 'J'];
export const PLAIN_ORDER: Rank[] = ['7', '8', '9', 'J', 'Q', 'K', '10', 'A'];
export const ANNOUNCE_ORDER: Rank[] = ['7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

const TRUMP_VALUE: Record<Rank, number> = { '7': 0, '8': 0, '9': 14, '10': 10, J: 20, Q: 3, K: 4, A: 11 };
const PLAIN_VALUE: Record<Rank, number> = { '7': 0, '8': 0, '9': 0, '10': 10, J: 2, Q: 3, K: 4, A: 11 };

export function cardKey(card: Card): string {
  return `${card.rank}${card.suit}`;
}

export function makeDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) for (const rank of RANKS) deck.push({ suit, rank });
  return deck;
}

export function trumpSuitOf(kind: ContractKind): Suit | null {
  return kind === 'C' || kind === 'D' || kind === 'H' || kind === 'S' ? kind : null;
}

export function isTrumpCard(card: Card, kind: ContractKind): boolean {
  if (kind === 'AT') return true;
  if (kind === 'NT') return false;
  return card.suit === kind;
}

export function cardValue(card: Card, kind: ContractKind): number {
  return isTrumpCard(card, kind) ? TRUMP_VALUE[card.rank] : PLAIN_VALUE[card.rank];
}

/** Числова сила на картата в рамките на даден вид игра. */
export function cardStrength(card: Card, kind: ContractKind): number {
  const order = isTrumpCard(card, kind) ? TRUMP_ORDER : PLAIN_ORDER;
  return order.indexOf(card.rank);
}

export function rankAnnounceIndex(rank: Rank): number {
  return ANNOUNCE_ORDER.indexOf(rank);
}

export function teamOf(seat: Seat): Team {
  return (seat % 2) as Team;
}

export function nextSeat(seat: Seat): Seat {
  return ((seat + 1) % 4) as Seat;
}

export function prevSeat(seat: Seat): Seat {
  return ((seat + 3) % 4) as Seat;
}

export function partners(seat: Seat): Seat {
  return ((seat + 2) % 4) as Seat;
}

export function sortHand(cards: Card[]): Card[] {
  return [...cards].sort((a, b) => {
    if (a.suit !== b.suit) return SUIT_ORDER_INDEX[a.suit] - SUIT_ORDER_INDEX[b.suit];
    return TRUMP_ORDER.indexOf(b.rank) - TRUMP_ORDER.indexOf(a.rank);
  });
}

/** Подредба по сила с коз (силните козове първи), използва се при показване. */
export function sortHandForContract(cards: Card[], kind: ContractKind): Card[] {
  return [...cards].sort((a, b) => {
    const at = isTrumpCard(a, kind);
    const bt = isTrumpCard(b, kind);
    if (at !== bt) {
      if (kind === 'AT') return SUIT_ORDER_INDEX[a.suit] - SUIT_ORDER_INDEX[b.suit];
      return at ? -1 : 1;
    }
    if (a.suit !== b.suit) return SUIT_ORDER_INDEX[a.suit] - SUIT_ORDER_INDEX[b.suit];
    return cardStrength(b, kind) - cardStrength(a, kind);
  });
}

export function groupBySuit(cards: Card[]): Record<Suit, Card[]> {
  const out: Record<Suit, Card[]> = { C: [], D: [], H: [], S: [] };
  for (const c of cards) out[c.suit].push(c);
  return out;
}
