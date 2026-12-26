import type { Combo, ContractKind, Seat, Suit } from '../engine/types';
import { SUIT_GLYPH } from './Card';
import type { Lang } from './i18n';
import { translate } from './i18n';

export function contractName(kind: ContractKind, lang: Lang): string {
  return translate(lang, `contract.${kind}`);
}

export function contractGlyph(kind: ContractKind): string {
  if (kind === 'NT') return 'NT';
  if (kind === 'AT') return 'AT';
  return SUIT_GLYPH[kind];
}

export function contractColor(kind: ContractKind): 'red' | 'black' | 'gold' {
  if (kind === 'H' || kind === 'D') return 'red';
  if (kind === 'C' || kind === 'S') return 'black';
  return 'gold';
}

export function comboName(combo: Combo, lang: Lang): string {
  if (combo.kind === 'kare') {
    return `${translate(lang, 'announce.kare')} ${combo.rank}`;
  }
  if ((combo.length ?? 0) >= 5) return translate(lang, 'announce.quinte');
  if (combo.length === 4) return translate(lang, 'announce.quarte');
  return translate(lang, 'announce.tierce');
}

export function comboDetail(combo: Combo): string {
  if (combo.kind === 'kare') return '♣ ♦ ♥ ♠';
  return `${combo.topRank ?? ''}${combo.suit ? SUIT_GLYPH[combo.suit] : ''}`;
}

/** Пълният списък карти на комбинация, например „9♣ 10♣ J♣“ или „9♣ 9♦ 9♥ 9♠“. */
export function comboCardsLabel(combo: Combo): string {
  return combo.cards.map((card) => `${card.rank}${SUIT_GLYPH[card.suit]}`).join(' ');
}

export function suitLabel(suit: Suit): string {
  return SUIT_GLYPH[suit];
}

export function seatKey(seat: Seat): 'you' | 'right' | 'partner' | 'left' {
  if (seat === 0) return 'you';
  if (seat === 1) return 'right';
  if (seat === 2) return 'partner';
  return 'left';
}

export function initials(name: string): string {
  const clean = name.trim();
  if (!clean) return '?';
  const parts = clean.split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function pluralDeals(count: number, lang: Lang): string {
  if (lang === 'bg') return `${count}`;
  return `${count}`;
}
