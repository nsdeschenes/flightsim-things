export const openAiModels = ['gpt-5.4-mini', 'gpt-5.4'] as const;
export const reasoningEfforts = ['none', 'low', 'medium', 'high', 'xhigh'] as const;

export const defaultOpenAiPreferences = {
  model: 'gpt-5.4-mini',
  reasoningEffort: 'low',
} as const;
