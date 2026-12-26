import type { Card, GameState, Seat } from '../engine/types';

const HIDDEN_CARD: Card = { suit: 'S', rank: '7' };

/**
 * Подготвя състоянието за изпращане към дадено място: скрива ръцете на
 * останалите (оставя само броя карти), неразкритите анонси и вътрешния RNG.
 */
export function sanitizeStateFor(state: GameState, seat: Seat): GameState {
  const clone = JSON.parse(JSON.stringify(state)) as GameState;
  clone.seed = 0;
  clone.rngState = 0;
  const deal = clone.deal;
  if (!deal) return clone;

  deal.undealt = [];
  deal.hands = deal.hands.map((hand, index) =>
    index === seat
      ? hand
      : Array.from({ length: hand.length }, () => ({ ...HIDDEN_CARD })),
  );
  deal.declarations = deal.declarations.map((declaration) => {
    if (declaration.seat === seat) return declaration;
    return {
      ...declaration,
      combos: declaration.revealed ? declaration.combos : [],
      decided: false,
    };
  });
  deal.lostBelots = deal.lostBelots.filter((key) => key.startsWith(`${seat}:`));
  return clone;
}
