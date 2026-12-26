import {
  cardStrength,
  cardValue,
  groupBySuit,
  isTrumpCard,
  partners,
  teamOf,
  trumpSuitOf,
} from '../engine/cards';
import type { BelotGame } from '../engine/game';
import { winnerOf } from '../engine/rules';
import type { Card, ContractKind, DealState, Seat, Suit } from '../engine/types';
import type { Difficulty } from './types';

interface Voids {
  [seat: number]: Set<Suit>;
}

/** Кои бои са „празни“ за всеки играч според изиграните карти. */
function computeVoids(deal: DealState): Voids {
  const voids: Voids = { 0: new Set(), 1: new Set(), 2: new Set(), 3: new Set() };
  const tricks = [...deal.tricks, deal.current];
  for (const trick of tricks) {
    if (trick.cards.length === 0) continue;
    const lead = trick.cards[0].card.suit;
    for (const tc of trick.cards.slice(1)) {
      if (tc.card.suit !== lead) voids[tc.player].add(lead);
    }
  }
  return voids;
}

function trumpSuitOfDeal(kind: ContractKind): Suit | null {
  return trumpSuitOf(kind);
}

function beats(cards: { player: Seat; card: Card }[], card: Card, seat: Seat, kind: ContractKind): boolean {
  const lead = cards[0].card.suit;
  return winnerOf([...cards, { player: seat, card }], kind, lead) === seat;
}

function cheapestWinner(cards: Card[], kind: ContractKind, trump: Suit | null): Card {
  const sorted = [...cards].sort((a, b) => {
    const aTrump = trump !== null ? a.suit === trump : false;
    const bTrump = trump !== null ? b.suit === trump : false;
    if (aTrump !== bTrump) return aTrump ? 1 : -1;
    return cardStrength(a, kind) - cardStrength(b, kind);
  });
  return sorted[0];
}

function discardCost(card: Card, kind: ContractKind, hand: Card[]): number {
  const trump = trumpSuitOfDeal(kind);
  const isTrump = trump !== null && card.suit === trump;
  const suitCount = hand.filter((c) => c.suit === card.suit).length;
  let cost = cardValue(card, kind) * 10;
  if (isTrump) cost += 55;
  if (kind === 'AT') cost = cardValue(card, kind) * 10;
  if (suitCount <= 1) cost -= 6;
  else if (suitCount === 2) cost -= 3;
  return cost;
}

/** Най-добра карта за „хвърляне“ на точки към печелещ партньор. */
function dumpCard(cards: Card[], kind: ContractKind, trump: Suit | null): Card {
  const nonTrump = trump === null ? [] : cards.filter((c) => c.suit !== trump);
  const pool = nonTrump.length > 0 && kind !== 'AT' ? nonTrump : cards;
  const sorted = [...pool].sort((a, b) => cardValue(b, kind) - cardValue(a, kind));
  return sorted[0];
}

export function chooseCard(game: BelotGame, seat: Seat, difficulty: Difficulty = 'normal'): Card {
  const deal = game.state.deal!;
  const kind = deal.contract!;
  const legal = game.legalMoves(seat);
  if (legal.length <= 1) return legal[0];

  if (difficulty === 'easy' && Math.random() < 0.16) {
    return legal[Math.floor(Math.random() * legal.length)];
  }

  const trump = trumpSuitOfDeal(kind);
  const trick = deal.current;
  if (trick.cards.length === 0) {
    return leadCard(legal, deal, seat, kind, trump);
  }

  const lead = trick.cards[0].card.suit;
  const currentWinner = winnerOf(trick.cards, kind, lead)!;
  const partnerWinning = currentWinner === partners(seat);
  const isLast = trick.cards.length === 3;
  const pot = trick.cards.reduce((sum, tc) => sum + cardValue(tc.card, kind), 0);
  const myTeam = teamOf(seat);

  const winningCards = legal.filter((card) => beats(trick.cards, card, seat, kind));

  if (partnerWinning) {
    const partnerCard = trick.cards.find((tc) => tc.player === currentWinner)!.card;
    const secure =
      isLast ||
      cardStrength(partnerCard, kind) >= 6 ||
      (trump !== null && partnerCard.suit === trump && cardStrength(partnerCard, kind) >= 5);
    if (secure) {
      return dumpCard(legal, kind, trump);
    }
    const cheap = [...legal].sort((a, b) => discardCost(a, kind, deal.hands[seat]) - discardCost(b, kind, deal.hands[seat]));
    return cheap[0];
  }

  // Взятката е на противника.
  const noTrumpSpeedBump = kind === 'NT' ? 0 : 0;
  const late = deal.tricks.length >= 5;
  const wantWin =
    winningCards.length > 0 &&
    (pot >= 5 || isLast || late || winningCards.some((c) => discardCost(c, kind, deal.hands[seat]) < 30 + noTrumpSpeedBump));

  if (wantWin) {
    return cheapestWinner(winningCards, kind, trump);
  }

  const sorted = [...legal].sort(
    (a, b) => discardCost(a, kind, deal.hands[seat]) - discardCost(b, kind, deal.hands[seat]),
  );
  void myTeam;
  return sorted[0];
}

function leadCard(
  legal: Card[],
  deal: DealState,
  seat: Seat,
  kind: ContractKind,
  trump: Suit | null,
): Card {
  const voids = computeVoids(deal);
  const hand = deal.hands[seat];
  const bySuit = groupBySuit(hand);
  const myTeam = teamOf(seat);
  const declarer = deal.declarer;
  const weAreDeclarer = declarer !== null && teamOf(declarer) === myTeam;
  const trumpsPlayed = [...deal.tricks, deal.current].reduce(
    (sum, trick) => sum + trick.cards.filter((tc) => trump !== null && tc.card.suit === trump).length,
    0,
  );

  // Изтегляне на козовете, когато сме обявили игра.
  if (trump !== null && weAreDeclarer && deal.tricks.length < 5) {
    const myTrumps = bySuit[trump];
    const unseenTrumps = 8 - trumpsPlayed - myTrumps.length;
    const hasJack = myTrumps.some((c) => c.rank === 'J');
    const hasNine = myTrumps.some((c) => c.rank === '9');
    if (unseenTrumps > 0 && myTrumps.length >= 2 && (hasJack || (hasNine && myTrumps.length >= 3))) {
      const top = [...myTrumps].sort((a, b) => cardStrength(b, kind) - cardStrength(a, kind))[0];
      if (legal.some((c) => c.suit === top.suit && c.rank === top.rank)) return top;
    }
  }

  // Вземане на сигурна взятка с асо в странична боя.
  if (trump !== null) {
    const sideAces = legal.filter((c) => c.rank === 'A' && c.suit !== trump);
    if (sideAces.length > 0) {
      const best = sideAces.sort(
        (a, b) => (bySuit[b.suit].length - bySuit[a.suit].length),
      )[0];
      return best;
    }
  } else {
    const aces = legal.filter((c) => c.rank === 'A');
    if (aces.length > 0) return aces[0];
  }

  // Избор на боя, в която да не „подаваме“ на противника за цакане.
  const opponents = [(seat + 1) % 4, (seat + 3) % 4] as Seat[];
  const scored = legal.map((card) => {
    let score = 0;
    const suitCards = bySuit[card.suit].length;
    score += suitCards * 2;
    score -= cardValue(card, kind) * 0.8;
    if (opponents.some((p) => voids[p].has(card.suit))) score -= 14;
    if (trump !== null && card.suit === trump) score -= 10;
    if (kind === 'NT' && card.rank === 'K') score += 1;
    return { card, score };
  });
  scored.sort((a, b) => b.score - a.score);
  const top = scored[0];
  const near = scored.filter((entry) => entry.score >= top.score - 1.5);
  return near[Math.floor(Math.random() * near.length)].card;
}

/** Дали дадена карта е коз в текущата игра. */
export function isTrump(card: Card, kind: ContractKind): boolean {
  return isTrumpCard(card, kind);
}
