import { describe, expect, it } from 'vitest';
import { computeVillageLayout } from './villageLayout';

describe('computeVillageLayout', () => {
  it.each([4, 9, 10, 20])('place %i joueurs dans la scène sans doublon', (count) => {
    const { positions } = computeVillageLayout(count);
    expect(positions).toHaveLength(count);
    expect(new Set(positions.map((p) => `${p.x}:${p.y}`)).size).toBe(count);
    for (const p of positions) {
      expect(p.x).toBeGreaterThan(0);
      expect(p.x).toBeLessThan(100);
      expect(p.y).toBeGreaterThan(0);
      expect(p.y).toBeLessThan(100);
    }
  });

  it('passe en double couronne et mode compact au-delà de 9 joueurs', () => {
    expect(computeVillageLayout(8)).toMatchObject({ density: 'comfortable' });
    const large = computeVillageLayout(20);
    expect(large.density).toBe('compact');
    expect(large.positions.filter((p) => p.ring === 'outer')).toHaveLength(12);
    expect(large.positions.filter((p) => p.ring === 'inner')).toHaveLength(8);
  });

  it('gère zéro joueur', () => {
    expect(computeVillageLayout(0).positions).toEqual([]);
  });
});
