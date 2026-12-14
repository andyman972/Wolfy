import { useMemo, useState } from 'react';
import type { ActionKind } from '../../types/actions';
import type { PlayerEvent, PlayerSnapshot, PublicPlayer, WolfVote } from './types';
import TargetPicker from './TargetPicker';

export default function NightScreen({
  snapshot,
  players,
  events,
  wolfVotes,
  busy,
  onAction,
}: {
  snapshot: PlayerSnapshot;
  players: PublicPlayer[];
  events: PlayerEvent[];
  wolfVotes: WolfVote[];
  busy: boolean;
  onAction: (kind: ActionKind, targets?: string[]) => Promise<boolean>;
}) {
  const active = snapshot.turn.isActive;
  const [targets, setTargets] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState<string | null>(null);
  const [poisonMode, setPoisonMode] = useState(false);
  const hunterPrompt = events.some((event) => event.kind === 'hunter_prompt');
  const role = snapshot.player.role;

  const wolfMates = snapshot.turn.wolfMates;
  const wolfTargets = useMemo(
    () => players.filter((player) => player.is_alive && !wolfMates.some((wolf) => wolf.id === player.id) && player.id !== snapshot.player.id),
    [players, snapshot.player.id, wolfMates],
  );

  async function send(kind: ActionKind, selected = targets) {
    const ok = await onAction(kind, selected);
    if (ok) {
      setSubmitted(kind);
      setTargets([]);
      setPoisonMode(false);
    }
  }

  if (!role) {
    return <SleepingScreen />;
  }

  if (!active) {
    return <SleepingScreen />;
  }

  if (snapshot.turn.phase === 'HUNTER_SHOT' || hunterPrompt) {
    return (
      <NightPanel title="Votre dernier tir" subtitle="Choisissez une personne vivante. Cette action est définitive.">
        <TargetPicker players={players} selected={targets} excludeId={snapshot.player.id} onChange={setTargets} />
        <button type="button" disabled={busy || !targets[0] || submitted === 'hunter_shoot'} onClick={() => send('hunter_shoot')} className="night-action mt-4">
          Confirmer mon dernier tir
        </button>
      </NightPanel>
    );
  }

  if (snapshot.turn.phase === 'NIGHT_CUPID' && role === 'cupid') {
    return (
      <NightPanel title="Cupidon, choisissez deux personnes" subtitle="Touchez exactement deux prénoms.">
        <TargetPicker players={players} selected={targets} max={2} onChange={setTargets} />
        <button type="button" disabled={busy || targets.length !== 2} onClick={() => send('cupid_link')} className="night-action mt-4">
          Lier les deux Amoureux
        </button>
      </NightPanel>
    );
  }

  if (snapshot.turn.phase === 'NIGHT_SEER' && role === 'seer') {
    return (
      <NightPanel title="Voyante, sondez une carte" subtitle="Vous seul verrez le résultat, pendant cinq secondes.">
        <TargetPicker players={players} selected={targets} excludeId={snapshot.player.id} onChange={setTargets} />
        <button type="button" disabled={busy || !targets[0] || submitted === 'seer_probe'} onClick={() => send('seer_probe')} className="night-action mt-4">
          Révéler secrètement
        </button>
        {submitted === 'seer_probe' && <p className="mt-3 text-center text-xs text-white/25">Choix envoyé. Le résultat apparaîtra après validation du MJ.</p>}
      </NightPanel>
    );
  }

  if (snapshot.turn.phase === 'NIGHT_WILD_CHILD' && role === 'wild_child') {
    return (
      <NightPanel title="Enfant Sauvage, choisissez votre Modèle" subtitle="S’il meurt, vous rejoindrez secrètement les Loups-Garous.">
        <TargetPicker players={players} selected={targets} excludeId={snapshot.player.id} onChange={setTargets} />
        <button type="button" disabled={busy || !targets[0]} onClick={() => send('wild_child_model')} className="night-action mt-4">
          Choisir ce Modèle
        </button>
      </NightPanel>
    );
  }

  if (snapshot.turn.phase === 'NIGHT_SAVIOR' && role === 'savior') {
    return (
      <NightPanel title="Salvateur, protégez un joueur" subtitle="Vous ne pouvez pas protéger la même personne deux nuits de suite.">
        <TargetPicker
          players={players}
          selected={targets}
          disabledIds={snapshot.player.lastProtectedId ? [snapshot.player.lastProtectedId] : []}
          onChange={setTargets}
        />
        <button type="button" disabled={busy || !targets[0]} onClick={() => send('savior_protect')} className="night-action mt-4">
          🛡️ Protéger cette personne
        </button>
      </NightPanel>
    );
  }

  if (snapshot.turn.phase === 'NIGHT_WEREWOLVES' && role === 'werewolf') {
    return (
      <NightPanel title="La meute choisit sa victime" subtitle="Vous pouvez modifier votre choix avant sa validation par le MJ.">
        <div className="mt-3 rounded-2xl border border-red-400/10 bg-red-500/[0.035] p-3">
          <p className="text-[0.62rem] font-black uppercase tracking-widest text-red-200/35">Votre meute</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {wolfMates.map((wolf) => {
              const vote = wolfVotes.find((item) => item.actor_id === wolf.id);
              const target = players.find((player) => player.id === vote?.target_ids[0]);
              return (
                <span key={wolf.id} className="rounded-full bg-white/[0.035] px-3 py-1.5 text-xs text-red-100/50">
                  🐺 {wolf.name}{target ? ` → ${target.name}` : ' · hésite'}
                </span>
              );
            })}
            {wolfMates.length === 0 && <span className="text-xs text-white/25">Aucun autre Loup vivant.</span>}
          </div>
        </div>
        <TargetPicker players={wolfTargets} selected={targets} onChange={setTargets} />
        <button type="button" disabled={busy || !targets[0]} onClick={() => send('wolf_vote')} className="night-action mt-4">
          {submitted === 'wolf_vote' ? 'Modifier mon choix' : 'Confirmer ma victime'}
        </button>
      </NightPanel>
    );
  }

  if (snapshot.turn.phase === 'NIGHT_WITCH' && role === 'witch') {
    const lifeUsed = snapshot.player.state.life_potion_used;
    const deathUsed = snapshot.player.state.death_potion_used;
    return (
      <NightPanel title="Sorcière, choisissez" subtitle="Vos deux potions ne peuvent être utilisées qu’une fois.">
        <div className="mt-4 rounded-2xl border border-red-400/10 bg-red-500/[0.04] p-4 text-center">
          <p className="text-[0.62rem] font-bold uppercase tracking-widest text-white/25">Victime des Loups</p>
          <p className="mt-1 text-lg font-black text-red-200/70">{snapshot.turn.witchVictim?.name ?? 'Aucune victime désignée'}</p>
        </div>

        {!poisonMode && (
          <div className="mt-4 grid grid-cols-1 gap-2">
            <button type="button" disabled={busy || Boolean(lifeUsed) || !snapshot.turn.witchVictim} onClick={() => send('witch_heal', [])} className="night-action">
              🛡️ {lifeUsed ? 'Potion de vie utilisée' : `Sauver ${snapshot.turn.witchVictim?.name ?? 'la victime'}`}
            </button>
            <button type="button" disabled={busy || Boolean(deathUsed)} onClick={() => setPoisonMode(true)} className="min-h-14 rounded-2xl border border-violet-400/15 bg-violet-500/[0.07] px-4 font-black text-violet-200/65 disabled:opacity-25">
              ☠️ {deathUsed ? 'Potion de mort utilisée' : 'Utiliser la Potion de Mort'}
            </button>
          </div>
        )}

        {poisonMode && (
          <div>
            <TargetPicker players={players} selected={targets} onChange={setTargets} excludeId={snapshot.player.id} />
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => { setPoisonMode(false); setTargets([]); }} className="min-h-14 rounded-2xl bg-white/[0.04] text-sm font-bold text-white/35">Annuler</button>
              <button type="button" disabled={busy || !targets[0]} onClick={() => send('witch_kill')} className="min-h-14 rounded-2xl bg-violet-500/15 text-sm font-black text-violet-100 disabled:opacity-25">Empoisonner</button>
            </div>
          </div>
        )}

        <button type="button" disabled={busy} onClick={() => send('witch_pass', [])} className="mt-3 min-h-12 w-full text-sm font-bold text-white/25">
          Ne rien faire
        </button>
      </NightPanel>
    );
  }

  if (snapshot.turn.phase === 'NIGHT_RAVEN' && role === 'raven') {
    return (
      <NightPanel title="Corbeau, maudissez un joueur" subtitle="La cible recevra deux voix contre elle au vote du lendemain.">
        <TargetPicker players={players} selected={targets} onChange={setTargets} excludeId={snapshot.player.id} />
        <button type="button" disabled={busy || !targets[0]} onClick={() => send('raven_curse')} className="night-action mt-4">
          🐦‍⬛ Maudire ce joueur
        </button>
        <button type="button" disabled={busy} onClick={() => send('raven_pass', [])} className="mt-3 min-h-12 w-full text-sm font-bold text-white/25">
          Passer sans maudire
        </button>
      </NightPanel>
    );
  }

  return <SleepingScreen />;
}

function NightPanel({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto min-h-[calc(100dvh-7.5rem)] w-full max-w-lg px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-5">
      <p className="eyebrow !text-white/20">Votre tour — restez discret</p>
      <h1 className="mt-2 text-2xl font-black text-white/80">{title}</h1>
      <p className="mt-2 text-sm leading-6 text-white/35">{subtitle}</p>
      {children}
    </main>
  );
}

function SleepingScreen() {
  return (
    <main className="flex min-h-[calc(100dvh-7.5rem)] items-center justify-center bg-black px-6 text-center">
      <div>
        <span className="text-3xl opacity-20" aria-hidden>☾</span>
        <p className="mt-5 text-sm font-semibold text-white/[0.16]">Le village dort…</p>
        <p className="mt-2 text-xs text-white/[0.09]">Gardez les yeux fermés et l’écran tourné vers la table.</p>
      </div>
    </main>
  );
}
