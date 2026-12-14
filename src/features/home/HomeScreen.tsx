import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { useGameSession, type Game, type LobbyPlayer, type RoleCounts } from '../../hooks/useGameSession';
import { primeGameAudio } from '../game-master/useGameAudio';

const GameMasterDashboard = lazy(() => import('../game-master/GameMasterDashboard'));
const PlayerGameScreen = lazy(() => import('../player-game/PlayerGameScreen'));

type Tab = 'join' | 'host';

const AMBIGUOUS_CODE = /[^A-HJ-NP-Z]/g;
const INITIAL_ROLES: RoleCounts = {
  werewolf: 1,
  seer: 0,
  witch: 0,
  hunter: 0,
  cupid: 0,
  savior: 0,
  wild_child: 0,
  raven: 0,
};

const ROLE_LABELS: Array<{ key: keyof RoleCounts; label: string; max: number }> = [
  { key: 'werewolf', label: 'Loups-Garous', max: 5 },
  { key: 'seer', label: 'Voyante', max: 1 },
  { key: 'witch', label: 'Sorcière', max: 1 },
  { key: 'hunter', label: 'Chasseur', max: 1 },
  { key: 'cupid', label: 'Cupidon', max: 1 },
  { key: 'savior', label: 'Salvateur', max: 1 },
  { key: 'wild_child', label: 'Enfant Sauvage', max: 1 },
  { key: 'raven', label: 'Corbeau', max: 1 },
];

export default function HomeScreen() {
  const session = useGameSession();
  const urlCode = useMemo(() => normalizeCode(new URLSearchParams(window.location.search).get('code') ?? ''), []);
  const [tab, setTab] = useState<Tab>('join');
  const [name, setName] = useState('');
  const [code, setCode] = useState(urlCode);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (urlCode && session.screen === 'home') nameRef.current?.focus();
  }, [session.screen, urlCode]);

  async function submitJoin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim() || code.length !== 4) return;
    try {
      await session.joinGame(name, code);
    } catch {
      // L'erreur traduite est affichée dans le composant via le hook.
    }
  }

  async function submitCreate() {
    try {
      await session.createGame();
    } catch {
      // L'erreur traduite est affichée dans le composant via le hook.
    }
  }

  if (session.screen === 'restoring') return <LoadingScreen />;

  if (session.screen === 'lobby' && session.game) {
    return (
      <PageShell>
        <LeaveButton onLeave={session.leaveGame} />
        {session.session?.isMaster ? (
          <HostLobby
            game={session.game}
            players={session.players}
            busy={session.isBusy}
            error={session.error}
            onRemove={session.removePlayer}
            onStart={session.startGame}
          />
        ) : (
          <PlayerLobby game={session.game} players={session.players} error={session.error} />
        )}
      </PageShell>
    );
  }

  if (session.screen === 'game' && session.game) {
    if (session.session?.isMaster) {
      return (
        <Suspense fallback={<LoadingScreen />}>
          <GameMasterDashboard game={session.game} onLeave={session.leaveGame} />
        </Suspense>
      );
    }
    if (session.session?.playerId) {
      return (
        <Suspense fallback={<LoadingScreen />}>
          <PlayerGameScreen game={session.game} playerId={session.session.playerId} onLeave={session.leaveGame} />
        </Suspense>
      );
    }
    return (
      <PageShell>
        <LeaveButton onLeave={session.leaveGame} />
        <main className="mx-auto flex min-h-[100dvh] w-full max-w-lg flex-col items-center justify-center px-5 py-20 text-center">
          <span className="mb-6 text-7xl" aria-hidden>🌙</span>
          <p className="eyebrow">Session reconnectée</p>
          <h1 className="mt-3 text-3xl font-black tracking-tight text-white">La partie est en cours</h1>
          <p className="mt-4 max-w-sm leading-relaxed text-mist">
            Phase actuelle : <strong className="text-white">{phaseLabel(session.game)}</strong>
            {' — gardez cet écran ouvert.'}
          </p>
          {session.error && <ErrorMessage message={session.error} />}
        </main>
      </PageShell>
    );
  }

  return (
    <PageShell>
      <main className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col px-5 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(2.5rem,env(safe-area-inset-top))]">
        <Brand />

        <div className="mt-9 grid grid-cols-2 gap-2 rounded-2xl border border-white/10 bg-white/[0.035] p-1.5" role="tablist" aria-label="Mode de connexion">
          <TabButton active={tab === 'join'} onClick={() => setTab('join')} id="join-tab">
            Rejoindre
          </TabButton>
          <TabButton active={tab === 'host'} onClick={() => setTab('host')} id="host-tab">
            Créer (MJ)
          </TabButton>
        </div>

        {tab === 'join' ? (
          <section className="mt-7" role="tabpanel" aria-labelledby="join-tab">
            <div className="mb-7">
              <h1 className="text-3xl font-black tracking-tight text-white">Entrez dans le village</h1>
              <p className="mt-2 text-sm leading-relaxed text-mist">Un prénom, quatre lettres, et votre siège vous attend.</p>
            </div>

            <form onSubmit={submitJoin} className="space-y-5">
              <label className="block">
                <span className="field-label">Ton Prénom</span>
                <input
                  ref={nameRef}
                  value={name}
                  onChange={(event) => setName(event.target.value.slice(0, 15))}
                  maxLength={15}
                  required
                  autoComplete="given-name"
                  enterKeyHint="next"
                  placeholder="Ex. Camille"
                  autoFocus={Boolean(urlCode)}
                  className="field mt-2"
                />
              </label>

              <label className="block">
                <span className="field-label">Code de la partie</span>
                <input
                  value={code}
                  onChange={(event) => setCode(normalizeCode(event.target.value))}
                  minLength={4}
                  maxLength={4}
                  required
                  inputMode="text"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="go"
                  aria-describedby="code-help"
                  placeholder="ABCD"
                  className="field mt-2 text-center font-mono text-3xl font-black tracking-[0.35em] uppercase"
                />
                <span id="code-help" className="mt-2 block text-xs text-mist">Les lettres O, I et L sont exclues.</span>
              </label>

              {session.error && <ErrorMessage message={session.error} />}

              <button
                type="submit"
                disabled={session.isBusy || !name.trim() || code.length !== 4}
                className="primary-button"
              >
                {session.isBusy ? <Spinner /> : 'Rejoindre la partie'}
              </button>
            </form>
          </section>
        ) : (
          <section className="mt-7" role="tabpanel" aria-labelledby="host-tab">
            <HostIntro />
            {session.error && <ErrorMessage message={session.error} />}
            <button type="button" onClick={submitCreate} disabled={session.isBusy} className="primary-button mt-7">
              {session.isBusy ? <Spinner /> : 'Créer une partie (MJ)'}
            </button>
          </section>
        )}

        <p className="mt-auto pt-10 text-center text-xs leading-relaxed text-white/35">
          Aucun compte. Votre session reste sur cet appareil.
        </p>
      </main>
    </PageShell>
  );
}

function HostLobby({
  game,
  players,
  busy,
  error,
  onRemove,
  onStart,
}: {
  game: Game;
  players: LobbyPlayer[];
  busy: boolean;
  error: string | null;
  onRemove: (id: string) => Promise<void>;
  onStart: (roles: RoleCounts) => Promise<void>;
}) {
  const [roles, setRoles] = useState<RoleCounts>(INITIAL_ROLES);
  const [removing, setRemoving] = useState<string | null>(null);
  const totalSpecial = Object.values(roles).reduce((sum, count) => sum + count, 0);
  const canStart = players.length >= 4 && players.length <= 20 && totalSpecial <= players.length;
  const joinUrl = buildJoinUrl(game.code);

  async function removePlayer(id: string) {
    setRemoving(id);
    try {
      await onRemove(id);
    } finally {
      setRemoving(null);
    }
  }

  return (
    <main className="mx-auto min-h-[100dvh] w-full max-w-3xl px-4 pb-28 pt-[max(4.5rem,env(safe-area-inset-top))] md:px-6">
      <div className="text-center">
        <p className="eyebrow">Salle du Maître du Jeu</p>
        <h1 className="mt-3 text-5xl font-black tracking-[0.28em] text-white md:text-6xl">{game.code}</h1>
      </div>

      <section className="mt-7 grid items-center gap-5 rounded-3xl border border-white/10 bg-panel/90 p-5 sm:grid-cols-[auto_1fr]">
        <div className="mx-auto rounded-2xl bg-white p-3 shadow-glow">
          <QRCodeSVG value={joinUrl} size={176} level="M" includeMargin={false} bgColor="#ffffff" fgColor="#080a0f" />
        </div>
        <div>
          <h2 className="text-lg font-bold text-white">Scannez pour rejoindre</h2>
          <p className="mt-2 break-all text-sm leading-relaxed text-mist">{joinUrl}</p>
          <p className="mt-3 text-sm text-white/60">Ou saisissez le code à quatre lettres sur la page d’accueil.</p>
        </div>
      </section>

      {error && <ErrorMessage message={error} />}

      <section className="mt-6">
        <div className="mb-3 flex items-end justify-between">
          <div>
            <p className="eyebrow">Autour de la table</p>
            <h2 className="mt-1 text-xl font-black text-white">Joueurs</h2>
          </div>
          <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-sm font-bold text-white">
            {players.length} / 20 joueurs
          </span>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          {players.map((player) => (
            <PlayerRow key={player.id} player={player} removing={removing === player.id} onRemove={() => removePlayer(player.id)} />
          ))}
          {players.length === 0 && (
            <div className="col-span-full rounded-2xl border border-dashed border-white/15 p-8 text-center text-sm text-mist">
              Les premiers joueurs apparaîtront ici en temps réel.
            </div>
          )}
        </div>
      </section>

      <section className="mt-7 rounded-3xl border border-white/10 bg-panel/90 p-4 sm:p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <p className="eyebrow">Distribution</p>
            <h2 className="mt-1 text-xl font-black text-white">Répartition des rôles</h2>
          </div>
          <span className="text-xs text-mist">{players.length - totalSpecial} villageois</span>
        </div>

        <div className="divide-y divide-white/10">
          {ROLE_LABELS.map(({ key, label, max }) => (
            <RoleStepper
              key={key}
              label={label}
              value={roles[key]}
              min={key === 'werewolf' ? 1 : 0}
              max={max}
              disabled={busy}
              onMinus={() => setRoles((value) => ({ ...value, [key]: Math.max(key === 'werewolf' ? 1 : 0, value[key] - 1) }))}
              onPlus={() => setRoles((value) => ({ ...value, [key]: Math.min(max, value[key] + 1) }))}
            />
          ))}
        </div>
        {!canStart && players.length < 4 && (
          <p className="mt-4 text-sm text-amber-300">Il manque encore {4 - players.length} joueur(s) pour démarrer.</p>
        )}
        {!canStart && totalSpecial > players.length && (
          <p className="mt-4 text-sm text-amber-300">Réduisez le nombre de rôles spéciaux.</p>
        )}
      </section>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-white/10 bg-ink/90 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-xl">
        <button
          type="button"
          disabled={!canStart || busy}
          onClick={async () => {
            await primeGameAudio();
            await onStart(roles);
          }}
          className="primary-button mx-auto max-w-md"
        >
          {busy ? <Spinner /> : 'Lancer la partie'}
        </button>
      </div>
    </main>
  );
}

function PlayerLobby({ game, players, error }: { game: Game; players: LobbyPlayer[]; error: string | null }) {
  return (
    <main className="mx-auto flex min-h-[100dvh] w-full max-w-lg flex-col items-center justify-center px-5 py-20 text-center">
      <span className="pulse-dot mb-7" aria-hidden />
      <p className="eyebrow">Vous êtes dans la partie</p>
      <h1 className="mt-3 text-6xl font-black tracking-[0.25em] text-white">{game.code}</h1>
      <p className="mt-6 text-lg font-semibold text-white">{players.length} / 20 joueurs ont rejoint</p>
      <p className="mt-2 max-w-xs text-sm leading-relaxed text-mist">Le Maître du Jeu distribue les cartes. Gardez votre téléphone avec vous.</p>
      {error && <ErrorMessage message={error} />}
      <ul className="mt-7 flex flex-wrap justify-center gap-2">
        {players.map((player) => (
          <li key={player.id} className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-sm text-white/75">
            {player.name}
          </li>
        ))}
      </ul>
    </main>
  );
}

function PlayerRow({ player, removing, onRemove }: { player: LobbyPlayer; removing: boolean; onRemove: () => void }) {
  return (
    <div className="flex min-h-16 items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.035] px-3 py-2.5">
      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${player.is_connected ? 'bg-emerald-400' : 'bg-white/20'}`} />
      <span className="w-7 shrink-0 text-xs font-bold tabular-nums text-white/35">{String(player.seat).padStart(2, '0')}</span>
      <span className="min-w-0 flex-1 truncate font-semibold text-white">{player.name}</span>
      <button
        type="button"
        onClick={onRemove}
        disabled={removing}
        aria-label={`Exclure ${player.name}`}
        className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-xl text-white/40 transition hover:bg-red-500/10 hover:text-red-300 disabled:opacity-40"
      >
        {removing ? <Spinner small /> : '×'}
      </button>
    </div>
  );
}

function RoleStepper({
  label,
  value,
  min,
  max,
  disabled,
  onMinus,
  onPlus,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  disabled: boolean;
  onMinus: () => void;
  onPlus: () => void;
}) {
  return (
    <div className="flex items-center py-3">
      <span className="flex-1 font-semibold text-white">{label}</span>
      <div className="flex items-center gap-3">
        <button type="button" className="step-button" disabled={disabled || value <= min} onClick={onMinus} aria-label={`Retirer un ${label}`}>−</button>
        <output className="w-6 text-center text-lg font-black tabular-nums text-white">{value}</output>
        <button type="button" className="step-button" disabled={disabled || value >= max} onClick={onPlus} aria-label={`Ajouter un ${label}`}>+</button>
      </div>
    </div>
  );
}

function Brand() {
  return (
    <header className="text-center">
      <div className="mx-auto grid h-20 w-20 place-items-center rounded-[2rem] border border-ember/25 bg-ember/10 text-5xl shadow-glow" aria-hidden>🐺</div>
      <p className="mt-5 font-mono text-xs font-bold uppercase tracking-[0.4em] text-ember">Wolfy</p>
      <p className="mt-1 text-sm font-medium text-white/50">Le village dort. Les secrets, eux, veillent.</p>
    </header>
  );
}

function HostIntro() {
  return (
    <>
      <div className="mb-7">
        <h1 className="text-3xl font-black tracking-tight text-white">Prenez la parole</h1>
        <p className="mt-2 text-sm leading-relaxed text-mist">Créez une table, invitez jusqu’à 20 joueurs, puis distribuez les rôles.</p>
      </div>
      <div className="space-y-3 rounded-3xl border border-white/10 bg-panel/80 p-5">
        {['Un code privé en 4 lettres', 'Un QR Code à scanner à table', 'Contrôle total sur les phases'].map((item, index) => (
          <div key={item} className="flex items-center gap-3 text-sm text-white/75">
            <span className="grid h-7 w-7 place-items-center rounded-full bg-ember/10 text-xs font-black text-ember">{index + 1}</span>
            {item}
          </div>
        ))}
      </div>
    </>
  );
}

function PageShell({ children }: { children: React.ReactNode }) {
  return <div className="relative min-h-[100dvh] overflow-x-hidden bg-ink text-white"><div className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_50%_-10%,rgba(249,115,22,0.12),transparent_35%)]" />{children}</div>;
}

function TabButton({ active, onClick, id, children }: { active: boolean; onClick: () => void; id: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      id={id}
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`min-h-12 rounded-xl px-3 text-sm font-bold transition ${active ? 'bg-white text-ink shadow-lg' : 'text-white/55 hover:text-white'}`}
    >
      {children}
    </button>
  );
}

function LeaveButton({ onLeave }: { onLeave: () => void }) {
  return (
    <button
      type="button"
      onClick={onLeave}
      className="absolute right-4 top-[max(1rem,env(safe-area-inset-top))] z-30 rounded-full border border-white/10 bg-ink/70 px-3 py-2 text-xs font-semibold text-white/50 backdrop-blur hover:text-white"
    >
      Quitter la partie
    </button>
  );
}

function ErrorMessage({ message }: { message: string }) {
  return <div role="alert" className="mt-5 rounded-2xl border border-red-400/25 bg-red-500/10 px-4 py-3 text-sm leading-relaxed text-red-200">{message}</div>;
}

function Spinner({ small = false }: { small?: boolean }) {
  return <span className={`inline-block animate-spin rounded-full border-2 border-current border-t-transparent ${small ? 'h-4 w-4' : 'h-5 w-5'}`} aria-label="Chargement" />;
}

function LoadingScreen() {
  return (
    <PageShell>
      <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-5">
        <span className="pulse-dot" aria-hidden />
        <p className="text-sm font-semibold text-white/50">Recherche de votre session…</p>
      </div>
    </PageShell>
  );
}

function normalizeCode(value: string) {
  return value.toUpperCase().replace(AMBIGUOUS_CODE, '').slice(0, 4);
}

function buildJoinUrl(code: string) {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('code', code);
  return url.toString();
}

function phaseLabel(game: Game) {
  const labels: Record<Game['phase'], string> = {
    lobby: 'Salle d’attente',
    role_reveal: 'Révélation des rôles',
    night: 'Nuit',
    dawn: 'Réveil',
    day: 'Jour',
    vote: 'Vote',
    hunter_shot: 'Tir du Chasseur',
    game_over: 'Partie terminée',
  };
  return labels[game.phase];
}
