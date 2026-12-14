import type { GameLog, HostPlayer } from './types';

export default function HistoryDrawer({
  open,
  logs,
  players,
  onClose,
}: {
  open: boolean;
  logs: GameLog[];
  players: HostPlayer[];
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Historique de la partie">
      <button type="button" className="absolute inset-0 bg-black/65 backdrop-blur-sm" onClick={onClose} aria-label="Fermer l’historique" />
      <aside className="absolute inset-y-0 right-0 flex w-[min(88vw,25rem)] flex-col border-l border-white/10 bg-[#0d1118] pb-[env(safe-area-inset-bottom)] shadow-2xl">
        <header className="flex items-center justify-between border-b border-white/10 px-4 py-4">
          <div>
            <p className="eyebrow">Journal MJ</p>
            <h2 className="mt-1 text-xl font-black text-white">Historique</h2>
          </div>
          <button type="button" onClick={onClose} className="grid h-11 w-11 place-items-center rounded-xl bg-white/5 text-xl text-white/70">×</button>
        </header>
        <ol className="flex-1 space-y-2 overflow-y-auto p-3">
          {logs.map((log) => (
            <li key={log.id} className="rounded-2xl border border-white/[0.07] bg-white/[0.035] p-3">
              <div className="flex items-center justify-between gap-2 text-[0.65rem] font-bold uppercase tracking-wide text-white/35">
                <span>Tour {log.round || '—'} · {log.visibility === 'mj' ? 'MJ' : 'Public'}</span>
                <time dateTime={log.created_at}>{new Date(log.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</time>
              </div>
              <p className="mt-1.5 text-sm font-semibold leading-relaxed text-white/80">
                {logText(log, players)}
              </p>
            </li>
          ))}
          {logs.length === 0 && <li className="p-8 text-center text-sm text-white/35">Les événements apparaîtront ici.</li>}
        </ol>
      </aside>
    </div>
  );
}

function logText(log: GameLog, players: HostPlayer[]) {
  const actor = players.find((player) => player.id === log.actor_id)?.name;
  switch (log.kind) {
    case 'phase_advanced':
      return `${String(log.payload.from ?? '')} → ${String(log.payload.to ?? '')}${log.payload.forced ? ' (forcé)' : ''}`;
    case 'lovers_linked':
      return 'Cupidon a lié deux joueurs.';
    case 'player_killed':
      return `${actor ?? log.payload.name ?? 'Un joueur'} a été éliminé manuellement.`;
    case 'player_revived':
      return `${actor ?? log.payload.name ?? 'Un joueur'} a été ressuscité.`;
    case 'roles_distributed':
      return 'Les rôles ont été distribués.';
    case 'game_over':
      return `Victoire : ${String(log.payload.winner ?? 'partie interrompue')}.`;
    default:
      return log.kind.replaceAll('_', ' ');
  }
}

