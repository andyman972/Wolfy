import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { AVATAR_ERROR_COPY, classifyAvatarError } from '../lib/avatarSupport';
import type { AvatarSaveError } from '../lib/avatarSupport';
import {
  ACCESSORIES,
  BACKGROUND_COLORS,
  EYES,
  HAIR_COLORS,
  HAIR_STYLES,
  OUTFIT_COLORS,
  SKIN_TONES,
  generateRandomAvatar,
} from '../types/avatar';
import type { AvatarConfig } from '../types/avatar';
import PlayerAvatar from './PlayerAvatar';

type SaveStatus = 'saved' | 'dirty' | 'saving' | AvatarSaveError;

const HAIR_STYLE_LABELS: Record<AvatarConfig['hairStyle'], string> = {
  short: 'Court', bob: 'Carré', curly: 'Bouclé', long: 'Long', bald: 'Chauve', ponytail: 'Queue',
};
const EYE_LABELS: Record<AvatarConfig['eyes'], string> = {
  happy: 'Joyeux', calm: 'Calme', wink: 'Clin d’œil', fierce: 'Féroce', sleepy: 'Endormi',
};
const ACCESSORY_LABELS: Record<AvatarConfig['accessory'], string> = {
  none: 'Aucun', glasses: 'Lunettes', scar: 'Cicatrice', eyepatch: 'Cache-œil', freckles: 'Taches', earring: 'Boucle',
};

const SAVE_DELAY_MS = 600;

export default function AvatarCustomizer({
  gameId,
  initial,
  locked = false,
  playerName,
}: {
  gameId: string;
  initial: AvatarConfig;
  locked?: boolean;
  playerName: string;
}) {
  const [draft, setDraft] = useState<AvatarConfig>(initial);
  const [status, setStatus] = useState<SaveStatus>('saved');
  const draftRef = useRef(draft);
  const lastSaved = useRef(initial);

  const save = useCallback(async () => {
    const config = draftRef.current;
    if (sameAvatar(config, lastSaved.current)) {
      setStatus('saved');
      return;
    }
    setStatus('saving');
    const { error } = await supabase.rpc('update_my_avatar', { p_room_id: gameId, p_avatar: config });
    if (error) {
      setStatus(classifyAvatarError(error));
      return;
    }
    lastSaved.current = config;
    setStatus(sameAvatar(draftRef.current, config) ? 'saved' : 'dirty');
  }, [gameId]);

  useEffect(() => {
    if (locked || status !== 'dirty') return;
    const timer = window.setTimeout(() => void save(), SAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [draft, locked, save, status]);

  function change(patch: Partial<AvatarConfig>) {
    if (locked) return;
    const next = { ...draftRef.current, ...patch };
    draftRef.current = next;
    setDraft(next);
    setStatus('dirty');
  }

  function randomize() {
    if (locked) return;
    const next = generateRandomAvatar();
    draftRef.current = next;
    setDraft(next);
    setStatus('dirty');
  }

  const failed = status === 'locked' || status === 'invalid' || status === 'missing_migration' || status === 'network';

  return (
    <section className="rounded-[2rem] border border-white/10 bg-white/[0.035] p-4" aria-label="Personnalisation de l’avatar">
      <div className="flex items-center gap-4">
        <PlayerAvatar config={draft} size="xl" label={`Avatar de ${playerName}`} isCurrentPlayer />
        <div className="min-w-0 flex-1">
          <p className="eyebrow">Votre avatar</p>
          <h2 className="mt-1 truncate text-xl font-black text-white">{playerName}</h2>
          <p className="mt-1 text-xs leading-5 text-white/45">
            {locked ? 'La partie est lancée : votre avatar est figé.' : 'Il apparaîtra autour du feu de camp pour tout le village.'}
          </p>
          <button
            type="button"
            onClick={randomize}
            disabled={locked}
            className="mt-3 min-h-11 rounded-xl border border-white/10 bg-white/[0.06] px-4 text-xs font-black text-white/75 transition active:scale-95 disabled:opacity-30"
          >
            🎲 Aléatoire
          </button>
        </div>
      </div>

      <fieldset disabled={locked} className="mt-5 space-y-4 disabled:opacity-50">
        <Swatches label="Peau" values={SKIN_TONES} current={draft.skinTone} onPick={(skinTone) => change({ skinTone })} />
        <Previews
          label="Coiffure"
          values={HAIR_STYLES}
          names={HAIR_STYLE_LABELS}
          current={draft.hairStyle}
          render={(hairStyle) => ({ ...draft, hairStyle })}
          onPick={(hairStyle) => change({ hairStyle })}
        />
        <Swatches label="Cheveux" values={HAIR_COLORS} current={draft.hairColor} onPick={(hairColor) => change({ hairColor })} />
        <Previews
          label="Yeux"
          values={EYES}
          names={EYE_LABELS}
          current={draft.eyes}
          render={(eyes) => ({ ...draft, eyes })}
          onPick={(eyes) => change({ eyes })}
        />
        <Previews
          label="Accessoire"
          values={ACCESSORIES}
          names={ACCESSORY_LABELS}
          current={draft.accessory}
          render={(accessory) => ({ ...draft, accessory })}
          onPick={(accessory) => change({ accessory })}
        />
        <Swatches label="Tenue" values={OUTFIT_COLORS} current={draft.outfitColor} onPick={(outfitColor) => change({ outfitColor })} />
        <Swatches label="Fond" values={BACKGROUND_COLORS} current={draft.bgColor} onPick={(bgColor) => change({ bgColor })} />
      </fieldset>

      <div className="mt-5 flex items-center gap-3">
        <p
          role="status"
          className={`min-w-0 flex-1 text-xs font-bold ${failed ? 'text-red-300/75' : status === 'saved' ? 'text-emerald-300/70' : 'text-white/40'}`}
        >
          {status === 'saved' && '✓ Avatar enregistré'}
          {status === 'dirty' && 'Modification en cours…'}
          {status === 'saving' && 'Enregistrement…'}
          {failed && AVATAR_ERROR_COPY[status]}
        </p>
        <button
          type="button"
          onClick={() => void save()}
          disabled={locked || status === 'saved' || status === 'saving'}
          className="min-h-11 rounded-xl bg-ember px-4 text-xs font-black text-white transition active:scale-95 disabled:bg-white/10 disabled:text-white/25"
        >
          Valider
        </button>
      </div>
    </section>
  );
}

function Swatches<T extends string>({
  label,
  values,
  current,
  onPick,
}: {
  label: string;
  values: readonly T[];
  current: T;
  onPick: (value: T) => void;
}) {
  return (
    <div>
      <p className="field-label">{label}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {values.map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => onPick(value)}
            aria-pressed={value === current}
            aria-label={`${label} ${value}`}
            style={{ backgroundColor: value }}
            className={`h-11 w-11 rounded-full border-4 transition active:scale-90 ${
              value === current ? 'border-white shadow-[0_0_0_2px_#f97316]' : 'border-[#241B24]'
            }`}
          />
        ))}
      </div>
    </div>
  );
}

function Previews<T extends string>({
  label,
  values,
  names,
  current,
  render,
  onPick,
}: {
  label: string;
  values: readonly T[];
  names: Record<T, string>;
  current: T;
  render: (value: T) => AvatarConfig;
  onPick: (value: T) => void;
}) {
  return (
    <div>
      <p className="field-label">{label}</p>
      <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
        {values.map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => onPick(value)}
            aria-pressed={value === current}
            aria-label={`${label} ${names[value]}`}
            className={`flex shrink-0 flex-col items-center gap-1 rounded-2xl border-2 p-1.5 transition active:scale-95 ${
              value === current ? 'border-ember bg-ember/10' : 'border-white/10 bg-white/[0.03]'
            }`}
          >
            <PlayerAvatar config={render(value)} size="sm" label={names[value]} />
            <span className="text-[0.6rem] font-bold text-white/55">{names[value]}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function sameAvatar(a: AvatarConfig, b: AvatarConfig): boolean {
  return (
    a.skinTone === b.skinTone &&
    a.hairStyle === b.hairStyle &&
    a.hairColor === b.hairColor &&
    a.eyes === b.eyes &&
    a.accessory === b.accessory &&
    a.outfitColor === b.outfitColor &&
    a.bgColor === b.bgColor
  );
}
