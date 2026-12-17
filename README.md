# SMSRadar Analytics

Müstəqil analitika admin paneli. Stack: **React 19 (JavaScript, JSX `.js` fayllarında)**, Rsbuild/Rspack, Tailwind CSS 4, React Router, Vitest, oxlint. TypeScript istifadə olunmur.

Hazırda yalnız frontend var. Məlumat bir istifadəçi bazasından — əlaqələndirilmiş mock-dan (DEMO, 01.01.2026 – bu gün, canlı: indiki dəqiqəyə qədər) gəlir. Backend sonra `AnalyticsService` müqaviləsinə ([PROJECT_STATE.md §11](docs/analytics/PROJECT_STATE.md#11-servis-müqaviləsi-analyticsservice)) uyğun ayrıca adapter kimi qoşulacaq.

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
| Abunəliklər | `/analytics/subscriptions` | Avtomobillər, Premium, İmtahan, Vəsiqələr: statuslar və xülasə kartları |
| Abunəlik analitikası | `/analytics/subscription-analytics` | Premium, İmtahan, Avtomobillər, Vəsiqələr abunəlik həyat dövrü və Avto hesabat; hər tab Ümumi istifadəçilərdən başlayır; siyahı, Info, Excel |
| Charge analitikası | `/analytics/charge-analytics` | Uğurlu abunəlik ödənişlərinin virtual balans, operator balansı və kart üzrə bölgüsü |

`/analytics/vehicles`, `/analytics/events` və `/analytics/charges` menyuda yoxdur, kartlardan açılır.

Ətraflı təsvir: [docs/analytics/PROJECT_STATE.md](docs/analytics/PROJECT_STATE.md).

## Sənədlər

Bir sənəd: [docs/analytics/PROJECT_STATE.md](docs/analytics/PROJECT_STATE.md) — **cari vəziyyət**: biznes qaydaları, səhifələr, hesablamalar, Set/Log, backend inteqrasiyası (Variant A / B), struktur, açıq məsələlər və §11-də servis müqaviləsi (metodlar, sorğu/cavab formaları, gündəlik göstəricilər, data modelləri).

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

Tam ağac və qaydalar: [PROJECT_STATE.md → Struktur](docs/analytics/PROJECT_STATE.md#8-struktur).
