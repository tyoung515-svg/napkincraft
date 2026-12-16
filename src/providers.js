// Public endpoints only. Credentials are always supplied by the person using the pad.
export const providers = {
  openai: { label: 'OpenAI', base: 'https://api.openai.com/v1' },
  openrouter: {
    label: 'OpenRouter',
    base: 'https://openrouter.ai/api/v1',
    hint: 'Vendor/model ID from OpenRouter'
  },
  deepseek: { label: 'DeepSeek', base: 'https://api.deepseek.com', hint: 'deepseek-flash' },
  zhipu: { label: 'Z.ai · GLM', base: 'https://api.z.ai/api/paas/v4', hint: 'Your GLM model ID' },
  qwen: {
    label: 'Alibaba Cloud · Qwen',
    base: '',
    hint: 'qwen-plus',
    urlHint: 'Your regional workspace URL ending in /compatible-mode/v1'
  },
  moonshot: { label: 'Moonshot AI · Kimi', base: 'https://api.moonshot.ai/v1' },
  minimax: { label: 'MiniMax', base: 'https://api.minimax.io/v1' }
}

// Vision is explicitly chosen per message. Never change accounts or model IDs.
export const flashVision = (model) =>
  ['deepseek-flash', 'deepseek-v4-flash', 'deepseek-v4-flash-vision-exp'].includes(model)
export function canAttach(profile) {
  if (!profile || profile.locked || profile.kind === 'chatgpt') return false
  if (profile.kind === 'deepseek') return flashVision(profile.model)
  return [
    'api',
    'openai',
    'openrouter',
    'router',
    'local',
    'qwen',
    'zhipu',
    'moonshot',
    'huggingface'
  ].includes(profile.kind)
}
