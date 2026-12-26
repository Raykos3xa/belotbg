import { useCallback, useEffect, useRef, useState } from 'react';
import { chooseBid } from '../ai/bid';
import { chooseCard } from '../ai/play';
import type { Difficulty } from '../ai/types';
import { BelotGame } from '../engine/game';
import type { BidAction, Card, Combo, Suit } from '../engine/types';
import { play as playSound } from './sfx';

export const HUMAN_SEAT = 0 as const;

export interface SpeedSetting {
  slow: number;
  normal: number;
  fast: number;
}

export interface AppSettings {
  lang: 'bg' | 'en';
  sound: boolean;
  speed: keyof SpeedSetting;
  difficulty: Difficulty;
  name: string;
}

/** Вътрешни множители на скоростта; `instant` е само за автоматични тестове. */
const SPEED_FACTOR: Record<string, number> = {
  slow: 1.4,
  normal: 1,
  fast: 0.55,
  instant: 0.02,
};

export function useBelot(settings: AppSettings, paused: boolean) {
  const [game, setGame] = useState<BelotGame | null>(null);
  const [tick, setTick] = useState(0);
  const gameRef = useRef<BelotGame | null>(null);
  const [aiBusy, setAiBusy] = useState(false);

  const bump = useCallback(() => setTick((value) => value + 1), []);

  const start = useCallback(
    (seed?: number) => {
      const next = new BelotGame({ seed });
      next.start();
      gameRef.current = next;
      setGame(next);
      playSound('shuffle');
      bump();
    },
    [bump],
  );

  const reset = useCallback(() => {
    gameRef.current = null;
    setGame(null);
    bump();
  }, [bump]);

  const humanBid = useCallback(
    (action: BidAction) => {
      const current = gameRef.current;
      if (!current) return;
      if (current.bid(HUMAN_SEAT, action)) playSound('click');
      bump();
    },
    [bump],
  );

  const humanPlay = useCallback(
    (card: Card, options?: { noBelot?: boolean }) => {
      const current = gameRef.current;
      if (!current) return;
      if (options?.noBelot) {
        const suit = current.belotForPlay(HUMAN_SEAT, card);
        if (suit) current.declineBelot(HUMAN_SEAT, suit);
      }
      if (current.playCard(HUMAN_SEAT, card)) playSound('card');
      bump();
    },
    [bump],
  );

  const humanDeclare = useCallback(
    (combos: Combo[], belots: Suit[]) => {
      const current = gameRef.current;
      if (!current) return;
      if (current.declare(HUMAN_SEAT, combos, { belots })) playSound('click');
      bump();
    },
    [bump],
  );

  const claim = useCallback(() => {
    if (gameRef.current?.claim(HUMAN_SEAT)) bump();
  }, [bump]);

  const nextDeal = useCallback(() => {
    const current = gameRef.current;
    if (!current) return;
    current.nextDeal();
    playSound('shuffle');
    bump();
  }, [bump]);

  const acceptTrick = useCallback(() => {
    const current = gameRef.current;
    if (!current) return;
    current.resolveTrick();
    bump();
  }, [bump]);

  useEffect(() => {
    const current = gameRef.current;
    if (!current || paused) return;
    const state = current.state;
    const factor = SPEED_FACTOR[settings.speed] ?? 1;
    let delay = 0;
    let act: (() => void) | null = null;

    if (state.phase === 'bidding') {
      const seat = state.deal!.bidTurn;
      if (seat !== HUMAN_SEAT) {
        delay = 620 * factor;
        act = () => {
          const action = chooseBid(current, seat, settings.difficulty);
          if (!current.bid(seat, action)) current.bid(seat, { type: 'pass' });
          playSound('click');
        };
      }
    } else if (state.phase === 'finalDeal') {
      delay = 1150 * factor;
      act = () => {
        current.beginPlay();
        playSound('deal');
      };
    } else if (state.phase === 'playing') {
      const seat = state.deal!.turn;
      if (seat !== HUMAN_SEAT) {
        delay = 760 * factor;
        act = () => {
          const card = chooseCard(current, seat, settings.difficulty);
          if (!current.playCard(seat, card)) {
            const legal = current.legalMoves(seat);
            if (legal[0]) current.playCard(seat, legal[0]);
          }
          playSound('card');
        };
      }
    } else if (state.phase === 'trickEnd') {
      delay = 1120 * factor;
      act = () => {
        current.resolveTrick();
        playSound('trick');
      };
    }

    if (!act) {
      setAiBusy(false);
      return;
    }
    setAiBusy(true);
    const id = window.setTimeout(() => {
      act?.();
      setAiBusy(false);
      bump();
    }, delay);
    return () => window.clearTimeout(id);
  }, [game, tick, paused, settings.speed, settings.difficulty, bump]);

  return {
    game: game ?? gameRef.current,
    tick,
    start,
    reset,
    humanBid,
    humanPlay,
    humanDeclare,
    claim,
    nextDeal,
    acceptTrick,
    aiBusy,
  };
}
