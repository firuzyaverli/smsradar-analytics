# SMSRadar Analytics — son versiya

Tarix: 04.12.2026. Bu sənəd panelin cari vəziyyətini təsvir edir. Backend üçün: servis müqaviləsi [SERVICE_API.md](SERVICE_API.md)-də, Abunəlik analitikasının hesablama qaydaları [SUBSCRIPTION_ANALYTICS.md](SUBSCRIPTION_ANALYTICS.md)-dədir.

## Ümumi

- Frontend-only admin panel. Bütün məlumat `AnalyticsService` üzərindən gəlir. UI mock-u birbaşa oxumur.
- **DEMO** dataset: seed-li mock, 01.01.2026 – bu gün (Bakı vaxtı, proqram açılan an). Eyni gün üçün deterministikdir; testlər bu günü 03.12.2026-ya sabitləyir (`src/test/setup.js`). Gündəlik göstəricilər, istifadəçilər, abunəliklər və ödənişlər bir-birinə bağlıdır, ona görə səhifələr arası rəqəmlər üst-üstə düşür.
- Backend qoşulanda yalnız servis adapteri dəyişir: [SERVICE_API.md](SERVICE_API.md).
- Bütün tarixlər Asia/Baku təqvim günüdür.

## Tarix filtri (bütün proyekt)

- **"Son tarix" daxil deyil.** Son tarix 01.12 seçiləndə data 30.11 daxil olmaqla göstərilir.
- Hazır seçimlər: Bu gün, Dünən, Son 7 gün, Cari ay. Əl ilə daxil edilən interval "Xüsusi interval" kimi görünür.
- Sahələr boş olanda bütün DEMO intervalı götürülür.

## Səhifələr

### Ümumi panel — `/analytics/dashboard`

13 kart:

| Kart | Göstərici |
|---|---|
| Avtomobillər, Premium, İmtahan, Vəsiqələr | Seçilmiş intervalın son günündə aktiv və ümumi abunəliklər |
| Kart müştəriləri | Son günə qədər kart əlavə edənlər (kumulyativ) |
| Loto şansları | Son günə qədər uğurlu Premium ödənişlərinin sayı |
| Premium + İmtahan aktiv | Son gündə hər ikisi aktiv olan istifadəçilər |
| Avto hesabat | İnterval ərzində hesabat ödəniş cəhdləri: Uğurlu / Uğursuz / Cəmi cəhd. Klik — Abunəlik analitikası → Avto hesabat |
| Ümumi istifadəçilər | Son günə qədər qeydiyyatdan keçənlər |
| Yeni istifadəçilər | İnterval ərzində qeydiyyatdan keçənlər |
| Yeni avtomobil əlavələri | İnterval ərzində əlavə olunan avtomobillər |
| Aktivləşmə / Deaktivləşmə | İnterval ərzində abunəlik hadisələri |

Kartlar uyğun detal səhifəsini eyni filtrlərlə açır. Qrafiklər kartların altındadır.

**Qrafiklər = kartlar aylar üzrə** (08.12.2026): hər kartın öz qrafiki var, kartların sırası ilə. Hər qrafik kartla eyni metrikləri, adları və qaydaları istifadə edir (`metricValue`, `pages/Dashboard/cardCharts.js`). Aylar intervalın son gününədək son 12 təqvim ayıdır (datanın ilk ayından). Hover-də həmin ayın adı və kartdakı rəqəmlər görünür.
- **Vəziyyət kartları** ("… vəziyyəti": Avtomobillər, Premium, İmtahan, Vəsiqələr, Kart müştəriləri, Loto şansları, Premium + İmtahan aktiv, Ümumi istifadəçilər): sütun = **ayın son günündəki** dəyər. Son ayın sütunu intervalın son günüdür, yəni kartla eynidir. Xidmət qrafiklərində Aktiv / Deaktiv abunəliklər üst-üstə, hover-də Ümumi abunəliklər, Aktiv və Deaktiv. Ümumi istifadəçilər qrafikində (09.12.2026) Aktiv / Deaktiv istifadəçilər üst-üstə, hover-də Ümumi, Aktiv və Deaktiv; Deaktiv = ayın sonuna hesabı silinmiş (Silinib), Aktiv = Ümumi − Deaktiv.
- **İnterval kartları** (Avto hesabat, Yeni istifadəçilər, Yeni avtomobil əlavələri, Aktivləşən və Deaktiv olan abunəliklər): sütun = **ayın cəmi**; interval 1 yanvardan başlayanda 12 ayın cəmi kartdakı rəqəmdir. Avto hesabat: Uğurlu / Uğursuz üst-üstə, hover-də Cəmi cəhd.
- Bitməmiş ay hover-də "Ay hələ bitməyib — <gün> vəziyyəti" / "— <gün>-dək" ilə qeyd olunur. Günü olmayan ay "—" göstərir (kartdakı kimi əvvəlki günə keçid yoxdur), qrafik PARTIAL olur.
- Hər qrafikin öz rəngi var, kartın ikon tonuna yaxın (`CARD_CHART_COLORS`, `charts/palette.js`). İki hissəli qrafiklərdə Aktiv həmin rəngin tünd, Deaktiv isə açıq çalarıdır. Avto hesabatda Uğurlu yaşıl, Uğursuz çəhrayıdır.
- Mənbə: `getDailyMetrics` (kartlarla eyni), ona görə Excel (`imported`) datasında Excel-də olan metriklər üzrə qrafiklər də göstərilir; yalnız DEMO-da olan hissələr düşür.

Bunlardan sonra iki hadisə qrafiki qalır (`getDashboardMonthly`, ayın öz hadisələri, yalnız DEMO):

| Qrafik | Göstərici |
|---|---|
| Abunəlik statusları və əməliyyatları | Statuslar — son günün dairəvi diaqramı; Əməliyyatlar — seçilmiş xidmətin aylıq aktiv olan (Yeni / Qayıdan) və deaktiv olan (Silinib / Balans yoxdur) abunəlikləri |
| Charge əməliyyatları | **Müvəqqəti gizlədilib** (08.12.2026, kodda şərhə alınıb: `pages/Dashboard/index.js`). Uğurlu / Uğursuz charge cəhdləri |

Testlər: `pages/Dashboard/cardCharts.test.js` (son ay = kart, ay sonu dəyəri, ayların cəmi = interval kartı), `services/dashboardMonthly.test.js` (hadisələrin ay cəmi = gündəlik göstəricilər).

Statusların birləşdirilməsi (biznes qaydası):
- **Deaktiv** = Deaktiv + Ləğv edilib (deaktiv edilən abunəlik avtomatik silinir). Kartlardakı "Deaktiv abunəliklər", aylıq qrafiklərdəki "Silinib" və dairəvi diaqram bu qaydanı istifadə edir.
- Dairəvi diaqramda **Gözləmədə** ayrıca göstərilmir, **Balans yoxdur** ilə birləşdirilir. Diaqramda yalnız Aktiv, Balans yoxdur, Deaktiv qalır — SMSRadar-da "Naməlum" status yoxdur.

### Ümumi statistika — `/analytics/users`

Əvvəlki "İstifadəçilər" və "Gündəlik statistika" tabları bu səhifədə birləşib. Hər istifadəçi bir sətirdir. **Bütün rəqəmlər seçilmiş günə qədər** hesablanır: "Qeydiyyat tarixi" filtrinin "Son tarix" sahəsi, boşdursa bu gün.

| Sütun / filtr | Seçimlər | Mənası (seçilmiş gün üzrə) |
|---|---|---|
| Avtomobillər, Sürücülük vəsiqələri, İmtahan, Premium | Hamısı (filtrsiz), Aktiv, Balans yoxdur, Aktiv + Balans yoxdur | İstifadəçinin o gündəki **real abunəlik statusları**. Bir abunəlik olanda status, bir neçə olanda "2 aktiv / 3" göstərilir |
| Kart | Kart əlavə edənlər | O günə qədər kart əlavə edənlər, sonradan silsələr də |
| Avto hesabat | 3 AZN, 6 AZN | Həmin paketdən ən azı bir hesabat alanlar. Sütun: "3 AZN × 2 · 6 AZN × 1" |
| Loto şansları | Loto şansı | Ən azı bir şansı olanlar. Sütun: şans sayı, sıralana bilir |
| Status | Aktiv, Silinib | Hesab statusu |

Excel export cari filtrlərlə bütün sətirləri yazır.

#### Dəqiqlik zəmanəti

Başqa filtr seçilmədikdə, yəni qeydiyyat "başlanğıcdan" seçilmiş günə qədər olanda, səhifənin rəqəmləri həmin günün gündəlik göstəriciləri ilə **tam eynidir**. Bunu test yoxlayır (`services/detailService.test.js`, "exact: …"):

| Filtr | Bərabərdir |
|---|---|
| Avtomobillər = Aktiv / Aktiv + Balans yoxdur (Set dəyəri) | `vehicles_active` / həmin günün Aktiv + Balans yoxdur abunəlikləri (eyni qayda Vəsiqələr, İmtahan, Premium üçün) |
| İmtahan = Aktiv + Premium = Aktiv (sətir sayı) | `premium_exam_active_users` |
| Kart əlavə edənlər | `card_customers_total` |
| Avto hesabat 3 / 6 AZN (satılan hesabatların cəmi) | `auto_report_azn3` / `auto_report_azn6` |
| Loto şansları cəmi | `lottery_chances_total` |
| Filtrsiz sətir sayı | `users_total` |

#### Set → Log

"Log" tabı istifadəçinin gündəlik Excel cədvəlinin formasıdır. Sətirlər kateqoriyalardır, hər gün üçün **Aktiv | Hamısı** sütunları var. "Set" düyməsi cari filtrlərin nəticəsini bir xanaya yazır. Xana yalnız filtrlərdən müəyyən olunur:

| Filtr | Log xanası | Yazılan dəyər |
|---|---|---|
| Avtomobillər / Vəsiqələr / İmtahan / Premium = **Aktiv** | həmin sətir → **Aktiv** | aktiv **abunəliklərin** sayı |
| … = **Aktiv + Balans yoxdur** | həmin sətir → **Hamısı** | aktiv və balansı olmayan abunəliklərin sayı (silinənlər və gözləmədə olanlar daxil deyil) |
| Premium = Aktiv **və** İmtahan = Aktiv | Premium + İmtahan aktiv → Hamısı | istifadəçi sayı |
| Kart əlavə edənlər | Kart müştərilərinin sayı → Hamısı | istifadəçi sayı |
| Avto hesabat 3 / 6 AZN | öz sətri → Hamısı | satılan hesabatların sayı |
| Loto şansı | Shans sayı → Hamısı | şansların cəmi |

- Tarix: filtrin son günü. Eyni xanaya yenidən Set edəndə dialoq köhnə dəyəri göstərir və üzərinə yazır.
- Başqa statuslar (Deaktiv və s.), bir neçə sahənin birlikdə seçilməsi və ya heç bir sahənin seçilməməsi halında Set bağlıdır. Dialoq səbəbi dəqiq yazır.
- Hesab statusu filtri dəyəri azaldır, amma xananı dəyişmir.
- Bir sahəli sətirlərdə (Kart, Avto hesabat, Shans sayı, Premium + İmtahan aktiv) yalnız "Hamısı" var. "Aktiv" xanası "—" kimi göstərilir.
- Log hələlik brauzerdə saxlanılır (IndexedDB). Excel export var.

### Abunəliklər — `/analytics/subscriptions`

- Tablar: Avtomobillər (standart), Premium, İmtahan, Vəsiqələr. "Hamısı" tabı yoxdur: kartlar, cədvəl, sahələr və export yalnız seçilmiş xidmətə aiddir.
- **Avtomobillər** tabı: hər maşın abunəliyi bir sətir: User ID, Mobil (**tam nömrə**), Maşın nömrəsi, Status (intervalın son günü). Sətirlərin sayı "Ümumi" kartına bərabərdir. Excel export eyni sütunlarla çıxır. DEMO-da tam nömrələr sintetikdir: maskalı nömrənin gizli rəqəmləri User ID-dən doldurulur.
- Digər tablar: hər istifadəçi bir sətir, həmin xidmət üzrə statuslar.
- Bütün tablarda Mobil **tam nömrə** kimi `994XXXXXXXXX` formatında göstərilir (cədvəl və Excel).
- Cədvəllərdə yalnız **Aktiv** və **Balans yoxdur** statusunda olan abunəliklər göstərilir. Status filtri: Hamısı / Aktiv / Balans yoxdur. Kartlar bu filtrdən asılı deyil.
- Avto hesabat Abunəliklərdə yoxdur (abunəlik deyil): Ümumi paneldə, Ümumi statistikada və Abunəlik analitikasının öz tabındadır.
- Xülasə kartları iki qrupdadır:
  - **Bazadakı vəziyyət** (son gün): Ümumi (silinənlər daxil bütün abunəliklər), Aktiv, Ödəniş gözləyir (Balans yoxdur), Silinib (Deaktiv + Ləğv edilib).
  - **Seçilmiş interval ərzində**: Yeni abunə, Silinən (Deaktiv və ya Ləğv edilib statusuna keçənlər).
  - Deaktiv edilən abunəlik 5 dəqiqə sonra avtomatik silinir, ona görə Deaktiv və Ləğv edilib birlikdə "Silinib" sayılır.
  - Eynilik testlə yoxlanılır: silinib(başlanğıc) + silinən − bərpa olunan = silinib(son).

### Abunəlik analitikası — `/analytics/subscription-analytics`

Premium, İmtahan, Avtomobillər və Vəsiqələr abunəliklərinin həyat dövrü: kim aktivdir, kim çıxıb, kim qayıdıb, nə qədər qalıb, niyə dayandırıb.

- **Sayma vahidi:** Premium / İmtahan — istifadəçi; Avtomobillər / Vəsiqələr — abunəlik (hər maşın / vəsiqə ayrıca sətir, bir istifadəçinin bir neçəsi ola bilər). Bu tablarda "Ümumi abunəliklər", "Hazırda aktiv" = panelin `vehicles_active` / `licenses_active`-i; siyahıda Abunəlik ID və maşın / vəsiqə sütunları, axtarış onlara görə də işləyir.

- **Bütün panellərlə eyni baza** (06.12.2026): eyni istifadəçilər, abunəlik status dəyişiklikləri və ödənişlər. "Hazırda aktiv" = həmin gün Aktiv Premium / İmtahan abunəlikləri, "Ümumi istifadəçilər" = qeydiyyatdan keçənlər (testlə yoxlanılır). 01.01.2026-dan əvvəlki Premium / İmtahan tarixçəsi `mock/history.js`-dədir (vəziyyət tarixi 31.01.2024-dən). Excel (`imported`) üçün hesablanmır.
- Real qaydalara uyğundur: çıxış yalnız ödənişlidir, tarixçə tamdır, hər dayanmanın səbəbi var. "Naməlum" kateqoriyası boşdursa göstərilmir.
- Yuxarıda: **vəziyyət tarixi** (həmin günün sonu, Bakı vaxtı) və yeniləmə. Populyasiya filtri yoxdur: səhifə həmişə bütün istifadəçiləri / abunəlikləri göstərir (köhnə linkdəki `population` parametri atılır). Tablar: Premium, İmtahan, Avtomobillər, Vəsiqələr, Avto hesabat. Bütün seçimlər URL-dədir.
- **Avto hesabat** tabı: abunəlik deyil, birdəfəlik ödənişdir (maşın tarixçəsi, 3 AZN / 6 AZN). Ödəniş cəhdləri sayılır: Ümumi cəhd = Uğurlu + Uğursuz, Uğurlu = 3 AZN + 6 AZN. İstifadəçi kartları: hesabat alanlar, bir neçə alanlar, cəhd edib ala bilməyənlər. Qrafiklər: aylar üzrə (son 12 ay) və günlər üzrə (ay seçilir), hər ikisində Uğurlu / Uğursuz sütunları paketə görə. Hər rəqəm siyahı açır, Excel export var. Qaydalar: [SUBSCRIPTION_ANALYTICS.md §8](SUBSCRIPTION_ANALYTICS.md#8-avto-hesabat).
- **Ümumi istifadəçilər** kartı: ümumi say = Hazırda aktiv + Əvvəllər istifadə edib + Heç vaxt qoşulmayıb (faizlə).
- **6 kart** bir-birinin içindədir, toplanmır: "Ən azı bir dəfə istifadə edənlər" = aktiv + əvvəllər istifadə edib; "Bir dəfə istifadə edib, qayıtmayıb" keçmişlərin, "Qayıdıb yenidən aktiv olanlar" aktivlərin içindəndir. Hər kartın altında bu əlaqə yazılıb.
- **2 qrafik, hamısı son 12 ay üzrə — ayın içində baş verənlər** (təkrarlananlar birləşdirilib; hover-də yalnız həmin ayın və həmin qrafikin rəqəmləri, tarix yoxdur; aya klik = həmin ayın siyahısı): **aylıq hərəkət** (əsas, tam en: qeydiyyatdan keçən / aktiv olan — yeni, qayıdan / deaktiv olan — səbəbə görə; ay sonu aktiv və dəyişməsi) + kumulativ göstəricilər (tək tarixli, qrafikdən yuxarıda), deaktiv olanlar — neçə dəfə istifadə edib. Müddət bölgülü qrafiklər (nə qədər müddət, fasilə) aylıq görünüşdə məntiqsiz olduğu üçün silinib.
- **Drill-down:** kart, qrafik sütunu və ya kateqoriya düyməsi siyahı açır; siyahının cəmi klik edilən rəqəmə bərabərdir (eyni qayda). Sütunlar: User ID, tam mobil, seqment, dövr sayı, tarixlər, səbəb. Axtarış (User ID / mobil), sıralama, səhifələmə, Excel export (tam nömrə, limit 100 000). **Info:** dövrlər, fasilələr, ödəniş cəhdləri.
- İcazələr: səhifə `analytics.view`; siyahı və Info `analytics.view_details`; export əlavə olaraq `analytics.export`.
- Biznes qaydaları: pul çıxıb → aktiv; pul çıxmayıb (Balans yoxdur / Gözləmədə) → çıxış yoxdur, dövr bitir; deaktiv = silinib; yenidən aktivləşmə (özü və ya call center) yeni dövr başladır.
- Ətraflı qaydalar və backend müqaviləsi: [SUBSCRIPTION_ANALYTICS.md](SUBSCRIPTION_ANALYTICS.md).

### Menyuda olmayan səhifələr

- `/analytics/vehicles`: avtomobil əlavələri, Ümumi panelin "Yeni avtomobil əlavələri" kartından açılır.
- `/analytics/charges`: ödəniş cəhdləri, yalnız birbaşa ünvanla açılır.

## Hesablama qaydaları

- **Loto şansı:** hər uğurlu Premium ödənişi bir şans verir. Seçilmiş günə qədər yığılır.
- **Kart müştəriləri:** o günə qədər kart əlavə etmiş istifadəçilər (kumulyativ). Həm panel kartı, həm Ümumi statistika bu qaydanı istifadə edir.
- **Abunəlik sayları** (Log-da Avtomobillər və s.) istifadəçi yox, abunəlik sayıdır. 3 maşını olan istifadəçi 3 kimi sayılır, Excel-dəki "Avtomobillərin sayı" kimi.
- **Snapshot və axın:** snapshot göstəricilər intervalın son gününə aiddir, axın göstəriciləri interval ərzindəki cəmdir.

## İcazələr

`analytics.view` (panel, Abunəlik analitikası), `analytics.view_details` (detal səhifələri, Abunəlik analitikasında siyahı və Info), `analytics.export` (Excel export), `analytics.import` (hazırda UI-da istifadə olunmur). Dev rejimində mock auth bütün icazələri verir.

## Struktur

```
src/
  main.js                     giriş nöqtəsi
  index.css                   Tailwind + tokenlər
  app/
    AppProviders/index.js
    index.js                  barrel
  test/                       setup.js (jsdom, ApexCharts stub), renderApp.js
  modules/analytics/
    components/               ümumi UI komponentləri
      Banner/index.js  Calendar/  ChartCard/  DataTable/  DateInput/ (+ DateInput.test.js)
      DateRangeFilter/  FilterInputs/  KpiCard/  Modal/  PageHeader/  Pagination/
      RefreshButton/  StatCard/  StateViews/  StatusLabel/
      index.js                barrel: export * from './Banner' …
    layouts/                  AnalyticsLayout/, AnalyticsSidebar/, index.js
    pages/
      AccessDenied/  NotFound/  PageScaffold/  index.js (bu üçünün barrel-i)
      Dashboard/              index.js (səhifə), QueryCharts/, cards.js
      Users/                  Ümumi statistika: index.js, setTarget.js (Set qaydaları), badges.js
      Subscriptions/  Vehicles/  Charges/
      SubscriptionAnalytics/  Abunəlik analitikası: index.js, LifecycleDrawer/, UserTimeline/, model.js
      detail/                 detal səhifələrinin ortaq hissəsi: DetailList/, SummaryStrip/, detailModel.js, serviceStatus.js, index.js
    charts/                   ApexChart/ (+ lazy apexCore.js), options, palette, series, tables, index.js
    log/                      LogView/, SetDialog/, logModel.js, logWorkbook.js, index.js
    permissions/              AppAuthProvider/, MockAuthProvider/, PermissionContext/, RequirePermission/, index.js
    services/                 analyticsService.js (DEMO adapter), demoDetail.js, detailQueries.js, types.js (sort açarları), ServiceContext/
      lifecycle/              Abunəlik analitikası: periods.js, durations.js, lifecycle.js, service.js, reconcile.js
    registry/                 enums.js, labels.js (AZ mətnlər), metrics.js (metrik registry), lifecycleMetrics.js (kartlar, qrafiklər)
    mock/                     generator.js, config.js, prng.js, history.js (01.01.2026-dan əvvəlki abunəlik tarixçəsi)
    storage/                  db.js (IndexedDB: Log, IMPORTED)
    excel/                    workbook.js (ExcelJS, lazy), download.js
    hooks/  utils/  dataset/  routes/  styles/
```

### Konvensiyalar

- **Komponent = qovluq.** `Ad/index.js` komponentin özüdür. Testi də həmin qovluqdadır: `Ad/Ad.test.js`.
- **Qrup barrel-i.** `components/index.js`, `layouts/index.js` və digər qrup faylları qrupdakı bütün komponentləri `export *` ilə export edir.
  - Qrupdan kənarda barrel-dən import edin: `import { Banner, Modal } from '../../components'`.
  - Qrupun içində qonşu qovluğa birbaşa müraciət edin: `import { Modal } from '../Modal'`. Bu, dövri importun qarşısını alır.
- Səhifələr (`pages/Dashboard` və s.) `routes/lazyPages.js` vasitəsilə lazy yüklənir. Onları barrel-ə **əlavə etməyin**, əks halda code splitting pozulur.
- Qeyri-komponent modullar (`cards.js`, `logModel.js`, `utils/*`) adi fayl kimi qalır.
- `package.json`-dakı `sideEffects` sahəsi barrel-lərin tree-shaking-i üçündür. Yan təsirli yeni fayl, məsələn qlobal CSS, əlavə olunarsa, ora yazılmalıdır.
- Üslub: tək dırnaq, nöqtəli vergül yoxdur, 2 boşluq. Prettier konfiqurasiyası yoxdur, onu işlətməyin.
- JSX `.js` fayllarındadır, `.jsx` istifadə olunmur:
  - Rsbuild bunu özü dəstəkləyir;
  - Vitest üçün `vitest.config.mjs`-də `jsx-in-js` plugin-i var;
  - `@/` alias-ı `jsconfig.json`-dadır (redaktor üçün).

## Testlər

- 32 test faylı, 467 test.
- Əsas yoxlamalar:
  - səhifələr arası rəqəm eyniliyi (`routes/consistency.test.js`);
  - Ümumi statistikanın gündəlik göstəricilərlə dəqiq eyniliyi və Set/Log qaydaları (`log/logModel.test.js`, `pages/detail/DetailPages.test.js`);
  - tarix qaydaları və URL filtrləri;
  - Abunəlik analitikası: kart = qrafik = siyahı eyniliyi, xam datadan müstəqil hesablama ilə yoxlama, vəziyyət tarixi kəsimi, export (`services/lifecycle/*.test.js`, `pages/SubscriptionAnalytics/*.test.js`).

## Son dəyişikliklər

- **Ümumi panel aylar üzrə (08.12.2026):** bütün zaman qrafikləri son 12 ay üzrədir, hər ay öz hadisələri ilə (`getDashboardMonthly`, `pages/Dashboard/monthlyCharts.js`, ortaq köməkçi `charts/monthly.js`). Köhnə gündəlik qrafik kodu (`TimeChart`, `timeChartOptions`, `timeTable`, `build*` funksiyaları) silindi. DEMO bazası 12 ayı əhatə etsin deyə **01.01.2026**-dan başlayır (əvvəl 01.06.2026; bütün panellərin rəqəmləri dəyişdi, eyni bazadan). Generator sürətləndirildi (eyni nəticə): status kodları `Uint8Array`-də, gündəlik saylar yalnız dəyişən abunəliklərlə yenilənir. Testlər `maxWorkers: '25%'` ilə işləyir.
- **Ümumi panel qrafikləri = kartlar (08.12.2026):** hər kartın öz aylıq qrafiki var (12 kart qrafiki + statuslar = 13 qrafik; Premium + İmtahan aktiv və Charge əməliyyatları qrafikləri müvəqqəti gizlədilib — kodda şərhə alınıb, Premium + İmtahan kartı qalır: `HIDDEN_CARD_CHARTS`). Vəziyyət kartlarında sütun ayın son günündəki dəyərdir, interval kartlarında ayın cəmidir; son ay kartla eynidir. Əvvəlki "ayın hadisələri" qrafikləri (Kart müştəriləri, Loto, Premium + İmtahan, xidmətlər) bu qrafiklərlə əvəz olundu; Avto hesabat qrafiki paket əvəzinə Uğurlu / Uğursuz göstərir. Qrafiklər Excel datasında da işləyir.
- **"Naməlum" yoxdur (08.12.2026):** SMSRadar-da Naməlum status yoxdur — abunəlik Aktiv, Balans yoxdur və ya Deaktivdir, ödəniş (charge) isə Uğurlu və ya Uğursuzdur. Demo bazadan və filtrlərdən çıxarıldı: charge statusları Gözləmədə / Naməlum, Naməlum platforma, ödəniş metodu, əlavə növü, "Naməlum xəta" və abunəlik statusu. "Charge əməliyyatları" qrafikində yalnız Uğurlu və Uğursuz qalır.
- **Avto hesabat (08.12.2026):** istifadəçinin sabit paketi əvəzinə **ödəniş cəhdləri** kimi qurulub. Bir istifadəçi bir neçə maşın yoxlaya bilər, uğurlu və uğursuz cəhdlər ayrıca sayılır. Abunəlik analitikasına 5-ci tab əlavə olundu; Ümumi paneldə kart və qrafik interval cəhdlərini göstərir. Metrik açarları `auto_report_*`, Log sətirləri `AUTO_REPORT_*`, URL parametri `report`. Log-da Avto hesabat xanalarının dəyəri satılan hesabatların sayıdır; əvvəl yazılmış günlər yenidən Set edilməlidir.
- **Avtomobillər / Vəsiqələr (06.12.2026):** Abunəlik analitikasına iki tab əlavə olundu; abunəlik üzrə sayılır (`LIFECYCLE_UNITS`), rəqəmlər paneldəki aktiv / ümumi abunəliklərlə eynidir (testlə yoxlanılır).
- **Bir baza (06.12.2026):** Abunəlik analitikası ayrıca `lifecycleDemo` bazasından deyil, bütün panellərin istifadə etdiyi bazadan hesablanır (`services/lifecycle/source.js`). Abunəlik hadisələrinə `initiatedBy` (USER / ADMIN / SYSTEM) əlavə olundu; müddəti bitən abunəlik real sistemdəki kimi **Balans yoxdur** olur (əvvəl Deaktiv idi). 01.06.2026-dan əvvəlki Premium / İmtahan tarixçəsi `mock/history.js`-də yaradılır.
- **Abunəlik analitikası** bölməsi əlavə olundu (menyuda 4-cü bənd, ayrıca `lifecycleDemo` bazası).
  - Real sistemə uyğunlaşdırıldı: pulsuz çıxış, natamam tarixçə və "Naməlum" ssenariləri demo bazadan çıxarıldı.
  - "Ümumi istifadəçilər" kartı və kartlar arası əlaqə izahları əlavə olundu.
  - Ümumi hissələrə kiçik əlavələr: `Modal`-da geniş drawer (`size="xl"`), `CategoryBarChart` (uzun etiketlər iki sətrə bölünür), `DonutChart`-da klik (`onSelect`).
  - Mövcud üç səhifənin rəqəmləri dəyişməyib.
- **Ümumi statistika** (keçmiş "İstifadəçilər" + "Gündəlik statistika"): statuslar abunəliklərdən gəlir; Kart, Loto şansları və Avto hesabat filtrləri; Set → Log.
- **Abunəliklər:** hər istifadəçi bir sətir, tam nömrə, yalnız Aktiv / Balans yoxdur.
- **"Son tarix" daxil deyil** qaydası bütün proyektdə tətbiq olunur.
- Excel import UI-ı silindi; IMPORTED infrastrukturu yalnız servis səviyyəsində qalır.
- **TypeScript → JavaScript**, komponentlər qovluq + `index.js` + barrel strukturundadır. Köhnə etap hesabatları (PHASE0–5) silindi.

## Açıq məsələlər

1. **Backend adapteri** [SERVICE_API.md](SERVICE_API.md) müqaviləsinə uyğun yazılmalıdır. Endpoint adları təsdiqlənməyib. UI-ın çağırmadığı metodlar (siyahısı orada) ilk mərhələdə yazılmaya bilər.
2. **Statusun dəqiqliyi.** Ümumi statistikadakı statuslar seçilmiş günə aiddir. Backend həmin gün üçün abunəlik snapshot-unu verməlidir.
3. **Log** hələ brauzerdə saxlanılır. Komanda üçün backend saxlanması lazımdır.
4. **IMPORTED dataset.** Import UI-ı olmadığı üçün bu kod artıq lazımsızdır. Backend gəldikdən sonra tam silinə bilər.
5. **Log-dakı köhnə dəyərlər** köhnə qaydalarla yazılıb. Lazım olan günləri yenidən Set etmək lazımdır.
6. **Abunəlik analitikası API-si:** backend ya lifecycle metodlarını özü hesablamalı, ya da abunəlik intervallarını və ödəniş cəhdlərini verməlidir ([SUBSCRIPTION_ANALYTICS.md §6](SUBSCRIPTION_ANALYTICS.md#6-backend-inteqrasiyası)). Analitika panellərlə eyni abunəlik status dəyişikliklərindən (`SubscriptionEvent` + `initiatedBy`) hesablanır. 04.12.2026 cavabına görə status tarixçəsi saxlanılmır — onda bu hadisələr backend-də abunəlik qeydlərindən və ödənişlərdən bərpa olunub verilməlidir (panellərin aktivləşmə / deaktivləşmə sayları üçün də). Açıq suallar: abunəliyi kimin sildiyi yazılırmı, uğursuz ödənişdən sonra çıxış nə vaxt kəsilir.
