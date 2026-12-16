export interface SeatPosition {
  /** Pourcentage horizontal du centre de la scène (0-100). */
  x: number;
  /** Pourcentage vertical du centre de la scène (0-100). */
  y: number;
  ring: 'outer' | 'inner';
}

export type VillageDensity = 'comfortable' | 'compact';

export interface VillageLayout {
  positions: SeatPosition[];
  density: VillageDensity;
}

const MAX_SINGLE_RING = 9;

/**
 * Répartit `count` joueurs autour du feu : une ellipse jusqu'à 9 joueurs,
 * puis deux ellipses concentriques (60 % extérieur / 40 % intérieur).
 */
export function computeVillageLayout(count: number): VillageLayout {
  const total = Math.max(0, Math.floor(count));
  if (total <= MAX_SINGLE_RING) {
    return {
      density: 'comfortable',
      positions: ring(total, 50, 52, 37, 36, 0, 'outer'),
    };
  }
  const outerCount = Math.ceil(total * 0.6);
  const innerCount = total - outerCount;
  return {
    density: 'compact',
    positions: [
      ...ring(outerCount, 50, 52, 41, 41, 0, 'outer'),
      ...ring(innerCount, 50, 52, 22, 21, Math.PI / innerCount, 'inner'),
    ],
  };
}

function ring(
  count: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  phase: number,
  name: SeatPosition['ring'],
): SeatPosition[] {
  return Array.from({ length: count }, (_, index) => {
    const angle = -Math.PI / 2 + phase + (index / count) * Math.PI * 2;
    return {
      x: round(cx + rx * Math.cos(angle)),
      y: round(cy + ry * Math.sin(angle)),
      ring: name,
    };
  });
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
