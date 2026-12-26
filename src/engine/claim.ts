import { cardKey, cardStrength, groupBySuit, makeDeck, nextSeat, sortHandForContract, trumpSuitOf } from './cards';
import { legalCards, winnerOf } from './rules';
import type { Card, GameState, Seat } from './types';

/** Prove a sweep using only public cards and the claimant's own hand. The same
 * check therefore works on a masked online snapshot and on the server. */
export function claimLine(state: GameState, seat: Seat): Card[] | null {
  const deal = state.deal;
  if (!deal?.contract || state.phase !== 'playing' || deal.turn !== seat) return null;
  const hand = deal.hands[seat];
  // Finish the first trick normally so everyone has made their declarations.
  if (!deal.tricks.length || hand.length < 2) return null;
  const kind = deal.contract;
  const trump = trumpSuitOf(kind);
  const known = new Set(hand.map(cardKey));
  for (const trick of [...deal.tricks, deal.current]) {
    for (const play of trick.cards) known.add(cardKey(play.card));
  }
  const unseen = makeDeck().filter((card) => !known.has(cardKey(card)));
  const bySuit = groupBySuit(unseen);

  function winsLeads(cards: Card[]): boolean {
    // Lead trumps first, then each suit high to low. Every lead forces every
    // holder to follow, so after N leads no one can retain any of N unseen cards.
    const leads = { C: 0, D: 0, H: 0, S: 0 };
    for (const card of cards) {
      if (trump && card.suit !== trump && leads[trump] < bySuit[trump].length) return false;
      const others = bySuit[card.suit];
      if (leads[card.suit] < others.length &&
          others.some(c => cardStrength(c, kind) > cardStrength(card, kind))) return false;
      leads[card.suit]++;
    }
    return true;
  }

  const sorted = sortHandForContract(hand, kind);
  const table = deal.current.cards;
  if (!table.length) return winsLeads(sorted) ? sorted : null;

  // Mid-trick, first take the lead. Assume any unseen card could still be
  // played, even by our partner; never depend on a particular discard.
  const suit = table[0].card.suit;
  for (const first of legalCards(sorted, deal.current, kind, seat)) {
    const played = [...table, { player: seat, card: first }];
    if (winnerOf(played, kind, suit) !== seat) continue;
    if (played.length < 4 && unseen.some(card =>
      winnerOf([...played, { player: nextSeat(seat), card }], kind, suit) !== seat)) continue;
    const rest = sorted.filter(card => card !== first);
    if (winsLeads(rest)) return [first, ...rest];
  }
  return null;
}
