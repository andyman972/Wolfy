export const SKIN_TONES = ['#F6C7A8', '#E9A879', '#C77B4D', '#8C4F36', '#5A3328'] as const;
export const HAIR_STYLES = ['short', 'bob', 'curly', 'long', 'bald', 'ponytail'] as const;
export const HAIR_COLORS = ['#281C18', '#6B3E26', '#D58A3A', '#E8C86A', '#A84432', '#2B2935'] as const;
export const EYES = ['happy', 'calm', 'wink', 'fierce', 'sleepy'] as const;
export const ACCESSORIES = ['none', 'glasses', 'scar', 'eyepatch', 'freckles', 'earring'] as const;
export const OUTFIT_COLORS = ['#E4572E', '#3B82F6', '#22A06B', '#8B5CF6', '#D946EF', '#D9A21B'] as const;
export const BACKGROUND_COLORS = ['#172554', '#3F1D5C', '#12372A', '#4A271B', '#263238', '#541B2A'] as const;

export type SkinTone = (typeof SKIN_TONES)[number];
export type HairStyle = (typeof HAIR_STYLES)[number];
export type HairColor = (typeof HAIR_COLORS)[number];
export type EyeStyle = (typeof EYES)[number];
export type Accessory = (typeof ACCESSORIES)[number];
export type OutfitColor = (typeof OUTFIT_COLORS)[number];
export type BackgroundColor = (typeof BACKGROUND_COLORS)[number];

export interface AvatarConfig {
  skinTone: SkinTone;
  hairStyle: HairStyle;
  hairColor: HairColor;
  eyes: EyeStyle;
  accessory: Accessory;
  outfitColor: OutfitColor;
  bgColor: BackgroundColor;
}

export const DEFAULT_AVATAR_CONFIG: AvatarConfig = {
  skinTone: '#E9A879',
  hairStyle: 'short',
  hairColor: '#281C18',
  eyes: 'happy',
  accessory: 'none',
  outfitColor: '#3B82F6',
  bgColor: '#172554',
};

export function generateRandomAvatar(random: () => number = Math.random): AvatarConfig {
  return {
    skinTone: pick(SKIN_TONES, random),
    hairStyle: pick(HAIR_STYLES, random),
    hairColor: pick(HAIR_COLORS, random),
    eyes: pick(EYES, random),
    accessory: pick(ACCESSORIES, random),
    outfitColor: pick(OUTFIT_COLORS, random),
    bgColor: pick(BACKGROUND_COLORS, random),
  };
}

export function isAvatarConfig(value: unknown): value is AvatarConfig {
  if (!value || typeof value !== 'object') return false;
  const config = value as Record<string, unknown>;
  return (
    isOneOf(config.skinTone, SKIN_TONES) &&
    isOneOf(config.hairStyle, HAIR_STYLES) &&
    isOneOf(config.hairColor, HAIR_COLORS) &&
    isOneOf(config.eyes, EYES) &&
    isOneOf(config.accessory, ACCESSORIES) &&
    isOneOf(config.outfitColor, OUTFIT_COLORS) &&
    isOneOf(config.bgColor, BACKGROUND_COLORS) &&
    Object.keys(config).length === 7
  );
}

function pick<T>(values: readonly T[], random: () => number): T {
  return values[Math.floor(random() * values.length)] ?? values[0];
}

function isOneOf<T extends string>(value: unknown, values: readonly T[]): value is T {
  return typeof value === 'string' && values.some((candidate) => candidate === value);
}
