import { useEffect, useRef, useState } from 'react';
import { comboKey, combosConflict } from '../engine/announcements';
import type { Card as PlayingCard, Combo, DealResult, GameState, PremiumLine, Seat, Suit, Team } from '../engine/types';
import { avatarGlyph } from '../online/account';
import type { OnlineErrorCode } from '../online/protocol';
import { AccountPanel, type AccountPanelProps } from './AccountPanel';
import { MenuHand, MenuIcon } from './MenuArt';
import { ClubNav, ClubPage, type MenuPage } from './Club';
import { Card, SUIT_GLYPH } from './Card';
import { comboCardsLabel, comboName, contractColor, contractName } from './format';
import { RULES, translate, type Lang } from './i18n';
import { play as playSound } from './sfx';
import { HUMAN_SEAT, type AppSettings } from './useBelot';

interface BaseProps {
  lang: Lang;
  onClose: () => void;
}

type StartAccountProps = Omit<AccountPanelProps, 'lang' | 'initialMode'>;

export function StartScreen({
  lang,
  name,
  difficulty,
  onName,
  onDifficulty,
  onStart,
  onRules,
  onSettings,
  onLang,
  onCreateRoom,
  onJoinRoom,
  onlineBusy,
  onlineError,
  token,
  account,
}: {
  lang: Lang;
  name: string;
  difficulty: 'easy' | 'normal' | 'hard';
  onName: (value: string) => void;
  onDifficulty: (value: 'easy' | 'normal' | 'hard') => void;
  onStart: () => void;
  onRules: () => void;
  onSettings: () => void;
  onLang: (lang: Lang) => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onlineBusy: boolean;
  onlineError: OnlineErrorCode | null;
  token: string | null;
  account: StartAccountProps;
}) {
  const [code, setCode] = useState('');
  const [page, setPage] = useState<MenuPage>('play');
  const [accountMode, setAccountMode] = useState<'login' | 'register' | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (accountMode) dialog.current?.showModal();
  }, [accountMode]);

  const submitJoin = () => {
    const clean = code.trim().toUpperCase();
    if (!onlineBusy && clean.length === 5) onJoinRoom(clean);
  };

  return (
    <div className={`overlay start-overlay menu-page-${page}`}>
      <div className="start-card">
        <header className="start-brand">
          <span className="club-logo" aria-hidden="true">♠</span>
          <strong>{translate(lang, 'app.title')}</strong>
          <div className="menu-account">
            {account.profile ? (
              <button className="profile-link" onClick={() => setAccountMode('login')}>
                {avatarGlyph(account.profile.avatar)} {account.profile.displayName}
              </button>
            ) : (
              <>
                <button onClick={() => setAccountMode('login')}>{translate(lang, 'account.login')}</button>
                <button className="profile-link" onClick={() => setAccountMode('register')}>
                  {translate(lang, 'account.register')}
                </button>
              </>
            )}
          </div>
          <div className="start-langs">
            <button className={lang === 'bg' ? 'is-on' : ''} aria-pressed={lang === 'bg'} onClick={() => onLang('bg')}>
              БГ
            </button>
            <button className={lang === 'en' ? 'is-on' : ''} aria-pressed={lang === 'en'} onClick={() => onLang('en')}>
              EN
            </button>
          </div>
          <button className="menu-settings" onClick={onSettings} aria-label={translate(lang, 'btn.settings')}>
            <MenuIcon name="settings" />
          </button>
        </header>
        <ClubNav lang={lang} page={page} onChange={setPage} />
        {page !== 'play' ? (
          <ClubPage key={page} lang={lang} page={page} profile={account.profile} token={token}
            onPlay={() => setPage('play')} onLogin={() => setAccountMode('login')} />
        ) : <>
        <div className="menu-hero">
          <div>
            <h1>{translate(lang, 'start.heading')}</h1>
            <p className="start-tagline">{translate(lang, 'app.tagline')}</p>
          </div>
          <MenuHand />
        </div>

        <div className="start-grid">
          <section className="start-col start-col-play">
            <h2><MenuIcon name="solo" />{translate(lang, 'start.solo')}</h2>
            {account.profile ? (
              <button className="menu-identity" onClick={() => setAccountMode('login')}>
                <span className="account-avatar">{avatarGlyph(account.profile.avatar)}</span>
                {account.profile.displayName}
              </button>
            ) : (
              <label className="field">
                <span className="field-label">{translate(lang, 'start.name')}</span>
                <input
                  value={name}
                  maxLength={14}
                  placeholder={translate(lang, 'start.namePlaceholder')}
                  onChange={(event) => onName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') onStart();
                  }}
                />
              </label>
            )}
            <div className="field">
              <span className="field-label">{translate(lang, 'start.difficulty')}</span>
              <div className="segmented">
                {(['easy', 'normal', 'hard'] as const).map((level) => (
                  <button
                    key={level}
                    className={difficulty === level ? 'is-on' : ''}
                    aria-pressed={difficulty === level}
                    onClick={() => onDifficulty(level)}
                  >
                    {translate(lang, `start.${level}`)}
                  </button>
                ))}
              </div>
            </div>
            <button className="primary-button start-play-button" onClick={onStart}>
              <MenuIcon name="play" />{translate(lang, 'start.play')}
            </button>
          </section>

          <section className="start-col start-col-online">
            <div className="online-box-head">
              <h2><MenuIcon name="friends" />{translate(lang, 'online.privateRooms')}</h2>
              <span className="online-sub">{translate(lang, 'online.privateHint')}</span>
            </div>
            <div className="online-actions">
              <button className="secondary-button" onClick={onCreateRoom} disabled={onlineBusy}>
                <MenuIcon name="plus" />{translate(lang, 'online.create')}
              </button>
              <div className="start-divider">{translate(lang, 'start.or')}</div>
              <form className="join-row" onSubmit={(event) => { event.preventDefault(); submitJoin(); }}>
                <input
                  value={code}
                  maxLength={5}
                  autoCapitalize="characters"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={translate(lang, 'online.codePlaceholder')}
                  aria-label={translate(lang, 'online.codePlaceholder')}
                  onChange={(event) => setCode(event.target.value.trim().toUpperCase())}
                />
                <button className="secondary-button" disabled={onlineBusy || code.length !== 5}>
                  {translate(lang, 'online.join')}
                </button>
              </form>
            </div>
            {onlineBusy && <p className="online-status">{translate(lang, 'online.connecting')}</p>}
            {onlineError && (
              <p className="online-error" role="alert">{translate(lang, `online.error.${onlineError}`)}</p>
            )}
          </section>
        </div>
        </>}
        <footer className="start-footer">
          <button onClick={onRules}><MenuIcon name="book" />{translate(lang, 'start.rules')}</button>
          <span><MenuIcon name="trophy" />{translate(lang, 'start.target')}</span>
          <details className="start-quick">
            <summary>{translate(lang, 'start.quickTitle')}</summary>
            <ul>
              <li>{translate(lang, 'start.fact.belot')}</li>
              <li>{translate(lang, 'start.fact.announce')}</li>
              <li>{translate(lang, 'start.fact.kare')}</li>
            </ul>
          </details>
        </footer>
      </div>
      <dialog ref={dialog} className="account-dialog" aria-label={translate(lang, 'account.title')}
        onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close(); }}
        onClose={() => { setAccountMode(null); account.onClearError(); }}>
        {accountMode && (
          <div className="account-dialog-body">
            <button className="icon-button" aria-label={translate(lang, 'start.close')}
              onClick={() => dialog.current?.close()}>✕</button>
            <AccountPanel {...account} initialMode={accountMode} lang={lang} />
          </div>
        )}
      </dialog>
    </div>
  );
}

export function ClaimModal({ lang, cards, onClose, onClaim }: BaseProps & {
  cards: PlayingCard[];
  onClaim: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog className="modal claim-modal" ref={ref} onCancel={onClose} aria-labelledby="claim-title">
      <div className="claim-medal"><MenuIcon name="trophy" /></div>
      <h2 id="claim-title">{translate(lang, 'claim.title')}</h2>
      <p>{translate(lang, 'claim.remaining')} <b>{cards.length}</b></p>
      <div className="declare-cards">
        {cards.map(card => <Card key={card.rank + card.suit} card={card} size="mini" />)}
      </div>
      <p>{translate(lang, 'claim.hint')}</p>
      <button className="primary-button" onClick={onClaim}>{translate(lang, 'claim.action')}</button>
      <button className="secondary-button" onClick={onClose}>{translate(lang, 'claim.continue')}</button>
    </dialog>
  );
}

export function RulesModal({ lang, onClose }: BaseProps) {
  const rules = RULES[lang];
  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal rules-modal" onClick={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <h2>{translate(lang, 'rules.title')}</h2>
          <button className="icon-button" onClick={onClose} aria-label="close">
            ✕
          </button>
        </div>
        <p className="rules-heading">{rules.heading}</p>
        <div className="rules-list">
          {rules.blocks.map((block) => (
            <section key={block.title}>
              <h3>{block.title}</h3>
              <p>{block.body}</p>
            </section>
          ))}
        </div>
        <button className="primary-button" onClick={onClose}>
          {translate(lang, 'rules.close')}
        </button>
      </div>
    </div>
  );
}

export function SettingsModal({
  lang,
  settings,
  onChange,
  onClose,
}: BaseProps & {
  settings: AppSettings;
  onChange: (patch: Partial<AppSettings>) => void;
}) {
  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal settings-modal" onClick={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <h2>{translate(lang, 'settings.title')}</h2>
          <button className="icon-button" onClick={onClose} aria-label="close">
            ✕
          </button>
        </div>
        <div className="settings-row">
          <span>{translate(lang, 'settings.sound')}</span>
          <div className="segmented">
            {[true, false].map((value) => (
              <button
                key={String(value)}
                className={settings.sound === value ? 'is-on' : ''}
                onClick={() => onChange({ sound: value })}
              >
                {translate(lang, value ? 'settings.on' : 'settings.off')}
              </button>
            ))}
          </div>
        </div>
        <div className="settings-row">
          <span>{translate(lang, 'settings.speed')}</span>
          <div className="segmented">
            {(['slow', 'normal', 'fast'] as const).map((value) => (
              <button
                key={value}
                className={settings.speed === value ? 'is-on' : ''}
                onClick={() => onChange({ speed: value })}
              >
                {value === 'slow' ? '0.7×' : value === 'normal' ? '1×' : '1.6×'}
              </button>
            ))}
          </div>
        </div>
        <div className="settings-row">
          <span>{translate(lang, 'settings.difficulty')}</span>
          <div className="segmented">
            {(['easy', 'normal', 'hard'] as const).map((value) => (
              <button
                key={value}
                className={settings.difficulty === value ? 'is-on' : ''}
                onClick={() => onChange({ difficulty: value })}
              >
                {translate(lang, `start.${value}`)}
              </button>
            ))}
          </div>
        </div>
        <div className="settings-row">
          <span>{translate(lang, 'settings.language')}</span>
          <div className="segmented">
            {(['bg', 'en'] as const).map((value) => (
              <button
                key={value}
                className={settings.lang === value ? 'is-on' : ''}
                onClick={() => onChange({ lang: value })}
              >
                {translate(lang, `lang.${value}`)}
              </button>
            ))}
          </div>
        </div>
        <button className="primary-button" onClick={onClose}>
          {translate(lang, 'settings.close')}
        </button>
      </div>
    </div>
  );
}

function premiumLabel(line: PremiumLine, lang: Lang): string {
  if (line.kind === 'last10') return translate(lang, 'announce.last10');
  if (line.kind === 'capot') return translate(lang, 'announce.capot');
  if (line.kind === 'belot') return translate(lang, 'announce.belot');
  if (line.kind === 'kare') return `${translate(lang, 'announce.kare')} ${line.rank}`;
  if ((line.length ?? 0) >= 5) return translate(lang, 'announce.quinte');
  if (line.length === 4) return translate(lang, 'announce.quarte');
  return translate(lang, 'announce.tierce');
}

function premiumDetail(line: PremiumLine): string {
  if (line.kind === 'sequence') return `${line.topRank ?? ''}${line.suit ? SUIT_GLYPH[line.suit] : ''}`;
  if (line.kind === 'belot') return line.seat === undefined ? '' : '';
  return '';
}

function TeamColumn({
  team,
  ourTeam,
  result,
  lang,
  name,
}: {
  team: 0 | 1;
  ourTeam: Team;
  result: DealResult;
  lang: Lang;
  name: string;
}) {
  const tally = result.tallies[team];
  const isDeclarer = team === result.declarerTeam;
  const label =
    team === ourTeam ? name || translate(lang, 'score.us') : translate(lang, 'score.them');
  const premiums = tally.lines.filter((l) => l.kind !== 'last10' && l.kind !== 'capot');
  const last = tally.lines.find((l) => l.kind === 'last10');
  const capot = tally.lines.find((l) => l.kind === 'capot');

  return (
    <div className={`result-team ${isDeclarer ? 'is-declarer' : ''}`}>
      <div className="result-team-head">
        <span className="result-team-name">{label}</span>
        {isDeclarer && <span className="result-team-role">{translate(lang, 'result.declarer')}</span>}
        <span className={`result-team-score ${team === result.dealWinner ? 'is-win' : ''}`}>
          +{tally.rounded + (result.hangingPaidTo === team ? result.hangingIn : 0)}
        </span>
      </div>
      <div className="result-line">
        <span>{translate(lang, 'result.cards')}</span>
        <b>{tally.cardPoints * (result.contract === 'NT' ? 2 : 1)}</b>
      </div>
      {premiums.map((line, index) => (
        <div className="result-line" key={`p-${index}`}>
          <span>
            {premiumLabel(line, lang)} {premiumDetail(line) && <em>{premiumDetail(line)}</em>}
          </span>
          <b>+{line.points}</b>
        </div>
      ))}
      {last && (
        <div className="result-line">
          <span>{translate(lang, 'announce.last10')}</span>
          <b>+{result.contract === 'NT' ? 20 : 10}</b>
        </div>
      )}
      {capot && (
        <div className="result-line">
          <span>{translate(lang, 'announce.capot')}</span>
          <b>+90</b>
        </div>
      )}
      {result.hangingPaidTo === team && result.hangingIn > 0 && (
        <div className="result-line is-hanging">
          <span>{translate(lang, 'result.hangingAdded')}</span>
          <b>+{result.hangingIn}</b>
        </div>
      )}
      <div className="result-line is-total">
        <span>{translate(lang, 'result.total')}</span>
        <b>{tally.raw}</b>
      </div>
      <div className="result-line is-awarded">
        <span>{translate(lang, 'result.rounded')}</span>
        <b>{tally.rounded}</b>
      </div>
    </div>
  );
}

export function DealSummary({
  game,
  claimName,
  lang,
  name,
  onNext,
  ourTeam = 0,
  canNext = true,
}: {
  game: { state: GameState };
  claimName?: string;
  lang: Lang;
  name: string;
  onNext: () => void;
  ourTeam?: Team;
  canNext?: boolean;
}) {
  const state = game.state;
  const deal = state.deal;
  const result = deal?.result;
  const isLast = state.winner !== null;

  if (deal?.passedOut) {
    return (
      <div className="overlay">
        <div className="modal summary-modal">
          <div className="modal-head">
            <h2>{translate(lang, 'result.title')}</h2>
            <span className="badge badge-neutral">{translate(lang, 'result.passed')}</span>
          </div>
          <p className="summary-note">{translate(lang, 'result.passedBody')}</p>
          <button className="primary-button" onClick={onNext} disabled={!canNext}>
            {canNext ? translate(lang, 'result.next') : translate(lang, 'result.waitingHost')}
          </button>
        </div>
      </div>
    );
  }

  if (!result) return null;
  const outcomeClass =
    result.outcome === 'made' ? 'is-made' : result.outcome === 'failed' ? 'is-failed' : 'is-hanging';
  const outcomeText =
    result.outcome === 'made'
      ? translate(lang, 'result.made')
      : result.outcome === 'failed'
        ? translate(lang, 'result.failed')
        : translate(lang, 'result.hanging');

  return (
    <div className="overlay">
      <div className="modal summary-modal">
        <div className="modal-head">
          <div>
            <h2>{translate(lang, 'result.title')}</h2>
            <p className="summary-sub">
              {translate(lang, 'result.deal')} #{state.dealNumber} ·{' '}
              <span className={`contract-${contractColor(result.contract)}`}>
                {contractName(result.contract, lang)}
                {result.contract !== 'NT' && result.contract !== 'AT' && ` ${SUIT_GLYPH[result.contract]}`}
              </span>
              {result.contra > 0 && (
                <span className="contra-inline">
                  {' '}
                  ×{result.contra === 1 ? 2 : 4}
                </span>
              )}
            </p>
          </div>
          <span className={`badge ${outcomeClass}`}>{outcomeText}</span>
        </div>

        {deal.claim && <p className="claim-summary">
          <b>{claimName}</b> · {translate(lang, 'claim.summary')} {deal.claim.count}
        </p>}
        <div className="summary-teams">
          <TeamColumn team={0} ourTeam={ourTeam} result={result} lang={lang} name={name} />
          <TeamColumn team={1} ourTeam={ourTeam} result={result} lang={lang} name={name} />
        </div>

        {result.hangingOut > 0 && (
          <div className="hanging-note">
            {translate(lang, 'result.hangingNew')}: <b>+{result.hangingOut}</b>
          </div>
        )}
        {state.extraDeal && (
          <div className="hanging-note capot-note">{translate(lang, 'result.capoExtra')}</div>
        )}

        <div className="summary-scores">
          <span>
            {translate(lang, 'score.us')} <b>{state.scores[ourTeam]}</b>
          </span>
          <span className="summary-divider">—</span>
          <span>
            {translate(lang, 'score.them')} <b>{state.scores[ourTeam === 0 ? 1 : 0]}</b>
          </span>
        </div>

        <button className="primary-button" onClick={onNext} disabled={!canNext}>
          {!canNext
            ? translate(lang, 'result.waitingHost')
            : isLast
              ? translate(lang, 'result.showFinal')
              : translate(lang, 'result.next')}
        </button>
      </div>
    </div>
  );
}

export function GameOver({
  state,
  lang,
  name,
  onRestart,
  onMenu,
  ourTeam = 0,
  canRestart = true,
}: {
  state: GameState;
  lang: Lang;
  name: string;
  onRestart: () => void;
  onMenu: () => void;
  ourTeam?: Team;
  canRestart?: boolean;
}) {
  const won = state.winner === ourTeam;
  const oppTeam = ourTeam === 0 ? 1 : 0;
  return (
    <div className="overlay gameover-overlay">
      <div className={`modal gameover-modal ${won ? 'is-win' : 'is-lose'}`}>
        <div className="gameover-crest">{won ? '♛' : '♞'}</div>
        <h2>{won ? translate(lang, 'gameover.win') : translate(lang, 'gameover.lose')}</h2>
        <p className="gameover-sub">
          {name || translate(lang, 'score.us')} {state.scores[ourTeam]} : {state.scores[oppTeam]}{' '}
          {translate(lang, 'score.them')}
        </p>
        <div className="gameover-stats">
          <span>
            {translate(lang, 'gameover.deals')}: <b>{state.history.length}</b>
          </span>
          <span>
            {translate(lang, 'gameover.final')}:{' '}
            <b>{Math.max(state.scores[0], state.scores[1])}</b>
          </span>
        </div>
        <button className="primary-button" onClick={onRestart} disabled={!canRestart}>
          {canRestart ? translate(lang, 'gameover.newGame') : translate(lang, 'result.waitingHost')}
        </button>
        <button className="secondary-button" onClick={onMenu}>{translate(lang, 'btn.menu')}</button>
      </div>
    </div>
  );
}

/**
 * Прозорец за ръчно обявяване на анонси преди първата карта на играча.
 * Показва всички възможни комбинации и белоти; конфликтните комбинации
 * (споделена карта между каре и поредица) не могат да са избрани заедно.
 */
function bestSelection(options: { combos: Combo[]; belots: Suit[] }): {
  combos: Combo[];
  belots: Suit[];
} {
  const sorted = [...options.combos].sort((a, b) => b.points - a.points);
  const picked: Combo[] = [];
  for (const combo of sorted) {
    if (picked.some((other) => combosConflict(other, combo))) continue;
    picked.push(combo);
  }
  return { combos: picked, belots: [...options.belots] };
}

export function DeclarationModal({
  game,
  lang,
  onConfirm,
  onClose,
  humanSeat = HUMAN_SEAT,
}: {
  game: {
    state: GameState;
    announcementOptions(seat: Seat): { combos: Combo[]; belots: Suit[] };
  };
  lang: Lang;
  onConfirm: (combos: Combo[], belots: Suit[]) => void;
  onClose: () => void;
  humanSeat?: Seat;
}) {
  const deal = game.state.deal!;
  const options = game.announcementOptions(humanSeat);
  const existing = deal.declarations[humanSeat];

  const [selected, setSelected] = useState<Set<string>>(() => {
    if (existing?.decided) return new Set(existing.combos.map(comboKey));
    return new Set(bestSelection(options).combos.map(comboKey));
  });

  const [belots, setBelots] = useState<Set<Suit>>(() => {
    if (existing?.decided) {
      return new Set(
        options.belots.filter((suit) => !deal.lostBelots.includes(`${humanSeat}:${suit}`)),
      );
    }
    return new Set(options.belots);
  });

  const toggleCombo = (combo: Combo) => {
    playSound('click');
    setSelected((previous) => {
      const next = new Set(previous);
      const key = comboKey(combo);
      if (next.has(key)) {
        next.delete(key);
        return next;
      }
      for (const other of options.combos) {
        const otherKey = comboKey(other);
        if (otherKey !== key && next.has(otherKey) && combosConflict(other, combo)) {
          next.delete(otherKey);
        }
      }
      next.add(key);
      return next;
    });
  };

  const toggleBelot = (suit: Suit) => {
    playSound('click');
    setBelots((previous) => {
      const next = new Set(previous);
      if (next.has(suit)) next.delete(suit);
      else next.add(suit);
      return next;
    });
  };

  const applyBest = () => {
    const best = bestSelection(options);
    setSelected(new Set(best.combos.map(comboKey)));
    setBelots(new Set(best.belots));
    playSound('click');
  };

  const applyBelotsOnly = () => {
    setSelected(new Set());
    setBelots(new Set(options.belots));
    playSound('click');
  };

  const clearAll = () => {
    setSelected(new Set());
    setBelots(new Set());
    playSound('click');
  };

  const pickedCombos = options.combos.filter((combo) => selected.has(comboKey(combo)));
  const pickedBelots = options.belots.filter((suit) => belots.has(suit));
  const total = pickedCombos.reduce((sum, combo) => sum + combo.points, 0) + pickedBelots.length * 20;

  const confirm = () => {
    playSound(total > 0 ? 'chime' : 'click');
    onConfirm(pickedCombos, pickedBelots);
  };
  const skipAll = () => {
    playSound('click');
    onConfirm([], []);
  };

  return (
    <div className="overlay declaration-overlay">
      <div className="modal declaration-modal">
        <div className="modal-head">
          <div>
            <h2>{translate(lang, 'announce.title')}</h2>
            <p className="declare-sub">{translate(lang, 'announce.subtitle')}</p>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="close">
            ✕
          </button>
        </div>

        <div className="declare-tools">
          <button type="button" className="declare-tool" onClick={applyBest}>
            ★ {translate(lang, 'announce.best')}
          </button>
          {options.belots.length > 0 && (
            <button type="button" className="declare-tool" onClick={applyBelotsOnly}>
              {translate(lang, 'announce.onlyBelots')}
            </button>
          )}
          <button type="button" className="declare-tool is-quiet" onClick={clearAll}>
            {translate(lang, 'announce.clear')}
          </button>
        </div>

        {options.combos.length > 0 && (
          <section className="declare-section">
            <h3>{translate(lang, 'announce.combos')}</h3>
            <div className="declare-grid">
              {options.combos.map((combo) => {
                const key = comboKey(combo);
                const active = selected.has(key);
                const conflict =
                  !active &&
                  pickedCombos.some((other) => combosConflict(other, combo));
                return (
                  <button
                    key={key}
                    type="button"
                    className={`declare-option combo-${combo.kind} ${active ? 'is-selected' : ''} ${conflict ? 'is-conflict' : ''}`}
                    aria-pressed={active}
                    onClick={() => toggleCombo(combo)}
                  >
                    <span className="declare-cards" aria-hidden="true">
                      {combo.cards.map((card) => (
                        <Card key={`${card.rank}${card.suit}`} card={card} size="mini" />
                      ))}
                    </span>
                    <span className="declare-option-main">
                      <b>{comboName(combo, lang)}</b>
                      <em>{comboCardsLabel(combo)}</em>
                    </span>
                    <span className="declare-option-points">+{combo.points}</span>
                    <span className="declare-option-check">{active ? '✓' : conflict ? '×' : ''}</span>
                  </button>
                );
              })}
            </div>
            <p className="declare-hint">{translate(lang, 'announce.conflictHint')}</p>
          </section>
        )}

        {options.belots.length > 0 && (
          <section className="declare-section">
            <h3>{translate(lang, 'announce.belots')}</h3>
            <div className="declare-belots">
              {options.belots.map((suit) => {
                const active = belots.has(suit);
                return (
                  <button
                    key={suit}
                    type="button"
                    className={`declare-option declare-belot ${active ? 'is-selected' : ''}`}
                    aria-pressed={active}
                    onClick={() => toggleBelot(suit)}
                  >
                    <span className="declare-cards" aria-hidden="true">
                      <Card card={{ suit, rank: 'K' }} size="mini" />
                      <Card card={{ suit, rank: 'Q' }} size="mini" />
                    </span>
                    <span className="declare-option-main">
                      <b>
                        {translate(lang, 'announce.belot')} {SUIT_GLYPH[suit]}
                      </b>
                      <em>K + Q</em>
                    </span>
                    <span className="declare-option-points">+20</span>
                    <span className="declare-option-check">{active ? '✓' : ''}</span>
                  </button>
                );
              })}
            </div>
            <p className="declare-hint">{translate(lang, 'announce.belotHint')}</p>
          </section>
        )}

        <div className="declare-summary">
          <span>
            {translate(lang, 'announce.selected')}:{' '}
            <b>
              {pickedCombos.length + pickedBelots.length > 0
                ? pickedCombos
                    .map((combo) => comboName(combo, lang))
                    .concat(
                      pickedBelots.map(
                        (suit) => `${translate(lang, 'announce.belot')} ${SUIT_GLYPH[suit]}`,
                      ),
                    )
                    .join(', ')
                : translate(lang, 'announce.noneSelected')}
            </b>
          </span>
          <span className="declare-total">
            {translate(lang, 'announce.total')}:{' '}
            <b key={total} className="declare-total-value">
              {total}
            </b>
          </span>
        </div>

        <div className="declare-actions">
          <button type="button" className="secondary-button" onClick={skipAll}>
            {translate(lang, 'announce.skipAll')}
          </button>
          <button type="button" className="primary-button" onClick={confirm}>
            {translate(lang, 'announce.confirm')}
          </button>
        </div>
      </div>
    </div>
  );
}
