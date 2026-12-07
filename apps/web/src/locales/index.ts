import type { InterfaceLanguage } from '@rasf/editor';
import { ar } from './ar.ts';
import { en, type Messages } from './en.ts';

export type { Messages };

const locales: Record<InterfaceLanguage, Messages> = { en, ar };

export function messagesFor(language: InterfaceLanguage): Messages {
  return locales[language];
}

/** Direction of the interface itself (not of the file content). */
export function directionOf(language: InterfaceLanguage): 'ltr' | 'rtl' {
  return language === 'ar' ? 'rtl' : 'ltr';
}
