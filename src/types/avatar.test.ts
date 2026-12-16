import { describe, expect, it } from 'vitest';
import {
  DEFAULT_AVATAR_CONFIG,
  generateRandomAvatar,
  isAvatarConfig,
} from './avatar';

describe('avatar configuration', () => {
  it('keeps the default serializable', () => {
    expect(isAvatarConfig(DEFAULT_AVATAR_CONFIG)).toBe(true);
    expect(JSON.parse(JSON.stringify(DEFAULT_AVATAR_CONFIG))).toEqual(DEFAULT_AVATAR_CONFIG);
  });

  it('generates only supported values from a deterministic random source', () => {
    for (const value of [0, 0.2, 0.4, 0.6, 0.8, 0.999]) {
      expect(isAvatarConfig(generateRandomAvatar(() => value))).toBe(true);
    }
  });

  it('rejects extra fields and unknown values', () => {
    expect(isAvatarConfig({ ...DEFAULT_AVATAR_CONFIG, hairStyle: 'mohawk' })).toBe(false);
    expect(isAvatarConfig({ ...DEFAULT_AVATAR_CONFIG, custom: true })).toBe(false);
  });
});
