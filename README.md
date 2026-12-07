# SMSRadar Analytics

Müstəqil analitika admin paneli. Stack: **React 19 (JavaScript, JSX `.js` fayllarında)**, Rsbuild/Rspack, Tailwind CSS 4, React Router, Vitest, oxlint. TypeScript istifadə olunmur.

Hazırda yalnız frontend var. Məlumat əlaqələndirilmiş mock-dan (DEMO, 01.06.2026 – bu gün; eyni gün üçün deterministik) gəlir. Backend sonra `AnalyticsService` müqaviləsinə ([docs/analytics/SERVICE_API.md](docs/analytics/SERVICE_API.md)) uyğun ayrıca adapter kimi qoşulacaq.

## Əmrlər

```bash
npm install
npm run dev         # http://localhost:5180 — mock auth (bütün icazələr), DEMO data
npm run build       # production build (dist/)
npm run lint        # oxlint
npm test            # Vitest (jsdom)
```

Windows-da testləri PowerShell-dən işlədin. Yük altında tam run bəzən timeout verir. Belə olsa, düşən testi ayrıca yoxlayın: `npx vitest run <fayl>`.

Production build mock auth-u ehtiva etmir. Real auth qoşulana qədər o, “Avtorizasiya xidməti hələ qoşulmayıb” göstərir.

## Səhifələr

| Menyu | Ünvan | Məzmun |
|---|---|---|
| Ümumi panel | `/analytics/dashboard` | 13 KPI kartı və qrafiklər, seçilmiş tarix intervalı üzrə |
| Ümumi statistika | `/analytics/users` | Hər istifadəçi bir sətir. Seçilmiş günə qədər bütün göstəricilər, filtrlər, Excel export, **Set → Log** |
| Abunəliklər | `/analytics/subscriptions` | Hər istifadəçinin xidmətlər üzrə abunəlik statusları, xülasə kartları |
| Abunəlik analitikası | `/analytics/subscription-analytics` | Premium / İmtahan abunəlik həyat dövrü: aktiv, keçmiş, qayıdan istifadəçilər, müddətlər, dayanma səbəbləri; siyahı, Info, Excel. Bütün panellərlə eyni istifadəçi bazası |

`/analytics/statistics` (köhnə Gündəlik statistika) `/analytics/users`-ə yönləndirilir. `/analytics/vehicles` və `/analytics/charges` menyuda yoxdur, Ümumi panel kartlarından açılır.

Ətraflı təsvir: [docs/analytics/CURRENT.md](docs/analytics/CURRENT.md).

## Sənədlər

Backend komandası üçün oxuma sırası:

1. [docs/analytics/CURRENT.md](docs/analytics/CURRENT.md) — **son versiya**: səhifələr, hesablama qaydaları, Set/Log, struktur, açıq məsələlər
2. [docs/analytics/SERVICE_API.md](docs/analytics/SERVICE_API.md) — servis müqaviləsi: metodlar, sorğu/cavab formaları, 31 gündəlik göstərici, data modelləri
3. [docs/analytics/SUBSCRIPTION_ANALYTICS.md](docs/analytics/SUBSCRIPTION_ANALYTICS.md) — Abunəlik analitikası: biznes qaydaları, kartlar, qrafiklər, backend inteqrasiyası (Variant A / B) və backend-in cavablandırmalı olduğu suallar

## Struktur (qısa)

Hər React komponenti öz adı ilə qovluqdadır (`Banner/index.js`). Qrup qovluğunun `index.js` faylı qrupdakı bütün komponentləri export edir:

```
src/modules/analytics/components/
  Banner/index.js
  DateInput/index.js
  DateInput/DateInput.test.js
  …
  index.js          export * from './Banner' …
```

Tam ağac və qaydalar: [CURRENT.md → Struktur](docs/analytics/CURRENT.md#struktur).
