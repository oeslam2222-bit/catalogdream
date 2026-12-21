# كتالوج مبيعات شركة دريم للتجارة والتوزيع

كتالوج منتجات عربي (RTL) مخصص لمندوبي المبيعات، يقرأ البيانات من Google Sheets بصيغة CSV من السيرفر فقط، ويدعم البحث الذكي الفوري، الفلترة، الترتيب، مشاركة الروابط، وتحميل النتائج كملف PDF منظم للطباعة (A4 – 3 أعمدة).

> **ملاحظة تقنية حول بيئة التشغيل:** يعمل هذا المشروع هنا على **Express + Vite + React** (`server.ts`) ليتوافق مع بيئة التشغيل الحالية، ويستخدم خطوط Google Fonts (`IBM Plex Sans Arabic`). يحتفظ التطبيق بنفس السلوك المطلوب: قراءة Google Sheet من السيرفر فقط، عرض الأصناف ذات صور Google Drive الصالحة فقط، كاش 60 ثانية، حماية كود الدخول بكوكي `HttpOnly` موقعة، ودعم العمل دون اتصال بعد أول تحميل (Offline-First عبر Service Worker مع مسح الكاش المحلي فوراً عند تسجيل الخروج).

## متغيرات البيئة

أنشئ ملف `.env` (أو اضبط المتغيرات في لوحة الاستضافة):

| المتغير | الوصف |
| --- | --- |
| `SHEET_ID` | معرّف ملف Google Sheet (من الرابط بين `/d/` و`/edit`) |
| `SHEET_GID` | رقم التبويب (افتراضي `0`) |
| `ACCESS_CODE` | كود دخول اختياري للمندوبين — إذا تُرك فارغاً يكون الكتالوج مفتوحاً |
| `NEXT_PUBLIC_COMPANY_NAME` | اسم الشركة المعروض أعلى الكتالوج والطباعة (أو ضع شعارك في `public/logo.svg`) |
| `COOKIE_SECRET` | اختياري — مفتاح توقيع الجلسات (يُولّد تلقائياً في الذاكرة إذا لم يُضبط) |

> عند تشغيل التطبيق محلياً أو في بيئة المعاينة قبل ضبط `SHEET_ID`، يقرأ السيرفر ملف CSV المرفوع محلياً (`public/assets/aistudio/____________________1fcad097`) من السيرفر فقط. لا يتضمن الكود أي منتجات تجريبية مخترعة.

## إعداد Google Sheet وصور Drive

1. اجعل مشاركة Google Sheet: **Anyone with the link — Viewer**.
2. تأكد من وجود الأعمدة التالية بأسمائها (بأي ترتيب):
   `الكود` | `اسم الصنف` | `العائلة` | `المجموعة` | `سعر البيع` | `لينك الصورة`
3. اجعل مشاركة فولدر صور Google Drive: **Anyone with the link — Viewer** حتى تظهر الصور عبر `thumbnail?id=...&sz=w400`.

## التشغيل محلياً

```bash
npm install
npm run dev      # يعمل على http://localhost:3000
```

الأوامر المتاحة:

```bash
npm test         # اختبارات الوحدة (CSV / Drive / البحث العربي / الترتيب)
npm run lint     # فحص TypeScript الصارم (tsc --noEmit)
npm run build    # بناء نسخة الإنتاج داخل dist/
npm start        # تشغيل سيرفر الإنتاج (server.ts)
```

## النشر على Vercel أو خادم Node.js

- **خادم Node.js / Cloud Run:** اضبط متغيرات البيئة أعلاه، ثم شغّل `npm run build` متبوعاً بـ `npm start`.
- **Vercel:** التطبيق حالياً يعتمد على Express (`server.ts`). للنشر على Vercel كدوال Serverless، يمكن نقل مسارات `/api/config` و`/api/auth/*` و`/api/catalog` إلى Vercel Functions (`api/*.ts`) أو إلى Route Handlers في Next.js App Router، مع ضبط نفس متغيرات البيئة (`SHEET_ID` و`SHEET_GID` و`ACCESS_CODE` و`NEXT_PUBLIC_COMPANY_NAME` و`COOKIE_SECRET`).
