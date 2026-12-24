import type { Action } from '../shared/types';
import { de } from './texts/de';
import { en } from './texts/en';

export interface HistoryParts {
  actor: string;
  mine: boolean;
  target: string;
  targetIsMe: boolean;
  entry: string;
  payment: boolean;
}
export type HistoryTexts = Record<Action | 'joined', (parts: HistoryParts) => string>;
export type Texts = typeof de;

const TEXTS = { de, en };
export type Language = keyof typeof TEXTS;

export let language: Language = 'en';
export let t: Texts = en;

export function setLanguage(next: Language) {
  language = next;
  t = TEXTS[next];
}

const isLanguage = (value: unknown): value is Language => value === 'de' || value === 'en';

export function pickLanguage(saved: unknown, preferred: readonly string[]): Language {
  if (isLanguage(saved)) return saved;
  return preferred.map((tag) => tag.toLowerCase().split('-')[0]).find(isLanguage) ?? 'en';
}
