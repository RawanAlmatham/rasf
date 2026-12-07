---
title: دليل استخدام مكتبة «واحة»
author: سارة العتيبي
date: 2026-12-05
tags: [توثيق, عربي, Markdown]
lang: ar
---

# مكتبة واحة

مكتبة صغيرة لمعالجة النصوص العربية في JavaScript و TypeScript. تعمل على Node.js 22 والمتصفحات الحديثة.

## التثبيت

نفّذ الأمر التالي في مجلد المشروع:

```bash
npm install waha-text --save
```

ثم استوردها في الملف `src/index.ts` هكذا:

```ts
import { normalize } from 'waha-text';

// يحذف التشكيل ويوحّد أشكال الألف
const clean = normalize('أَهْلاً وسَهْلاً');
```

## المزايا

- حذف **التشكيل** والتطويل
- توحيد أشكال الألف (أ إ آ) والياء
- Fast: أقل من 1ms لكل 10,000 حرف
- دعم كامل لـ *Unicode 16*
  - الحروف العربية الأساسية
  - حروف الفارسية والأردية
    - مثل: گ چ پ ژ
- ترخيص MIT

## خطوات البدء

1. ثبّت المكتبة.
2. أنشئ ملف الإعدادات `waha.config.json`.
3. Run the tests with `npm test`.
4. انشر المشروع.

### قائمة المهام

- [x] حذف التشكيل
- [x] توحيد الهمزات
- [ ] تحويل الأرقام (0-9 إلى ٠-٩)
- [ ] Documentation in English

## مقارنة

| الدالة | الوصف | Input | Output |
|:-------|:------|:-----:|-------:|
| `normalize` | توحيد الحروف | أحمد | احمد |
| `stripMarks` | حذف التشكيل | مُحَمَّد | محمد |
| `toWestern` | تحويل الأرقام | ٢٠٢٦ | 2026 |
| `isArabic` | هل النص عربي؟ | Hello | false |

## روابط

اقرأ [الدليل الكامل](https://example.org/docs/الدليل) أو زر الموقع <https://example.org>.
للأسئلة راسلنا على <help@example.org>.

![شعار المكتبة](https://example.org/images/logo.png "الشعار")

> **ملاحظة:** هذه نسخة تجريبية (v0.9.2).
> لا تستخدمها في الإنتاج قبل 2027-01-01.

> This quote is in English, inside an Arabic document.

This whole paragraph is in English. It should start from the left, even though the document is Arabic, and the Arabic word مرحبا inside it should read correctly.

فقرة عربية فيها ~~نص مشطوب~~ و**نص غامق** و*نص مائل* و`كود` و <kbd>Ctrl</kbd>+<kbd>S</kbd>.

سطر ينتهي بمسافتين  
فيبدأ هذا السطر تحته في الفقرة نفسها.

<div dir="rtl">

English first, لكن هذه الفقرة داخل div اتجاهه من اليمين.

</div>

---

© 2026 فريق واحة. جميع الحقوق محفوظة.
