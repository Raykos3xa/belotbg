import type { Card, Rank, Suit } from '../src/engine/types';

/** "10H" → десятка купа, "AS" → асо пика. */
export function C(code: string): Card {
  const suit = code.slice(-1) as Suit;
  const rank = code.slice(0, -1) as Rank;
  return { suit, rank };
}

export function CS(codes: string): Card[] {
  return codes.split(/\s+/).filter(Boolean).map(C);
}
