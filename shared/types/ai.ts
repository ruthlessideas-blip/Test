export type Provider = 'ollama' | 'anthropic' | 'openai' | 'google';
export type Role = 'fast' | 'reasoning' | 'vision' | 'council';
export interface Picture { type: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif'; base64: string }
export interface Ask { role?: Role; system?: string; prompt: string; images?: Picture[]; /** Overrides the role's model. */ model?: string }
/** A JSON Schema object. List every property in `required` and set `additionalProperties: false`. */
export type Schema = { type: 'object'; properties: Record<string, unknown>; required: string[]; additionalProperties: false };
export interface Status { on: boolean; provider: Provider; model?: string; where?: string; why?: string }
export interface Opinion { voice: string; model: string; text: string }
