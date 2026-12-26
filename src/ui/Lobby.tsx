import { useEffect, useState } from 'react';
import type { LobbySeat, RoomSnapshot } from '../online/protocol';
import type { Seat } from '../engine/types';
import { translate, type Lang } from './i18n';

interface LobbyProps {
  lang: Lang;
  session: RoomSnapshot;
  onSwitchTeam: (seat: Seat) => void;
  onStart: () => void;
  onLeave: () => void;
}

function SeatCard({
  lang,
  entry,
  role,
  onMove,
}: {
  lang: Lang;
  entry: LobbySeat | null;
  role: string;
  onMove?: () => void;
}) {
  if (!entry && onMove) {
    return (
      <button type="button" className="lobby-seat is-empty" onClick={onMove}>
        <span className="lobby-seat-avatar" aria-hidden="true">+</span>
        <span className="lobby-seat-info">
          <span className="lobby-seat-name">{translate(lang, 'online.switchTeam')}</span>
          <span className="lobby-seat-meta">{translate(lang, 'online.seatEmpty')}</span>
        </span>
      </button>
    );
  }
  if (!entry) {
    return (
      <div className="lobby-seat is-empty">
        <span className="lobby-seat-avatar">+</span>
        <div className="lobby-seat-info">
          <span className="lobby-seat-name">{translate(lang, 'online.seatEmpty')}</span>
          <span className="lobby-seat-meta">{translate(lang, 'online.seatBot')}</span>
        </div>
        <span className="lobby-role">{role}</span>
      </div>
    );
  }
  return (
    <div className={`lobby-seat ${entry.isYou ? 'is-you' : ''}`}>
      <span className={`lobby-seat-avatar ${entry.isBot ? 'is-bot' : ''}`}>
        {entry.name.slice(0, 2).toUpperCase()}
      </span>
      <div className="lobby-seat-info">
        <span className="lobby-seat-name">
          {entry.name}
          {entry.isYou && <em className="lobby-badge is-you">{translate(lang, 'online.you')}</em>}
          {entry.isHost && <em className="lobby-badge is-host">{translate(lang, 'online.host')}</em>}
          {entry.isBot && <em className="lobby-badge is-bot">{translate(lang, 'online.botName')}</em>}
        </span>
        <span className="lobby-seat-meta">
          {entry.isBot
            ? translate(lang, 'online.botName')
            : entry.connected
              ? translate(lang, 'status.ready')
              : '…'}
        </span>
      </div>
      <span className="lobby-role">{role}</span>
    </div>
  );
}

export function LobbyScreen({ lang, session, onSwitchTeam, onStart, onLeave }: LobbyProps) {
  const [copied, setCopied] = useState(false);
  const isHost = session.you.isHost;
  const mySeat = session.you.seat;

  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(id);
  }, [copied]);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(session.code);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const seatAt = (seat: Seat) => session.seats[seat] ?? null;
  const rel = (offset: number): Seat => ((mySeat + offset) % 4) as Seat;
  const humans = session.seats.filter((seat) => seat && !seat.isBot).length;
  const youName = session.seats[mySeat]?.name ?? '';

  return (
    <div className="overlay start-overlay lobby-overlay">
      <div className="lobby-card">
        <div className="lobby-head">
          <div>
            <span className="lobby-kicker">{translate(lang, 'online.lobbyTitle')}</span>
            <h2>
              {translate(lang, 'online.room')} <b className="lobby-code">{session.code}</b>
            </h2>
            <p className="lobby-hint">{translate(lang, 'online.shareHint')}</p>
          </div>
          <button className="secondary-button lobby-copy" onClick={copyCode}>
            {copied ? translate(lang, 'online.copied') : translate(lang, 'online.copy')}
          </button>
        </div>

        <div className="lobby-teams">
          <section className="lobby-team is-us">
            <h3>
              {translate(lang, 'online.teamUs')}
              <span>{youName || translate(lang, 'online.you')}</span>
            </h3>
            <SeatCard
              lang={lang}
              entry={seatAt(rel(0))}
              role={`${translate(lang, 'online.you')} · ${humans}/4`}
            />
            <SeatCard lang={lang} entry={seatAt(rel(2))} role={translate(lang, 'seat.partner')} />
          </section>
          <section className="lobby-team is-them">
            <h3>
              {translate(lang, 'online.teamThem')}
              <span>{translate(lang, 'score.them')}</span>
            </h3>
            {[rel(1), rel(3)].map((seat) => (
              <SeatCard
                key={seat}
                lang={lang}
                entry={seatAt(seat)}
                role={translate(lang, 'online.players')}
                onMove={() => onSwitchTeam(seat)}
              />
            ))}
          </section>
        </div>

        <div className="lobby-actions">
          {isHost ? (
            <button className="primary-button" onClick={onStart}>
              {translate(lang, 'online.start')}
            </button>
          ) : (
            <div className="lobby-waiting">
              <i />
              <i />
              <i />
              {translate(lang, 'online.waitingHost')}
            </div>
          )}
          <button className="secondary-button lobby-leave" onClick={onLeave}>
            {translate(lang, 'online.leave')}
          </button>
        </div>
      </div>
    </div>
  );
}
