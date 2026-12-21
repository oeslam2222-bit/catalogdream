# كتالوج مبيعات شركة دريم للتجارة والتوزيع

كتالوج منتجات عربي (RTL) مخصص لمندوبي المبيعات، يقرأ البيانات من Google Sheets بصيغة CSV من السيرفر فقط، ويعرض فقط الأصناف التي تملك رابط صورة صالح من Google Drive، مع بحث ذكي فوري وتصدير PDF بصيغتين: **PDF للموبايل** (`108mm × 192mm` عمودان × 3 صفوف) و**PDF للطباعة** (A4 بثلاثة أعمدة × 4 صفوف وغلاف مستقل).

> **ملاحظة تقنية حول بيئة التشغيل:** يعمل هذا المشروع حالياً على **Express + Vite + React** (`server.ts`) مع خطوط Google Fonts (`IBM Plex Sans Arabic` 400/500/700). يحقق نفس متطلبات الأمان والأداء بالكامل: قراءة Google Sheet على السيرفر فقط، كاش 60 ثانية، استبعاد الأصناف دون صور من الخادم، استخراج رقم الموديل تلقائياً، كوكي جلسة موقعة `HttpOnly` لكود الدخول، و`noindex`.

## متغيرات البيئة

| المتغير | الوصف |
| --- | --- |
| `SHEET_ID` | معرّف Google Sheet (من الرابط بين `/d/` و`/edit`) |
| `SHEET_GID` | رقم التبويب (افتراضي `0`) |
| `ACCESS_CODE` | كود دخول اختياري للمندوبين — إذا تُرك فارغاً يكون الكتالوج مفتوحاً |
| `NEXT_PUBLIC_COMPANY_NAME` | اسم الشركة المعروض أعلى الكتالوج وعلى أغلفة PDF |
| `COOKIE_SECRET` | اختياري — مفتاح توقيع الجلسات (يُولّد تلقائياً في الذاكرة إن لم يُضبط) |

## إعداد Google Sheet وصور Drive

1. اجعل مشاركة الشيت: **Anyone with the link — Viewer**.
2. الأعمدة المطلوبة بأسمائها: `الكود` | `اسم الصنف` | `العائلة` | `المجموعة` | `سعر البيع` | `لينك الصورة`.
3. اجعل مشاركة مجلد صور Drive: **Anyone with the link — Viewer**.

## التشغيل محلياً

```bash
npm install
npm run dev      # يعمل على http://localhost:3000
npm test         # اختبارات CSV، الموديل، Drive، البحث العربي، واستبعاد الأصناف بلا صور
npm run lint     # فحص TypeScript الصارم
npm run build    # بناء نسخة الإنتاج في dist/
npm start        # تشغيل سيرفر الإنتاج
```

## النشر على Vercel أو خادم Node.js

- **خادم Node.js / Cloud Run:** اضبط متغيرات البيئة أعلاه ثم شغّل `npm run build` متبوعاً بـ `npm start`.
- **Vercel:** عند النشر على Vercel كدوال Serverless، يمكن نقل مسارات `/api/config` و`/api/auth/*` و`/api/catalog` و`/api/catalog/lookup` إلى Vercel Functions (`api/*.ts`) أو Next.js Route Handlers بنفس متغيرات البيئة (`SHEET_ID` و`SHEET_GID` و`ACCESS_CODE` و`NEXT_PUBLIC_COMPANY_NAME` و`COOKIE_SECRET`).
