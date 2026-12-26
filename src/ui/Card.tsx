import { memo } from 'react';
import type { Card as CardType, Rank, Suit } from '../engine/types';

export const SUIT_GLYPH: Record<Suit, string> = { C: '♣', D: '♦', H: '♥', S: '♠' };
export const SUIT_NAME = { C: 'clubs', D: 'diamonds', H: 'hearts', S: 'spades' } as const;

export function isRed(suit: Suit): boolean {
  return suit === 'H' || suit === 'D';
}

interface Pip {
  x: number;
  y: number;
  flip?: boolean;
}

const PIPS: Record<string, Pip[]> = {
  '2': [{ x: 50, y: 17 }, { x: 50, y: 83, flip: true }],
  '3': [{ x: 50, y: 17 }, { x: 50, y: 50 }, { x: 50, y: 83, flip: true }],
  '4': [
    { x: 29, y: 17 },
    { x: 71, y: 17 },
    { x: 29, y: 83, flip: true },
    { x: 71, y: 83, flip: true },
  ],
  '5': [
    { x: 29, y: 17 },
    { x: 71, y: 17 },
    { x: 50, y: 50 },
    { x: 29, y: 83, flip: true },
    { x: 71, y: 83, flip: true },
  ],
  '6': [
    { x: 29, y: 17 },
    { x: 71, y: 17 },
    { x: 29, y: 50 },
    { x: 71, y: 50 },
    { x: 29, y: 83, flip: true },
    { x: 71, y: 83, flip: true },
  ],
  '7': [
    { x: 29, y: 17 },
    { x: 71, y: 17 },
    { x: 50, y: 34 },
    { x: 29, y: 50 },
    { x: 71, y: 50 },
    { x: 29, y: 83, flip: true },
    { x: 71, y: 83, flip: true },
  ],
  '8': [
    { x: 29, y: 17 },
    { x: 71, y: 17 },
    { x: 50, y: 34 },
    { x: 29, y: 50 },
    { x: 71, y: 50 },
    { x: 50, y: 66, flip: true },
    { x: 29, y: 83, flip: true },
    { x: 71, y: 83, flip: true },
  ],
  '9': [
    { x: 29, y: 15 },
    { x: 71, y: 15 },
    { x: 29, y: 38 },
    { x: 71, y: 38 },
    { x: 50, y: 50 },
    { x: 29, y: 62, flip: true },
    { x: 71, y: 62, flip: true },
    { x: 29, y: 85, flip: true },
    { x: 71, y: 85, flip: true },
  ],
  '10': [
    { x: 29, y: 14 },
    { x: 71, y: 14 },
    { x: 50, y: 27 },
    { x: 29, y: 37 },
    { x: 71, y: 37 },
    { x: 29, y: 63, flip: true },
    { x: 71, y: 63, flip: true },
    { x: 50, y: 73, flip: true },
    { x: 29, y: 86, flip: true },
    { x: 71, y: 86, flip: true },
  ],
};

function FaceArt({ rank, suit }: { rank: Rank; suit: Suit }) {
  const glyph = rank === 'A' ? 'A' : rank;
  return (
    <div className={`face-art face-${rank.toLowerCase()}`}>
      <svg className="face-ornament" viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="34" fill="none" stroke="currentColor" strokeWidth="0.9" opacity="0.45" />
        <circle cx="50" cy="50" r="29" fill="none" stroke="currentColor" strokeWidth="0.5" opacity="0.3" />
        {rank === 'K' && (
          <path
            d="M36 30 L41 39 L50 32 L59 39 L64 30 L62 44 L38 44 Z"
            fill="currentColor"
            opacity="0.9"
          />
        )}
        {rank === 'Q' && (
          <path d="M38 41 Q50 29 62 41 M42 44 L50 35 L58 44" fill="none" stroke="currentColor" strokeWidth="1.6" />
        )}
        {rank === 'J' && (
          <path d="M50 30 L53 38 L61 38 L55 43 L57 51 L50 46 L43 51 L45 43 L39 38 L47 38 Z" fill="currentColor" opacity="0.85" />
        )}
        {rank === 'A' && (
          <path d="M50 25 L54 42 L71 46 L54 50 L50 67 L46 50 L29 46 L46 42 Z" fill="currentColor" opacity="0.55" />
        )}
      </svg>
      <span className="face-letter">{glyph}</span>
      <span className="face-suit">{SUIT_GLYPH[suit]}</span>
    </div>
  );
}

export interface CardProps {
  card: CardType;
  size?: 'hand' | 'trick' | 'mini';
  faceDown?: boolean;
  playable?: boolean;
  dimmed?: boolean;
  trump?: boolean;
  raised?: boolean;
  onClick?: () => void;
  style?: React.CSSProperties;
  className?: string;
}

export const Card = memo(function Card({
  card,
  size = 'trick',
  faceDown = false,
  playable = false,
  dimmed = false,
  trump = false,
  raised = false,
  onClick,
  style,
  className = '',
}: CardProps) {
  const red = isRed(card.suit);
  const glyph = SUIT_GLYPH[card.suit];
  const classes = [
    'card',
    `card-${size}`,
    red ? 'is-red' : 'is-black',
    faceDown ? 'is-back' : '',
    playable ? 'is-playable' : '',
    dimmed ? 'is-dimmed' : '',
    trump ? 'is-trump' : '',
    raised ? 'is-raised' : '',
    onClick ? 'is-clickable' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  if (faceDown) {
    return (
      <div className={classes} style={style} aria-label="card back">
        <div className="card-back-inner">
          <div className="card-back-emblem">Б</div>
        </div>
      </div>
    );
  }

  const pips = PIPS[card.rank];
  return (
    <div
      className={classes}
      style={style}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (event) => {
              if (event.key === 'Enter' || event.key === ' ') onClick();
            }
          : undefined
      }
      aria-label={`${card.rank} ${SUIT_NAME[card.suit]}`}
    >
      <div className="card-inner">
        <span className="card-corner card-corner-tl">
          <span className="card-rank">{card.rank}</span>
          <span className="card-suit">{glyph}</span>
        </span>
        <span className="card-corner card-corner-br">
          <span className="card-rank">{card.rank}</span>
          <span className="card-suit">{glyph}</span>
        </span>

        {pips ? (
          <div className="card-pips">
            {pips.map((pip, index) => (
              <span
                key={index}
                className="pip"
                style={{
                  left: `${pip.x}%`,
                  top: `${pip.y}%`,
                  transform: `translate(-50%, -50%)${pip.flip ? ' rotate(180deg)' : ''}`,
                }}
              >
                {glyph}
              </span>
            ))}
          </div>
        ) : (
          <FaceArt rank={card.rank} suit={card.suit} />
        )}
      </div>
    </div>
  );
});
