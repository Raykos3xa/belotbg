import { useEffect, useState } from 'react';
import {
  CONTRACT_STRENGTH,
  cardValue,
  isTrumpCard,
  sortHandForContract,
  teamOf,
} from '../engine/cards';
import type {
  BidAction,
  Card as CardType,
  ContractKind,
  DealState,
  Seat,
  Suit,
} from '../engine/types';
import type { GameView } from '../online/view';
import { Card, SUIT_GLYPH } from './Card';
import { contractColor, contractName, seatKey } from './format';
import { translate, type Lang } from './i18n';
import { play as playSound } from './sfx';
import { HUMAN_SEAT } from './useBelot';

export interface SeatCallout {
  id: number;
  text: string;
  belot: boolean;
}

interface TableProps {
  game: GameView;
  lang: Lang;
  playerName: string;
  /** Мястото на играча зад екрана (0 за самостоятелна игра, 0–3 онлайн). */
  humanSeat?: Seat;
  /** Имена на местата (онлайн); при липса се ползват локализираните имена. */
  playerNames?: Partial<Record<Seat, string>>;
  /** Кратковременни балони с обявените анонси/белоти на всяко място. */
  callouts?: Partial<Record<Seat, SeatCallout>>;
  onBid: (action: BidAction) => void;
  onPlay: (card: CardType, options?: { noBelot?: boolean }) => void;
  onAnnounce?: () => void;
}

const CONTRACT_ORDER: ContractKind[] = ['C', 'D', 'H', 'S', 'NT', 'AT'];

/** Относителна позиция спрямо играча: 0 = ти (долу), 1 = дясно, 2 = горе, 3 = ляво. */
function relativePosition(seat: Seat, humanSeat: Seat): number {
  return (seat - humanSeat + 4) % 4;
}

function seatName(
  seat: Seat,
  lang: Lang,
  playerName: string,
  humanSeat: Seat,
  playerNames?: Partial<Record<Seat, string>>,
): string {
  const custom = playerNames?.[seat];
  if (custom) return custom;
  if (seat === humanSeat) return playerName || translate(lang, 'seat.you');
  return translate(lang, `seat.${seatKey(seat)}`);
}

function OpponentFan({ count, position }: { count: number; position: number }) {
  return (
    <div className={`card-fan fan-${position}`} aria-hidden="true">
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className="fan-card"
          style={{
            transform: `rotate(${(index - (count - 1) / 2) * 3.2}deg) translateY(${Math.abs(index - (count - 1) / 2) * 1.2}px)`,
            zIndex: index,
          }}
        >
          <Card card={{ suit: 'S', rank: 'A' }} faceDown size="mini" />
        </div>
      ))}
    </div>
  );
}

function SeatPlate({
  seat,
  position,
  deal,
  lang,
  playerName,
  playerNames,
  humanSeat,
  active,
  thinking,
  lastBid,
  callout,
}: {
  seat: Seat;
  position: number;
  deal: DealState;
  lang: Lang;
  playerName: string;
  playerNames?: Partial<Record<Seat, string>>;
  humanSeat: Seat;
  active: boolean;
  thinking: boolean;
  lastBid?: BidAction;
  callout?: SeatCallout;
}) {
  const name = seatName(seat, lang, playerName, humanSeat, playerNames);
  const isDealer = deal.dealer === seat;
  const isDeclarer = deal.declarer === seat;
  const teamClass = teamOf(seat) === teamOf(humanSeat) ? 'team-us' : 'team-them';
  const trickCount = deal.tricks.filter(
    (t) => t.winner !== null && teamOf(t.winner) === teamOf(seat),
  ).length;

  return (
    <div
      className={`seat seat-${position} ${active ? 'is-active' : ''} ${callout ? 'is-called' : ''} ${teamClass}`}
    >
      {callout && (
        <span
          key={callout.id}
          className={`call-bubble call-bubble-seat ${callout.belot ? 'is-belot' : ''}`}
          role="status"
        >
          <strong>{name}</strong>{callout.text}
        </span>
      )}
      <div className={`avatar-ring ${teamClass} ${callout ? 'is-called' : ''}`}>
        <div className={`avatar ${active ? 'is-active' : ''}`}>
          <span>{name.slice(0, 2).toUpperCase()}</span>
        </div>
        {isDealer && <span className="dealer-chip">D</span>}
        {isDeclarer && (
          <span className="declarer-chip" title={translate(lang, 'result.declarer')}>
            ★
          </span>
        )}
      </div>
      <div className="seat-info">
        <div className="seat-name-row">
          <span className="seat-name">{name}</span>
          {seat === humanSeat && <span className="you-chip">{translate(lang, 'seat.you')}</span>}
        </div>
        <span className="seat-meta">
          {teamOf(seat) === teamOf(humanSeat)
            ? translate(lang, 'score.usTeam')
            : translate(lang, 'score.themTeam')}
          {deal.contract && ` · ${trickCount} ${translate(lang, 'game.tricks')}`}
        </span>
      </div>
      {thinking && (
        <span className="thinking">
          {translate(lang, 'game.thinking')}
          <i />
          <i />
          <i />
        </span>
      )}
      {lastBid && <BidBubble action={lastBid} lang={lang} />}
    </div>
  );
}

function BidBubble({ action, lang }: { action: BidAction; lang: Lang }) {
  if (action.type === 'pass')
    return <span className="bid-bubble is-pass">{translate(lang, 'bid.pass')}</span>;
  if (action.type === 'contra')
    return <span className="bid-bubble is-contra">{translate(lang, 'bid.contra')}</span>;
  if (action.type === 'recontra')
    return <span className="bid-bubble is-contra">{translate(lang, 'bid.recontra')}</span>;
  const color = contractColor(action.kind);
  return (
    <span className={`bid-bubble contract-${color}`}>
      <b>{action.kind === 'NT' ? 'NT' : action.kind === 'AT' ? 'AT' : SUIT_GLYPH[action.kind]}</b>
      <em>{contractName(action.kind, lang)}</em>
    </span>
  );
}

function Hand({
  cards,
  contract,
  legal,
  yourTurn,
  onPlay,
}: {
  cards: CardType[];
  contract: ContractKind | null;
  legal: CardType[];
  yourTurn: boolean;
  onPlay: (card: CardType) => void;
}) {
  // Масивът се променя на място от двигателя, затова не бива да се кешира с useMemo.
  const sorted = contract ? sortHandForContract(cards, contract) : sortHandForContract(cards, 'NT');
  const legalSet = new Set(legal.map((c) => `${c.rank}${c.suit}`));
  const count = sorted.length;

  return (
    <div
      className={`hand ${yourTurn ? 'is-your-turn' : ''}`}
      style={{ '--count': count } as React.CSSProperties}
    >
      {sorted.map((card, index) => {
        const key = `${card.rank}${card.suit}`;
        const playable = legalSet.has(key);
        const offset = index - (count - 1) / 2;
        const rotation = offset * 1.35;
        const lift = Math.abs(offset) ** 2 * 1.1;
        const trump = contract ? isTrumpCard(card, contract) : false;
        return (
          <div
            key={key}
            className="hand-slot"
            style={{
              transform: `rotate(${rotation}deg) translateY(${lift}px)`,
              zIndex: index,
            }}
          >
            <Card
              card={card}
              size="hand"
              playable={yourTurn && playable}
              dimmed={yourTurn && !playable}
              trump={trump}
              onClick={yourTurn && playable ? () => onPlay(card) : undefined}
            />
          </div>
        );
      })}
    </div>
  );
}

function BiddingPanel({
  deal,
  lang,
  humanSeat,
  onBid,
}: {
  deal: DealState;
  lang: Lang;
  humanSeat: Seat;
  onBid: (action: BidAction) => void;
}) {
  const current = deal.contract ? CONTRACT_STRENGTH[deal.contract] : 0;
  const canContra =
    deal.contract !== null &&
    deal.declarer !== null &&
    deal.contra === 0 &&
    teamOf(humanSeat) !== teamOf(deal.declarer);
  const canRecontra =
    deal.contra === 1 && deal.contraTeam !== null && teamOf(humanSeat) !== deal.contraTeam;

  return (
    <div className="bidding-panel">
      <div className="bidding-head">
        <span className="bidding-title">{translate(lang, 'bid.title')}</span>
        <span className="bidding-sub">
          {deal.contract
            ? `${translate(lang, 'bid.current')}: ${contractName(deal.contract, lang)}`
            : translate(lang, 'bid.noBids')}
        </span>
      </div>
      <div className="bidding-actions">
        {CONTRACT_ORDER.map((kind) => {
          const disabled = CONTRACT_STRENGTH[kind] <= current;
          return (
            <button
              key={kind}
              className={`bid-suit contract-${contractColor(kind)} ${disabled ? 'is-disabled' : ''}`}
              disabled={disabled}
              onClick={() => onBid({ type: 'contract', kind })}
            >
              <span className="bid-suit-glyph">
                {kind === 'NT' ? 'NT' : kind === 'AT' ? 'AT' : SUIT_GLYPH[kind]}
              </span>
              <span className="bid-suit-name">{contractName(kind, lang)}</span>
            </button>
          );
        })}
      </div>
      <div className="bidding-footer">
        <button className="bid-button bid-pass" onClick={() => onBid({ type: 'pass' })}>
          {translate(lang, 'bid.pass')}
        </button>
        {canContra && (
          <button className="bid-button bid-double" onClick={() => onBid({ type: 'contra' })}>
            {translate(lang, 'bid.contra')}
          </button>
        )}
        {canRecontra && (
          <button className="bid-button bid-double is-re" onClick={() => onBid({ type: 'recontra' })}>
            {translate(lang, 'bid.recontra')}
          </button>
        )}
        <span className="bidding-hint">{translate(lang, 'hint.legal')}</span>
      </div>
    </div>
  );
}

function CenterInfo({ deal, lang, humanSeat }: { deal: DealState; lang: Lang; humanSeat: Seat }) {
  const contract = deal.contract;
  const bidCount = deal.bids.length;

  if (!contract) {
    return (
      <div className="center-plaque">
        <span className="center-plaque-title">{translate(lang, 'bid.title')}</span>
        <span className="center-plaque-empty">{translate(lang, 'bid.noBids')}</span>
        {bidCount > 0 && (
          <div className="bid-history">
            {deal.bids.slice(-6).map((record, index) => (
              <span
                key={index}
                className={`history-chip ${record.action.type === 'pass' ? 'is-pass' : ''}`}
              >
                <em>{record.player === humanSeat ? '●' : '○'}</em>
                {record.action.type === 'pass'
                  ? translate(lang, 'bid.pass')
                  : record.action.type === 'contra'
                    ? translate(lang, 'bid.contra')
                    : record.action.type === 'recontra'
                      ? translate(lang, 'bid.recontra')
                      : contractName(record.action.kind, lang)}
              </span>
            ))}
          </div>
        )}
      </div>
    );
  }

  const color = contractColor(contract);
  const factor = contract === 'NT' ? 2 : 1;
  const pot = (deal.trickPoints[0] + deal.trickPoints[1]) * factor;
  return (
    <div className="center-plaque is-contract">
      <span className={`trump-orb contract-${color}`}>
        <span className="trump-glyph">
          {contract === 'NT' ? 'NT' : contract === 'AT' ? 'AT' : SUIT_GLYPH[contract]}
        </span>
      </span>
      <span className="trump-label">{contractName(contract, lang)}</span>
      {deal.contra > 0 && (
        <span className="contra-flag">
          {deal.contra === 1 ? translate(lang, 'bid.double') : translate(lang, 'bid.quadruple')}
        </span>
      )}
      {deal.tricks.length > 0 && (
        <span className="pot-badge">
          {pot} {translate(lang, 'game.points')}
        </span>
      )}
    </div>
  );
}

function TrickArea({ deal, lang, humanSeat }: { deal: DealState; lang: Lang; humanSeat: Seat }) {
  const contract = deal.contract;
  if (!contract) return null;
  const winner = deal.current.winner;
  const factor = contract === 'NT' ? 2 : 1;
  return (
    <>
      {deal.current.cards.map(({ player, card }) => {
        const slot = relativePosition(player, humanSeat);
        return (
          <div
            key={`${player}-${card.rank}${card.suit}-${deal.tricks.length}`}
            className={`trick-slot slot-${slot} ${winner === player ? 'is-winner' : ''}`}
          >
            <Card
              card={card}
              size="trick"
              trump={isTrumpCard(card, contract)}
              className={`enter-from-${slot}`}
            />
            {winner === player && <span className="winner-mark" />}
          </div>
        );
      })}
      {deal.current.cards.length > 0 && (
        <span className="trick-pot">
          {deal.current.cards.reduce((sum, tc) => sum + cardValue(tc.card, contract), 0) * factor}{' '}
          {translate(lang, 'game.points')}
        </span>
      )}
    </>
  );
}

export function Table({
  game,
  lang,
  playerName,
  humanSeat = HUMAN_SEAT,
  playerNames,
  callouts,
  onBid,
  onPlay,
  onAnnounce,
}: TableProps) {
  const state = game.state;
  const deal = state.deal;
  const [belotPrompt, setBelotPrompt] = useState<{ card: CardType; suit: Suit } | null>(null);
  const promptDeal = state.dealNumber;
  const promptPhase = state.phase;
  const promptTurn = deal?.turn ?? -1;
  const promptCards = deal?.current.cards.length ?? 0;

  useEffect(() => {
    setBelotPrompt(null);
  }, [promptDeal, promptPhase, promptTurn, promptCards, humanSeat]);

  if (!deal) return null;

  const contract = deal.contract;
  const legal = state.phase === 'playing' ? game.legalMoves(humanSeat) : [];
  const yourTurnBid = state.phase === 'bidding' && deal.bidTurn === humanSeat;
  const yourTurnPlay = state.phase === 'playing' && deal.turn === humanSeat;

  const handlePlayCard = (card: CardType) => {
    const suit = game.belotForPlay(humanSeat, card);
    if (suit) {
      setBelotPrompt({ card, suit });
      playSound('chime');
      return;
    }
    onPlay(card);
  };

  const confirmBelot = () => {
    if (!belotPrompt) return;
    const pending = belotPrompt.card;
    setBelotPrompt(null);
    playSound('chime');
    onPlay(pending, { noBelot: false });
  };

  const declineBelot = () => {
    if (!belotPrompt) return;
    const pending = belotPrompt.card;
    setBelotPrompt(null);
    playSound('click');
    onPlay(pending, { noBelot: true });
  };

  const myCallout = callouts?.[humanSeat];
  const thinkingSeat: Seat | null =
    state.phase === 'bidding' && deal.bidTurn !== humanSeat
      ? deal.bidTurn
      : state.phase === 'playing' && deal.turn !== humanSeat
        ? deal.turn
        : null;

  const lastBids = new Map<Seat, BidAction>();
  for (const record of deal.bids) lastBids.set(record.player, record.action);

  const isNewDeal = deal.tricks.length === 0 && deal.current.cards.length === 0;

  const topSeat = ((humanSeat + 2) % 4) as Seat;
  const rightSeat = ((humanSeat + 1) % 4) as Seat;
  const leftSeat = ((humanSeat + 3) % 4) as Seat;
  const opponents: { seat: Seat; position: number }[] = [
    { seat: topSeat, position: 2 },
    { seat: rightSeat, position: 1 },
    { seat: leftSeat, position: 3 },
  ];

  const yourName = seatName(humanSeat, lang, playerName, humanSeat, playerNames);
  const myDeclaration = deal.declarations[humanSeat];
  const announceOptions = state.phase === 'playing' ? game.announcementOptions(humanSeat) : { combos: [], belots: [] };
  const canAnnounce =
    state.phase === 'playing' &&
    !!myDeclaration &&
    !myDeclaration.revealed &&
    (announceOptions.combos.length > 0 || announceOptions.belots.length > 0);
  const announcedCount = myDeclaration?.decided
    ? myDeclaration.combos.length +
      announceOptions.belots.filter(
        (suit) => !deal.lostBelots.includes(`${humanSeat}:${suit}`),
      ).length
    : null;

  return (
    <div className={`table ${isNewDeal ? 'is-new-deal' : ''}`}>
      <div className="table-wood" />
      <div className="table-felt">
        <div className="felt-pattern" />
        <div className="felt-line" />
      </div>

      <div className="seat-layer">
        {opponents.map(({ seat, position }) => (
          <SeatPlate
            key={seat}
            seat={seat}
            position={position}
            deal={deal}
            lang={lang}
            playerName={playerName}
            playerNames={playerNames}
            humanSeat={humanSeat}
            active={thinkingSeat === seat || (yourTurnBid && seat === humanSeat) || (yourTurnPlay && seat === humanSeat)}
            thinking={thinkingSeat === seat}
            lastBid={state.phase === 'bidding' ? lastBids.get(seat) : undefined}
            callout={callouts?.[seat]}
          />
        ))}
        {opponents.map(({ seat, position }) => (
          <OpponentFan key={`fan-${seat}`} position={position} count={deal.hands[seat].length} />
        ))}
      </div>

      <div className="center-layer">
        {(!contract || isNewDeal) && <CenterInfo deal={deal} lang={lang} humanSeat={humanSeat} />}
        <TrickArea deal={deal} lang={lang} humanSeat={humanSeat} />
      </div>

      <div className="bottom-layer">
        {state.phase === 'bidding' && (
          <div className="bid-zone">
            {yourTurnBid ? (
              <BiddingPanel deal={deal} lang={lang} humanSeat={humanSeat} onBid={onBid} />
            ) : (
              <div className="waiting-pill">
                {translate(lang, 'bid.waiting')}
                <i />
                <i />
                <i />
              </div>
            )}
          </div>
        )}
        <div className="you-zone">
          <div className={`you-plate ${myCallout ? 'is-called' : ''}`}>
            {myCallout && (
              <span
                key={myCallout.id}
                className={`call-bubble call-bubble-you ${myCallout.belot ? 'is-belot' : ''}`}
                role="status"
              >
                <strong>{yourName}</strong>{myCallout.text}
              </span>
            )}
            <div className="avatar-ring team-us">
              <div className={`avatar ${yourTurnPlay || yourTurnBid ? 'is-active' : ''}`}>
                <span>{(yourName || 'ТИ').slice(0, 2).toUpperCase()}</span>
              </div>
              {deal.dealer === humanSeat && <span className="dealer-chip">D</span>}
            </div>
            <div className="you-info">
              <span className="you-name">{yourName}</span>
              <span className="you-meta">
                {yourTurnPlay
                  ? translate(lang, 'status.yourCard')
                  : yourTurnBid
                    ? translate(lang, 'status.yourBid')
                    : translate(lang, 'seat.you')}
              </span>
            </div>
            {canAnnounce && onAnnounce && (
              <button
                className={`announce-open ${myDeclaration?.decided ? 'is-done' : ''}`}
                onClick={() => { setBelotPrompt(null); onAnnounce(); }}
              >
                <span>♣ {translate(lang, 'announce.reopen')}</span>
                {announcedCount !== null && <b>{announcedCount}</b>}
              </button>
            )}
          </div>
          <Hand
            cards={deal.hands[humanSeat]}
            contract={contract}
            legal={legal}
            yourTurn={yourTurnPlay}
            onPlay={handlePlayCard}
          />
        </div>
      </div>

      {belotPrompt && (
        <div className="belot-prompt" role="dialog" aria-labelledby="belot-title" aria-live="assertive">
          <div className="belot-prompt-card">
            <Card
              card={belotPrompt.card}
              size="trick"
              trump={contract ? isTrumpCard(belotPrompt.card, contract) : false}
            />
          </div>
          <div className="belot-prompt-body">
            <span className="belot-prompt-kicker">{translate(lang, 'belot.promptKicker')}</span>
            <strong className="belot-prompt-title" id="belot-title">
              {translate(lang, 'announce.belot')}{' '}
              <span className="belot-prompt-rank">{belotPrompt.card.rank}</span>{SUIT_GLYPH[belotPrompt.suit]}{' '}
              <b>+20</b>
            </strong>
            <span className="belot-prompt-text">{translate(lang, 'belot.promptText')}</span>
          </div>
          <div className="belot-prompt-actions">
            <button type="button" className="belot-call-button" onClick={confirmBelot}>
              {translate(lang, 'belot.call')} +20
            </button>
            <button type="button" className="belot-skip-button" onClick={declineBelot}>
              {translate(lang, 'belot.skip')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
