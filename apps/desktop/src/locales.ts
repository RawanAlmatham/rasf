// Interface text of the desktop shell itself (the page has its own locale
// files in apps/web). English and Arabic, as for every interface text.

import type { InterfaceLanguage } from '@rasf/editor/host';

export interface DesktopMessages {
  readonly appName: string;
  readonly closeWithUnsaved: string;
  readonly closeWithoutSaving: string;
  readonly keepOpen: string;
}

const en: DesktopMessages = {
  appName: 'Rasf',
  closeWithUnsaved: 'There are unsaved changes. Close without saving?',
  closeWithoutSaving: 'Close without saving',
  keepOpen: 'Keep open',
};

const ar: DesktopMessages = {
  appName: 'رصف',
  closeWithUnsaved: 'هناك تعديلات غير محفوظة. هل تريد الإغلاق دون حفظ؟',
  closeWithoutSaving: 'إغلاق دون حفظ',
  keepOpen: 'إبقاء النافذة',
};

export function messagesFor(language: InterfaceLanguage): DesktopMessages {
  return language === 'ar' ? ar : en;
}
