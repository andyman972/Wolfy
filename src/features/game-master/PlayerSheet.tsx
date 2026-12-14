import { useEffect, useState } from 'react';
import type { HostPlayer } from './types';
import { actionSummary, roleIcon, roleName } from './useGameMaster';
import type { GameAction } from './types';
import type { EnginePhase, Role } from '../../engine/types';

export default function PlayerSheet({
  player,
  players,
  actions,
  busy,
  onClose,
  onSetAlive,
  onSetLovers,
  phase,
  onSetRole,
}: {
  player: HostPlayer | null;
  players: HostPlayer[];
  actions: GameAction[];
  busy: boolean;
  onClose: () => void;
  onSetAlive: (id: string, alive: boolean) => Promise<void>;
  onSetLovers: (firstId: string, secondId: string | null) => Promise<void>;
  phase: EnginePhase;
  onSetRole: (id: string, role: Role) => Promise<void>;
}) {
  const [loverId, setLoverId] = useState('');

  useEffect(() => {
    setLoverId(player?.lover_partner_id ?? '');
  }, [player]);

  if (!player) return null;
  const relatedActions = actions.filter((action) => action.actor_id === player.id).slice(0, 5);

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={`Actions pour ${player.name}`}>
      <button type="button" className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} aria-label="Fermer" />
      <section className="absolute inset-x-0 bottom-0 max-h-[86dvh] overflow-y-auto rounded-t-[2rem] border-t border-white/10 bg-[#11151d] px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 shadow-2xl">
        <div className="mx-auto mb-5 h-1.5 w-12 rounded-full bg-white/15" />
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="eyebrow">Siège {player.seat}</p>
            <h2 className="mt-1 text-2xl font-black text-white">{player.name}</h2>
            <p className="mt-1 text-sm font-semibold text-white/55">{roleIcon(player.role)} {roleName(player.role)}</p>
          </div>
          <span className={`rounded-full px-3 py-2 text-xs font-black ${player.is_alive ? 'bg-emerald-500/15 text-emerald-200' : 'bg-red-500/15 text-red-200'}`}>
            {player.is_alive ? 'VIVANT' : 'MORT'}
          </span>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => onSetAlive(player.id, !player.is_alive)}
            className={`min-h-14 rounded-2xl px-3 text-sm font-black ${
              player.is_alive ? 'bg-red-500/15 text-red-200' : 'bg-emerald-500/15 text-emerald-200'
            } disabled:opacity-40`}
          >
            {player.is_alive ? '☠️ Tuer' : '✨ Ressusciter'}
          </button>
          <button
            type="button"
            disabled={busy || !player.lover_partner_id}
            onClick={() => onSetLovers(player.id, null)}
            className="min-h-14 rounded-2xl bg-pink-500/15 px-3 text-sm font-black text-pink-200 disabled:opacity-30"
          >
            Retirer amoureux
          </button>
        </div>

        {phase === 'ROLE_DISTRIBUTION' && (
          <div className="mt-5 rounded-2xl border border-amber-400/15 bg-amber-500/[0.055] p-3">
            <label htmlFor="role-select" className="text-xs font-black uppercase tracking-wide text-amber-100/50">
              Modifier le rôle avant révélation
            </label>
            <select
              id="role-select"
              value={player.role}
              disabled={busy}
              onChange={(event) => onSetRole(player.id, event.target.value as Role)}
              className="mt-2 min-h-12 w-full rounded-xl border border-white/10 bg-ink px-3 text-sm font-bold text-white"
            >
              <option value="werewolf">🐺 Loup-Garou</option>
              <option value="seer">🔮 Voyante</option>
              <option value="witch">🧪 Sorcière</option>
              <option value="hunter">🏹 Chasseur</option>
              <option value="cupid">💘 Cupidon</option>
              <option value="savior">🛡️ Salvateur</option>
              <option value="wild_child">🌿 Enfant Sauvage</option>
              <option value="raven">🐦‍⬛ Corbeau</option>
              <option value="villager">🏠 Villageois</option>
            </select>
            <p className="mt-2 text-[0.68rem] leading-4 text-white/35">Les joueurs ne reçoivent encore aucune carte.</p>
          </div>
        )}

        <div className="mt-5 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
          <label className="text-xs font-bold uppercase tracking-wide text-white/40" htmlFor="lover-select">Lier comme Amoureux</label>
          <div className="mt-2 flex gap-2">
            <select
              id="lover-select"
              value={loverId}
              onChange={(event) => setLoverId(event.target.value)}
              className="min-h-12 min-w-0 flex-1 rounded-xl border border-white/10 bg-ink px-3 text-sm text-white"
            >
              <option value="">Choisir un partenaire…</option>
              {players.filter((candidate) => candidate.id !== player.id && candidate.is_alive).map((candidate) => (
                <option key={candidate.id} value={candidate.id}>{candidate.name}</option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy || !loverId}
              onClick={() => onSetLovers(player.id, loverId)}
              className="min-h-12 rounded-xl bg-pink-500 px-4 text-sm font-black text-white disabled:opacity-30"
            >
              Lier
            </button>
          </div>
        </div>

        <div className="mt-5">
          {player.role_model_id && (
            <p className="mb-3 rounded-xl border border-lime-400/15 bg-lime-500/[0.05] px-3 py-2 text-xs font-semibold text-lime-200/65">
              🌿 Modèle : {players.find((candidate) => candidate.id === player.role_model_id)?.name ?? 'inconnu'}
              {player.transformed_to_wolf ? ' · Enfant transformé en Loup-Garou' : ' · encore en vie / camp Village'}
            </p>
          )}
          <h3 className="text-xs font-black uppercase tracking-[0.16em] text-white/40">Actions récentes</h3>
          <div className="mt-2 space-y-2">
            {relatedActions.map((action) => (
              <p key={action.id} className="rounded-xl bg-white/[0.035] px-3 py-2.5 text-sm text-white/65">
                {actionSummary(action, players)}
                <span className="ml-2 text-[0.65rem] uppercase text-white/30">({action.status})</span>
              </p>
            ))}
            {relatedActions.length === 0 && <p className="py-3 text-sm text-white/35">Aucune action reçue.</p>}
          </div>
        </div>
      </section>
    </div>
  );
}
