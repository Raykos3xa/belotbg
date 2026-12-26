import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { comboKey } from './engine/announcements';
import { teamOf } from './engine/cards';
import { claimLine } from './engine/claim';
import { scorecard } from './online/account';
import { saveGuestGame } from './ui/guestHistory';
import type { BidAction, Card, Combo, ContractKind, Seat, Suit, Team } from './engine/types';
import type { OnlineErrorCode } from './online/protocol';
import { makeOnlineView, needsDeclaration, type GameView } from './online/view';
import { SUIT_GLYPH } from './ui/Card';
import { LobbyScreen } from './ui/Lobby';
import {
  DeclarationModal,
  ClaimModal,
  DealSummary,
  GameOver,
  RulesModal,
  SettingsModal,
  StartScreen,
} from './ui/Modals';
import { useAccount } from './ui/useAccount';
import { useLocalStorage } from './ui/useLocalStorage';
import { Scoreboard } from './ui/Scoreboard';
import { Table, type SeatCallout } from './ui/Table';
import { comboDetail, comboName, contractColor, contractName, seatKey } from './ui/format';
import { translate, type Lang } from './ui/i18n';
import { setMuted, play as playSound } from './ui/sfx';
import { HUMAN_SEAT, useBelot, type AppSettings } from './ui/useBelot';
import { useOnlineRoom, type OnlineError } from './ui/useOnlineRoom';
import './ui/app.css';

const DEFAULT_SETTINGS: AppSettings = {
  lang: 'bg',
  sound: true,
  speed: 'normal',
  difficulty: 'normal',
  name: '',
};

function useStageScale(baseWidth: number, baseHeight: number): number {
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const update = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      const raw = Math.min(width / baseWidth, height / baseHeight);
      setScale(Math.max(0.42, Math.min(raw, 1.65)));
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [baseWidth, baseHeight]);
  return scale;
}

type Mode = 'start' | 'local' | 'online';
type ActiveCalls = Partial<Record<Seat, SeatCallout & { expiresAt: number }>>;

export default function App() {
  const [settings, setSettings] = useLocalStorage<AppSettings>('belot.settings.v1', DEFAULT_SETTINGS);
  const [mode, setMode] = useState<Mode>('start');
  const [showRules, setShowRules] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [declOpen, setDeclOpen] = useState(false);
  const [toast, setToast] = useState<{ id: number; text: string; tone?: string } | null>(null);
  const [callouts, setCallouts] = useState<ActiveCalls>({});
  const calloutSeq = useRef(0);
  const language = settings.lang;
  const t = useCallback((key: string) => translate(language, key), [language]);

  const showToast = useCallback((text: string, tone?: string) => {
    setToast({ id: Date.now() + Math.random(), text, tone });
  }, []);

  const account = useAccount();
  const online = useOnlineRoom(account.token);
  const paused = mode !== 'local' || showRules || showSettings || declOpen;
  const local = useBelot(settings, paused);
  const scale = useStageScale(1440, 900);

  useEffect(() => {
    setMuted(!settings.sound);
  }, [settings.sound]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), toast.tone === 'announce' ? 3000 : 2200);
    return () => window.clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    const calls = Object.values(callouts);
    if (!calls.length) return;
    const nextExpiry = Math.min(...calls.map((call) => call.expiresAt));
    const id = window.setTimeout(() => {
      const now = Date.now();
      setCallouts((current) => Object.fromEntries(
        Object.entries(current).filter(([, call]) => call.expiresAt > now),
      ));
    }, nextExpiry - Date.now());
    return () => window.clearTimeout(id);
  }, [callouts]);

  // ---------- онлайн състояние ----------
  const onlineSession = online.session;
  const onlineError: OnlineError | null = online.error;

  useEffect(() => {
    if (onlineSession) {
      setMode((previous) => (previous === 'online' ? previous : 'online'));
    } else if (mode === 'online') {
      setMode('start');
      setDeclOpen(false);
      setShowRules(false);
      setShowSettings(false);
    }
  }, [onlineSession, mode]);

  useEffect(() => {
    if (!onlineError) return;
    if (mode === 'online' && onlineSession) {
      showToast(t(`online.error.${onlineError.code}`), 'error');
    }
  }, [onlineError, mode, onlineSession, t, showToast]);

  const onlineGameState =
    onlineSession?.status === 'playing' && onlineSession.game ? onlineSession.game : null;
  const onlineView = useMemo(
    () => (onlineGameState ? makeOnlineView(onlineGameState) : null),
    [onlineGameState],
  );
  const isOnlineGame = mode === 'online' && !!onlineSession && !!onlineView;
  const activeView: GameView | null =
    isOnlineGame && onlineView
      ? onlineView
      : mode === 'local' && local.game
        ? local.game
        : null;

  const state = activeView?.state ?? null;
  const deal = state?.deal ?? null;
  const phase = state?.phase ?? 'idle';
  const dealNumber = state?.dealNumber ?? 0;
  const contract: ContractKind | null = deal?.contract ?? null;
  const humanSeat: Seat = isOnlineGame && onlineSession ? onlineSession.you.seat : HUMAN_SEAT;
  const humanTeam: Team = teamOf(humanSeat);

  const onlineNames = useMemo(() => {
    if (!onlineSession) return undefined;
    const names: Partial<Record<Seat, string>> = {};
    for (const entry of onlineSession.seats) {
      if (entry) names[entry.seat] = entry.name;
    }
    return names;
  }, [onlineSession]);

  const accountName = account.profile?.displayName ?? '';
  const localName = accountName || settings.name.trim();
  const myName = isOnlineGame
    ? (onlineNames?.[humanSeat] ?? localName)
    : localName;

  const nameForSeat = useCallback(
    (seat: Seat): string => {
      if (isOnlineGame) {
        return (
          onlineNames?.[seat] ??
          (seat === humanSeat ? myName : translate(language, `seat.${seatKey(seat)}`))
        );
      }
      if (seat === humanSeat) return myName || translate(language, 'seat.you');
      return translate(language, `seat.${seatKey(seat)}`);
    },
    [isOnlineGame, onlineNames, humanSeat, myName, language],
  );

  // ---------- звуци и известия при смяна на състоянието ----------
  const prevDeal = useRef(0);
  const prevPhase = useRef<string>('idle');
  const prevOnlineDeal = useRef(0);
  const prevOnlineCards = useRef(0);
  const prevOnlineTricks = useRef(0);
  const onlinePrimed = useRef(false);
  // Кои анонси вече са били показани (за да не се повтарят известията).
  const announcedRef = useRef<{ deal: number; combos: Set<string>; belots: Set<string> }>({
    deal: 0,
    combos: new Set(),
    belots: new Set(),
  });
  const resetAnnounced = useCallback(() => {
    announcedRef.current = { deal: 0, combos: new Set(), belots: new Set() };
    setCallouts({});
    setToast((current) => current?.tone === 'announce' ? null : current);
  }, []);
  const localTick = local.tick;

  useEffect(() => {
    if (!state) {
      prevDeal.current = 0;
      prevPhase.current = 'idle';
      onlinePrimed.current = false;
      resetAnnounced();
      return;
    }
    const currentDeal = state.deal;
    // При влизане/връщане в онлайн игра първото състояние само синхронизира
    // броячите, за да не се преиграват стари известия и звуци.
    if (isOnlineGame && !onlinePrimed.current) {
      onlinePrimed.current = true;
      prevDeal.current = dealNumber;
      prevPhase.current = phase;
      prevOnlineDeal.current = dealNumber;
      prevOnlineCards.current = currentDeal
        ? currentDeal.tricks.length * 4 + currentDeal.current.cards.length
        : 0;
      prevOnlineTricks.current = currentDeal?.tricks.length ?? 0;
      const combos = new Set<string>();
      const belots = new Set<string>();
      if (currentDeal) {
        for (const declaration of currentDeal.declarations) {
          if (!declaration.revealed) continue;
          for (const combo of declaration.combos) {
            combos.add(`${declaration.seat}:${comboKey(combo)}`);
          }
        }
        for (const entry of currentDeal.belots) belots.add(`${entry.seat}:${entry.suit}`);
      }
      announcedRef.current = { deal: dealNumber, combos, belots };
      return;
    }
    if (dealNumber !== prevDeal.current && dealNumber > 0) {
      prevDeal.current = dealNumber;
      showToast(`${t('game.deal')} #${dealNumber}`, 'deal');
      playSound('deal');
    }

    // Когато играч обяви анонси с първата си карта (или валиден белот),
    // показваме известие с името му и какво точно е обявил.
    if (announcedRef.current.deal !== dealNumber) {
      resetAnnounced();
      announcedRef.current.deal = dealNumber;
    }
    // Онлайн играта продължава и зад прозорците. Покажи пропуснатите анонси при затваряне.
    if (currentDeal && !declOpen && !showRules && !showSettings) {
      const fresh = new Map<Seat, { parts: string[]; belot: boolean }>();
      const push = (seat: Seat, text: string, belot = false) => {
        const entry = fresh.get(seat) ?? { parts: [], belot: false };
        entry.parts.push(text);
        entry.belot = entry.belot || belot;
        fresh.set(seat, entry);
      };
      for (const declaration of currentDeal.declarations) {
        if (!declaration.revealed) continue;
        for (const combo of declaration.combos) {
          const key = `${declaration.seat}:${comboKey(combo)}`;
          if (announcedRef.current.combos.has(key)) continue;
          announcedRef.current.combos.add(key);
          push(
            declaration.seat,
            `${comboName(combo, language)} ${comboDetail(combo)} +${combo.points}`,
          );
        }
      }
      for (const entry of currentDeal.belots) {
        const key = `${entry.seat}:${entry.suit}`;
        if (announcedRef.current.belots.has(key)) continue;
        announcedRef.current.belots.add(key);
        push(
          entry.seat,
          `${translate(language, 'announce.belot')} ${SUIT_GLYPH[entry.suit]} +20`,
          true,
        );
      }
      if (fresh.size > 0) {
        const text = [...fresh.entries()]
          .map(
            ([seat, entry]) =>
              `${nameForSeat(seat)} ${translate(language, 'announce.declared')} ${entry.parts.join(', ')}`,
          )
          .join(' · ');
        showToast(text, 'announce');
        playSound('chime');
        const nextCallouts: ActiveCalls = {};
        const expiresAt = Date.now() + 3000;
        for (const [seat, entry] of fresh) {
          calloutSeq.current += 1;
          nextCallouts[seat] = {
            id: calloutSeq.current,
            expiresAt,
            text: entry.parts.join(' · '),
            belot: entry.belot,
          };
        }
        setCallouts((current) => ({ ...current, ...nextCallouts }));
      }
    }

    if (phase === 'dealEnd' && prevPhase.current !== 'dealEnd') {
      const result = state.deal?.result;
      if (result) playSound(result.outcome === 'failed' ? 'lose' : 'win');
    }
    prevPhase.current = phase;

    // Звуци за изиграни карти и взятки в онлайн игра (сървърът не пуска звуци).
    if (isOnlineGame && state.deal) {
      if (dealNumber !== prevOnlineDeal.current) {
        prevOnlineDeal.current = dealNumber;
        prevOnlineCards.current = 0;
        prevOnlineTricks.current = 0;
      }
      const played = state.deal.tricks.length * 4 + state.deal.current.cards.length;
      if (played > prevOnlineCards.current) playSound('card');
      if (state.deal.tricks.length > prevOnlineTricks.current) playSound('trick');
      prevOnlineCards.current = played;
      prevOnlineTricks.current = state.deal.tricks.length;
    }
  }, [
    state,
    dealNumber,
    phase,
    t,
    language,
    showToast,
    isOnlineGame,
    nameForSeat,
    resetAnnounced,
    localTick,
    declOpen,
    showRules,
    showSettings,
  ]);

  const recorded = useRef(false);
  const { recordLocalResult, refresh, ready, profile } = account;
  const gameId = onlineSession?.gameId;
  useEffect(() => {
    if (phase !== 'gameEnd') {
      recorded.current = false;
      return;
    }
    if (!ready || !state || state.winner === null || mode === 'start' || recorded.current) return;
    recorded.current = true;
    const result = {
      won: state.winner === humanTeam,
      teamScore: state.scores[humanTeam],
      opponentScore: state.scores[1 - humanTeam],
      deals: state.history.length,
      scores: scorecard(state.history, humanTeam),
    };
    if (!profile) saveGuestGame({ ...result, gameId, mode, at: new Date().toISOString() });
    else if (mode === 'local') void recordLocalResult(result);
    else void refresh(); // Online results are recorded by the room server.
  }, [mode, phase, state, ready, profile, humanTeam, gameId, recordLocalResult, refresh]);

  const [claimDismissed, setClaimDismissed] = useState(false);
  useEffect(() => { setClaimDismissed(false); }, [dealNumber, gameId, mode]);
  const line = !claimDismissed && state ? claimLine(state, humanSeat) : null;

  // ---------- ръчни анонси ----------
  const myDeclaration = deal?.declarations[humanSeat];
  const needsDecl = needsDeclaration(activeView, humanSeat);

  useEffect(() => {
    if (needsDecl) setDeclOpen(true);
  }, [needsDecl, dealNumber]);

  useEffect(() => {
    if (phase !== 'playing') setDeclOpen(false);
  }, [phase, dealNumber, mode]);

  const handleDeclare = (combos: Combo[], belots: Suit[]) => {
    if (isOnlineGame) online.declare(combos, belots);
    else local.humanDeclare(combos, belots);
    setDeclOpen(false);
  };

  // ---------- ходове ----------
  const handleBid = (action: BidAction) => {
    if (isOnlineGame) {
      online.bid(action);
      playSound('click');
    } else {
      local.humanBid(action);
    }
  };

  const handlePlay = (card: Card, options?: { noBelot?: boolean }) => {
    if (isOnlineGame) online.play(card, options?.noBelot);
    else local.humanPlay(card, options);
  };

  const handleNextDeal = () => {
    if (isOnlineGame) online.nextDeal();
    else local.nextDeal();
    playSound('click');
  };

  const canNextDeal = !isOnlineGame || !!onlineSession?.you.isHost;

  // ---------- навигация ----------
  const beginGame = () => {
    // Ако в sessionStorage е останала онлайн сесия (например предстои
    // автоматично връщане в стая), локалната игра я изоставя изцяло.
    online.leaveRoom();
    local.reset();
    local.start();
    prevDeal.current = 0;
    prevPhase.current = 'idle';
    resetAnnounced();
    setDeclOpen(false);
    setMode('local');
    playSound('click');
  };

  const newLocalGame = () => {
    local.reset();
    setMode('start');
    setDeclOpen(false);
    prevDeal.current = 0;
    prevPhase.current = 'idle';
    resetAnnounced();
  };

  const leaveOnline = () => {
    online.leaveRoom();
    setDeclOpen(false);
    setMode('start');
    prevDeal.current = 0;
    prevPhase.current = 'idle';
    resetAnnounced();
  };

  const handleRestart = () => {
    if (isOnlineGame) online.restart();
    else beginGame();
  };

  const canRestart = !isOnlineGame || !!onlineSession?.you.isHost;

  const handleCreateRoom = () => {
    playSound('click');
    online.createRoom(localName, settings.difficulty);
  };

  const handleJoinRoom = (code: string) => {
    playSound('click');
    online.joinRoom(code, localName);
  };

  // ---------- изгледни данни ----------
  const showGame = mode === 'local' || isOnlineGame;
  const showLobby = mode === 'online' && onlineSession?.status === 'lobby';
  const modalOpen = showRules || showSettings;

  let dealerName = '';
  if (deal) {
    if (isOnlineGame && onlineSession) {
      dealerName = onlineSession.seats[deal.dealer]?.name ?? '';
    } else {
      dealerName = translate(language, `seat.${seatKey(deal.dealer)}`);
    }
  }

  return (
    <div className="app">
      <div className="stage-wrap" hidden={mode === 'start'} style={{ transform: `translate(-50%, -50%) scale(${scale})` }}>
        <header className="topbar">
          <div className="brand">
            <span className="brand-mark">♦</span>
            <div className="brand-text">
              <h1>{t('app.title')}</h1>
              <span>{t('app.subtitle')}</span>
            </div>
          </div>

          {showGame && state && (
            <div className="topbar-center">
              {isOnlineGame && onlineSession && (
                <span className="info-chip is-room">
                  {t('online.room')} <b>{onlineSession.code}</b>
                </span>
              )}
              <span className="info-chip">
                {t('game.deal')} <b>#{state.dealNumber}</b>
              </span>
              <span className="info-chip is-muted">
                {dealerName} {t('game.dealer')}
              </span>
              {contract && (
                <span className={`trump-chip contract-${contractColor(contract)}`}>
                  <em>{contract === 'NT' ? 'NT' : contract === 'AT' ? 'AT' : SUIT_GLYPH[contract]}</em>
                  {contractName(contract, language)}
                  {state.deal?.contra ? (
                    <b className="trump-chip-double">×{state.deal.contra === 1 ? 2 : 4}</b>
                  ) : null}
                </span>
              )}
              {state.deal && state.deal.tricks.length > 0 && (
                <span className="info-chip is-muted">
                  {t('game.tricks')} <b>{state.deal.tricks.length}/8</b>
                </span>
              )}
            </div>
          )}

          <div className="topbar-right">
            {showGame && state && (
              <Scoreboard state={state} lang={language} name={myName} ourTeam={humanTeam} />
            )}
            <div className="top-actions">
              <button className="icon-button" title={t('btn.rules')} onClick={() => setShowRules(true)}>
                ?
              </button>
              <button
                className="icon-button"
                title={t('btn.settings')}
                onClick={() => setShowSettings(true)}
              >
                ⚙
              </button>
              {mode === 'local' && (
                <button className="icon-button" title={t('btn.newGame')} onClick={newLocalGame}>
                  ⟳
                </button>
              )}
              {mode === 'online' && (
                <button className="icon-button" title={t('online.leave')} onClick={leaveOnline}>
                  ⟳
                </button>
              )}
            </div>
          </div>
        </header>

        <main className="table-area">
          {showGame && activeView && state && (
            <Table
              game={activeView}
              lang={language}
              playerName={myName}
              humanSeat={humanSeat}
              playerNames={isOnlineGame ? onlineNames : undefined}
              callouts={callouts}
              onBid={handleBid}
              onPlay={handlePlay}
              onAnnounce={() => setDeclOpen(true)}
            />
          )}
        </main>

        {toast && (
          <div key={toast.id} className={`toast toast-${toast.tone ?? 'info'}`}>
            {toast.text}
          </div>
        )}

        {mode === 'online' && online.reconnecting && (
          <div className="reconnect-banner">{t('online.reconnecting')}</div>
        )}
      </div>

      {mode === 'start' && (
        <StartScreen
          lang={language}
          name={settings.name}
          difficulty={settings.difficulty}
          onName={(name) => setSettings({ ...settings, name })}
          onDifficulty={(difficulty) => setSettings({ ...settings, difficulty })}
          onStart={beginGame}
          onRules={() => setShowRules(true)}
          onSettings={() => setShowSettings(true)}
          onLang={(lang: Lang) => setSettings({ ...settings, lang })}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onlineBusy={online.busy}
          token={account.token}
          onlineError={(onlineError?.code as OnlineErrorCode | undefined) ?? null}
          account={{
            profile: account.profile,
            busy: account.busy,
            error: account.error,
            ready: account.ready,
            onLogin: account.login,
            onRegister: account.register,
            onUpdateProfile: account.updateProfile,
            onChangePassword: account.changePassword,
            onLogout: account.logout,
            onClearError: account.clearError,
          }}
        />
      )}

      {showLobby && onlineSession && (
        <LobbyScreen
          lang={language}
          session={onlineSession}
          onSwitchTeam={online.switchTeam}
          onStart={() => {
            playSound('click');
            online.startGame();
          }}
          onLeave={leaveOnline}
        />
      )}

      {line && deal && !modalOpen && !declOpen && (
        <ClaimModal
          lang={language}
          cards={line}
          onClose={() => setClaimDismissed(true)}
          onClaim={() => {
            if (isOnlineGame) online.claim(dealNumber, deal.tricks.length);
            else local.claim();
          }}
        />
      )}

      {showGame && activeView && state && phase === 'dealEnd' && !modalOpen && (
        <DealSummary
          game={activeView}
          claimName={deal?.claim && nameForSeat(deal.claim.seat)}
          lang={language}
          name={myName}
          onNext={handleNextDeal}
          ourTeam={humanTeam}
          canNext={canNextDeal}
        />
      )}

      {showGame && state && phase === 'gameEnd' && !modalOpen && (
        <GameOver
          state={state}
          lang={language}
          name={myName}
          onRestart={handleRestart}
          onMenu={isOnlineGame ? leaveOnline : newLocalGame}
          ourTeam={humanTeam}
          canRestart={canRestart}
        />
      )}

      {declOpen &&
        activeView &&
        state &&
        phase === 'playing' &&
        deal &&
        myDeclaration &&
        !myDeclaration.revealed && (
          <DeclarationModal
            game={activeView}
            lang={language}
            humanSeat={humanSeat}
            onConfirm={handleDeclare}
            onClose={() => setDeclOpen(false)}
          />
        )}

      {showRules && <RulesModal lang={language} onClose={() => setShowRules(false)} />}
      {showSettings && (
        <SettingsModal
          lang={language}
          settings={settings}
          onChange={(patch) => setSettings({ ...settings, ...patch })}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
