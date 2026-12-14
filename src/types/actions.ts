export const ACTION_KINDS = [
  'cupid_link',
  'wild_child_model',
  'seer_probe',
  'savior_protect',
  'wolf_vote',
  'witch_heal',
  'witch_kill',
  'witch_pass',
  'raven_curse',
  'raven_pass',
  'hunter_shoot',
  'day_vote',
] as const;

export type ActionKind = (typeof ACTION_KINDS)[number];
