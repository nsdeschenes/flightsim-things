export const reasoningEfforts = [
  'none',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
] as const;

export const defaultOpenAiPreferences = {
  reasoningEffort: 'low',
} as const;
