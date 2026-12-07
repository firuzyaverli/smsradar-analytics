# AnalyticsService müqaviləsi

UI məlumatı yalnız bu servisdən alır (`services/ServiceContext` → `useAnalyticsService()`). Hazırkı implementasiya DEMO mock adapteridir (`services/analyticsService.js`). Backend adapteri eyni metodları eyni formada qaytarmalıdır. Səhifələr dəyişmir.

Proyekt JavaScript-ə keçdiyi üçün tiplər koddan silinib. Bu sənəd müqavilənin tək mənbəyidir. Aşağıda TypeScript sintaksisi yalnız formaları göstərmək üçündür.

Endpoint adları təsdiqlənməyib. Ümumi qaydalar:

- ID-lər sətirdir.
- Ani vaxtlar ISO 8601 UTC formatındadır.
- `CalendarDate` = `'YYYY-MM-DD'` (Asia/Baku günü).
- Telefon: köhnə detal siyahılarında `maskedPhone`. Abunəliklər və Abunəlik analitikası **tam nömrə** (`phone`, `994XXXXXXXXX`) qaytarır — bölməni yalnız sahibi görür (qərar 04.12.2026).

## Ümumi formalar

```ts
ServiceResult<T> = {
  availability: 'SUCCESS' | 'EMPTY' | 'PARTIAL' | 'UNAVAILABLE'
  data: T
  generatedAt: string | null   // data nə vaxt hazırlanıb
  fetchedAt: string            // klient nə vaxt alıb
}

Page<T> = {
  rows: T[]
  total: number                       // bütün filtrlənmiş sətirlər
  sums?: Record<string, number>       // BÜTÜN filtrlənmiş sətirlər üzrə cəmlər (yalnız cari səhifə yox)
}

RangeQuery = { dataset: 'demo' | 'imported', from: CalendarDate, to: CalendarDate }   // from və to daxil

ListQuery<S> = RangeQuery & {
  page?: number, pageSize?: number, sortBy?: S, sortOrder?: 'asc' | 'desc',
  search?: string,   // ID-lər, telefonun görünən rəqəmləri, DQN üzrə sərbəst mətn
  phone?: string     // maskalanmış telefonun görünən rəqəmləri
}
```

`search`, `phone` və `plate` həssas sahələrdir. UI onları URL-də və ya yaddaşda saxlamır, yalnız sorğuda göndərir.

> UI-da "Son tarix" daxil deyil: 01.12 seçiləndə servisə `to = '2026-11-30'` gedir. Servis səviyyəsində `to` həmişə daxildir.

## Metodlar

### Gündəlik göstəricilər və qrafiklər

| Metod | Sorğu | Cavab |
|---|---|---|
| `getDailyMetrics` | `RangeQuery & { metricKeys?: string[] }` | `ServiceResult<DailyMetric[]>` |
| `getDatasetBounds` | `dataset` | `{ first, last } \| null` (data olan ilk və son gün, `CalendarDate`) |
| `getUniqueIntervalCounts` ¹ | `RangeQuery` | `ServiceResult<Record<metricKey, number \| null>>`. UNIQUE_FLOW göstəricilərinin bütün interval üzrə distinct sayı (gündəlik unikalların cəmi deyil) |
| `getSubscriptionStatusDistribution` | `{ dataset, date, service }` | `ServiceResult<Partial<Record<SubscriptionStatus, number>>>` |
| `getSubscriptionEventSeries` | `RangeQuery & { service }` | `ServiceResult<{ date, counts: { activation, deactivation } \| null }[]>` |
| `getChargeStatusSeries` | `RangeQuery` | `ServiceResult<{ date, counts: Record<ChargeStatus, number> \| null }[]>` |

Gündəlik göstəricilər (`registry/metrics.js`, 31 açar). `SNAPSHOT` = günün sonundakı vəziyyət, `FLOW` = gün ərzindəki hadisələrin sayı, `UNIQUE_FLOW` = gün ərzində distinct say (günlər üzrə toplanmır).

| Açar | Ad | Tip | Vahid | Mənası |
|---|---|---|---|---|
| `vehicles_active` | Avtomobillər — aktiv abunəliklər | SNAPSHOT | SUBSCRIPTION | Günün sonuna ACTIVE statusunda olan abunəliklər. |
| `vehicles_inactive` | Avtomobillər — deaktiv abunəliklər | SNAPSHOT | SUBSCRIPTION | Günün sonuna Deaktiv və ya Ləğv edilib (silinmiş) statusunda olan abunəliklər. |
| `vehicles_total` | Avtomobillər — ümumi abunəliklər | SNAPSHOT | SUBSCRIPTION | Günün sonuna mövcud olan bütün statuslarda abunəliklər. |
| `premium_active` | Premium — aktiv abunəliklər | SNAPSHOT | SUBSCRIPTION | Günün sonuna ACTIVE statusunda olan abunəliklər. |
| `premium_inactive` | Premium — deaktiv abunəliklər | SNAPSHOT | SUBSCRIPTION | Günün sonuna Deaktiv və ya Ləğv edilib (silinmiş) statusunda olan abunəliklər. |
| `premium_total` | Premium — ümumi abunəliklər | SNAPSHOT | SUBSCRIPTION | Günün sonuna mövcud olan bütün statuslarda abunəliklər. |
| `exam_active` | İmtahan — aktiv abunəliklər | SNAPSHOT | SUBSCRIPTION | Günün sonuna ACTIVE statusunda olan abunəliklər. |
| `exam_inactive` | İmtahan — deaktiv abunəliklər | SNAPSHOT | SUBSCRIPTION | Günün sonuna Deaktiv və ya Ləğv edilib (silinmiş) statusunda olan abunəliklər. |
| `exam_total` | İmtahan — ümumi abunəliklər | SNAPSHOT | SUBSCRIPTION | Günün sonuna mövcud olan bütün statuslarda abunəliklər. |
| `licenses_active` | Vəsiqələr — aktiv abunəliklər | SNAPSHOT | SUBSCRIPTION | Günün sonuna ACTIVE statusunda olan abunəliklər. |
| `licenses_inactive` | Vəsiqələr — deaktiv abunəliklər | SNAPSHOT | SUBSCRIPTION | Günün sonuna Deaktiv və ya Ləğv edilib (silinmiş) statusunda olan abunəliklər. |
| `licenses_total` | Vəsiqələr — ümumi abunəliklər | SNAPSHOT | SUBSCRIPTION | Günün sonuna mövcud olan bütün statuslarda abunəliklər. |
| `card_customers_total` | Kart müştəriləri | SNAPSHOT | USER | Günün sonuna qədər kart əlavə etmiş distinct istifadəçilər (sonradan silsələr də). |
| `accident_history_azn3` | Qəza tarixçəsi — 3 AZN | SNAPSHOT | USER | Günün sonuna qeydiyyatda olan, 3 AZN-lik Qəza tarixçəsi paketi olan istifadəçilər. |
| `accident_history_azn6` | Qəza tarixçəsi — 6 AZN | SNAPSHOT | USER | Günün sonuna qeydiyyatda olan, 6 AZN-lik Qəza tarixçəsi paketi olan istifadəçilər. |
| `accident_history_total` | Qəza tarixçəsi — cəmi (3 + 6 AZN) | SNAPSHOT | USER | 3 AZN + 6 AZN paketli istifadəçilərin cəmi (Excel-də "Qəza tarixçəsi sayı"). |
| `lottery_chances_total` | Loto şansları | SNAPSHOT | CHANCE | Gün sonuna mövcud şanslar. |
| `premium_exam_active_users` | Premium + İmtahan aktiv | SNAPSHOT | USER | Premium və İmtahan abunəliyi eyni anda aktiv olan distinct istifadəçilər (iki sayın cəmi deyil). |
| `users_total` | Ümumi istifadəçilər | SNAPSHOT | USER | Günün sonuna qeydiyyatda olan bütün istifadəçilər (İstifadəçilər siyahısı ilə eyni). |
| `new_users` | Yeni istifadəçilər | FLOW | USER | İlk uğurlu qeydiyyat. |
| `vehicle_additions` | Yeni avtomobil əlavələri | FLOW | EVENT | SMSRadar qarajına uğurlu əlavə (dövlət qeydiyyatı deyil). |
| `unique_vehicle_users` | Avtomobil əlavə edən unikal istifadəçilər | UNIQUE_FLOW | USER | İnterval üzrə distinct User ID. |
| `unique_vehicles_added` | Unikal avtomobillər | UNIQUE_FLOW | VEHICLE | İnterval üzrə distinct Vehicle ID (DQN deyil). |
| `new_subscriptions` | Yeni abunəliklər | FLOW | SUBSCRIPTION | Yeni Subscription ID üzrə yaradılma. |
| `activated_subscriptions` | Aktivləşən abunəliklər | FLOW | EVENT | Qeyri-ACTIVE → ACTIVE keçidləri (ilk aktivləşmə və reaktivasiya). |
| `deactivated_subscriptions` | Deaktiv olan abunəliklər | FLOW | EVENT | ACTIVE → qeyri-ACTIVE keçidləri. |
| `reactivated_subscriptions` | Yenidən aktivləşən abunəliklər | FLOW | EVENT | Əvvəllər aktiv olmuş abunəliyin təkrar aktivləşməsi. |
| `charge_attempts` | Charge cəhdləri | FLOW | TRANSACTION | Transaction ID üzrə dedupe edilmiş cəhdlər. |
| `successful_charges` | Uğurlu charge-lar | FLOW | TRANSACTION | SUCCESS statuslu cəhdlər. |
| `failed_charges` | Uğursuz charge-lar | FLOW | TRANSACTION | FAILED statuslu cəhdlər. |
| `unique_charged_subscriptions` | Uğurla charge olunan unikal abunəliklər | UNIQUE_FLOW | SUBSCRIPTION | Yalnız SUCCESS cəhdlər üzrə distinct Subscription ID. |

¹ Hazırkı UI bu metodu çağırmır (bax: [UI-ın istifadə etmədiyi metodlar](#ui-ın-istifadə-etmədiyi-metodlar)).

### Ümumi statistika — `getUserRegistrations(q)`

```ts
q = ListQuery<'registeredAt' | 'userId' | 'lotteryChances'> & {
  platform?, userId?,
  services?: Partial<Record<'VEHICLES' | 'LICENSES' | 'EXAM' | 'PREMIUM', ServiceFilter>>,
  //   ServiceFilter = 'ACTIVE' | 'NO_BALANCE' | 'OPEN' — o xidmətdə `to` günü həmin statusda abunəliyi olanlar (OPEN: Aktiv və ya Balans yoxdur)
  accountStatus?: 'ACTIVE' | 'DELETED',
  accidentHistory?: 'AZN_3' | 'AZN_6',
  card?: 'ADDED',        // `to`-ya qədər kart əlavə edənlər (sonradan silsə də)
  lottery?: 'WITH',      // `to`-ya qədər ən azı bir Loto şansı olanlar
}
// from / to: qeydiyyat tarixi intervalı; bütün göstəricilər `to` gününə görə hesablanır.

→ ServiceResult<Page<UserListRow>>

UserListRow = {
  userId, maskedPhone, platform, registeredAt,
  operator: 'AZERCELL' | 'BAKCELL' | 'NAR' | …,
  accountStatus, accidentHistory: 'AZN_3' | 'AZN_6' | null,
  lotteryChances: number,                       // `to` daxil olmaqla uğurlu Premium ödənişlərinin sayı
  hasCard: boolean,                             // `to`-ya qədər kart əlavə edib
  services: Record<Service, SubscriptionStatus[]>   // `to` günündəki abunəlik statusları (gündəlik snapshot ilə eyni)
}

sums = {
  lotteryChances: number,     // bütün filtrlənmiş istifadəçilərin şansları
  VEHICLES, LICENSES, EXAM, PREMIUM: number
  //   hər xidmət üçün filtrin saydığı abunəliklər (filtr yoxdursa, hamısı)
  //   başqa filtr olmadıqda = həmin günün `<xidmət>_active` / `<xidmət>_total` göstəricisi
}
```

Set → Log dəyərləri bu `sums` və `total` sahələrindən götürülür ([CURRENT.md → Set → Log](CURRENT.md#set--log)).

### Abunəliklər və digər detal siyahıları

| Metod | Sorğu (ListQuery + filtrlər) | Sıra |
|---|---|---|
| `getSubscriptionUsers` | `service?`, `accidentHistory?`, `userId?`, `statuses?: SubscriptionStatus[]` (yalnız bu statuslar; heç biri olmayan istifadəçi düşür). Sort: `userId` | `{ userId, maskedPhone, phone, date, services: Record<Service, SubscriptionStatus[]>, accidentHistory }` (`phone` tam nömrədir; telefon filtri tam nömrəyə görə işləyir). `to` günü üzrə |
| `getVehicleSubscriptions` | `userId?`, `phone?`, `plate?`, `statuses?: SubscriptionStatus[]` (axtarış: User ID / telefon / maşın nömrəsi). Sort: `userId` | `{ subscriptionId, userId, phone, plate, status, date }`: hər VEHICLES abunəliyi bir sətir, `phone` **tam nömrədir** (maskasız). `to` günü üzrə |
| `getSubscriptionStatuses` ¹ | `service?`, `status?`, `subscriptionId?`, `userId?` | `SubscriptionStatusSnapshot & { object, maskedPhone }` |
| `getSubscriptionEvents` ¹ | `service?`, `status?`, `eventType?`, `eventGroup?`, `subscriptionId?`, `userId?` | `SubscriptionEvent` |
| `getVehicleAdditions` | `platform?`, `status?`, `vehicleId?`, `userId?`, `plate?` | `VehicleAdded` |
| `getChargeAttempts` | `service?`, `status?`, `method?`, `subscriptionId?`, `transactionId?`, `userId?` | `ChargeAttempt` (`transactionId` üzrə dublikatsız) |

Xülasə kartları (cədvəl filtrlərindən asılı deyil; `null` = interval tam əhatə olunmayıb, heç vaxt qismən cəm qaytarılmır):

| Metod | Cavab |
|---|---|
| `getUserSummary(RangeQuery)` ¹ | `{ total, android, ios, other }` |
| `getVehicleSummary(RangeQuery)` | `{ additions, uniqueUsers, uniqueVehicles }` |
| `getSubscriptionSummary(RangeQuery & { service? })` | `{ total, active, noBalance, deleted, inactive }` (son gün; `deleted` = INACTIVE + CANCELLED, `total` = silinənlər daxil bütün abunəliklər) + `{ created, deletions, activated, deactivated }` (interval; `deletions` = silinmiş olmayan statusdan INACTIVE/CANCELLED-ə keçid) |
| `getChargeSummary(RangeQuery)` | `{ attempts, successful, failed, uniqueSuccessfulSubscriptions }` |

Əlavə ¹: `getUserInfo({ dataset, userId, asOf })`, `getSubscriptionInfo(RangeQuery & { subscriptionId })`.

IMPORTED dataset üçün detal metodları `availability: 'UNAVAILABLE'` qaytarır.

### Abunəlik analitikası (lifecycle)

Bütün panellərlə eyni baza: `demo` (istifadəçilər, abunəlik status dəyişiklikləri, ödənişlər; vəziyyət tarixi 30.06.2024–03.12.2026; Premium, İmtahan, Avtomobillər, Vəsiqələr). Premium / İmtahan istifadəçi üzrə sayılır, Avtomobillər / Vəsiqələr abunəlik üzrə (hər maşın / vəsiqə bir sətir; "Ümumi" = əlavə olunan abunəliklər, "qeydiyyat" = abunəliyin `createdAt`-i). `imported` (Excel) abunəlik tarixçəsi olmadığı üçün `UNAVAILABLE` qaytarır — demo fallback yoxdur. Mənbə müqaviləsi: [SUBSCRIPTION_ANALYTICS.md §6](SUBSCRIPTION_ANALYTICS.md#6-backend-inteqrasiyası).

```ts
LifecycleQuery = {
  dataset: 'demo',
  service: 'PREMIUM' | 'EXAM' | 'VEHICLES' | 'LICENSES',   // vahid: PREMIUM / EXAM = istifadəçi, VEHICLES / LICENSES = abunəlik
  asOf: CalendarDate,                 // vəziyyət tarixi: həmin günün sonu (növbəti gün 00:00 Asia/Baku, daxil deyil)
  population?: 'ALL' | 'EVER_PAID',   // default ALL
}
```

| Metod | Əlavə sorğu | Cavab (`data`) |
|---|---|---|
| `getLifecycleSummary` | — | `{ population, total, segments: { ACTIVE, FORMER, NEVER_SUBSCRIBED, UNKNOWN }, cards: Record<cardId, { availability: 'SUCCESS' \| 'NOT_APPLICABLE', value }> }` |
| `getActiveSubscriberTenure` | `tenureMode?: 'firstActivation' \| 'currentContinuous' \| 'totalActive'` | `{ mode, total, buckets: { id, label, count }[] }` |
| `getCumulativeActivationMetrics` | — | `{ total, buckets }` (üst-üstə düşür: LAST_1M ⊂ … ⊂ LAST_12M; LAST_12M + OLDER_1Y + UNKNOWN = aktiv) |
| `getUserBaseDistribution` | — | `{ total, buckets }` (ACTIVE / FORMER / NEVER_SUBSCRIBED / UNKNOWN) |
| `getFormerSubscriberFrequency` | — | `{ total, buckets }` (P1, P2, P3_PLUS, UNKNOWN) |
| `getSubscriptionDurationDistribution` | `completedDurationMode?: 'lastCompletedPeriod' \| 'firstPeriod' \| 'totalActive'` | `{ mode, total, buckets }` |
| `getChurnRecencyDistribution` | — | `{ total, buckets }` |
| `getDeactivationReasonDistribution` | — | `{ total, buckets }` (USER_CANCELLED, NO_BALANCE — Balans yoxdur, ADMIN_DEACTIVATED, OTHER, UNKNOWN) |
| `getActiveSubscriberComposition` | — | `{ total, buckets }` (FIRST_PERIOD / RETURNING / UNKNOWN) |
| `getChartTrend` | `chartId`: `monthlyFlow`, `frequencyFlow` | `{ months: { month: 'YYYY-MM', buckets: { id, label, count }[], activeEnd, activeStart, partial }[] }` (`partial` = vəziyyət tarixinin ayı və ay hələ bitməyib) — son 12 təqvim ayı, hər ayda baş verən hadisələr (cari ay vəziyyət tarixinədək). Kateqoriyaların qrupu (`REGISTERED` / `ACTIVATED` / `DEACTIVATED`) registry-dədir. `activeEnd` = ay sonu aktiv (`chartId: 'monthly'`, `categoryId: 'ACTIVE_END'`), `activeStart` = əvvəlki ayın `activeEnd`-i. Siyahı: `getLifecycleUsers({ chartId, categoryId, mode: 'YYYY-MM' })`. Başqa `chartId` → `UNAVAILABLE` |
| `getMonthlyMovement` | — | `{ months: { month: 'YYYY-MM', REGISTERED, ACTIVATED, NEW, RETURNING, STOPPED, stopReasons: Record<EndReason, number>, ACTIVE_END, activeStart }[] }` (`ACTIVATED` = NEW və ya RETURNING, istifadəçi bir dəfə; `stopReasons` cəmi = STOPPED, ayda bitən son dövrün səbəbi) — vəziyyət tarixinin ayı daxil son 12 təqvim ayı (tarixçədən əvvəlki aylar yoxdur; cari ay vəziyyət tarixinədək). İstifadəçi sayıdır, hadisə sayı deyil. `activeStart` = əvvəlki ayın `ACTIVE_END`-i. Siyahı: `chartId: 'monthly'`, `categoryId`, `mode: 'YYYY-MM'` |
| `getLifecycleUsers` | `cardId` (`total` və ya 6 kartdan biri) **və ya** `chartId + categoryId + mode?`; `search?` (User ID / telefon; abunəlik vahidində həm də Abunəlik ID / maşın nömrəsi / vəsiqə), `sort?: { key, dir }`, `limit?` (≤ 100 001), `offset?` | `{ rows: UserSubscriptionLifecycle[], total }` — `total` klik edilən rəqəmə bərabərdir |
| `getUserSubscriptionTimeline` | `rowId` (köhnə: `userId`) | `{ lifecycle, periods, pauses, charges }` — yalnız vəziyyət tarixinə qədər; abunəlik vahidində ödənişlər yalnız həmin abunəliyindir |

Bucket-lərin dəqiq hədləri və hər qrafikin bazası: [SUBSCRIPTION_ANALYTICS.md → Qrafiklər](SUBSCRIPTION_ANALYTICS.md#4-qrafiklər). `UNKNOWN` və `OTHER` real datada boş qalır; UI boş "Naməlum"u göstərmir.

Kartlar (`cardId`): `active`, `everUsed` (= active + former), `former`, `neverSubscribed` (yalnız ALL; başqa populyasiyada NOT_APPLICABLE), `singlePeriodInactive` (former-in içindən), `returningActive` (active-in içindən).

```ts
UserSubscriptionLifecycle = {
  rowId,                     // sətrin açarı: PREMIUM / EXAM → userId, VEHICLES / LICENSES → subscriptionId
  subscriptionId?, subscriptionDisplay?,   // yalnız abunəlik vahidində (maşın nömrəsi / vəsiqə)
  userId, service, phone, registeredAt,    // abunəlik vahidində registeredAt = abunəliyin createdAt-i
  accessStatus: 'ACTIVE' | 'INACTIVE' | 'UNKNOWN',
  lifecycleSegment: 'ACTIVE' | 'FORMER' | 'NEVER_SUBSCRIBED' | 'UNKNOWN',
  billingStatus, subscriptionIds,
  firstActivatedAt, lastActivatedAt, lastDeactivatedAt,          // ISO | null
  subscriptionPeriodCount, completedPeriodCount,                 // number | null (null = məlum deyil, 0 deyil)
  currentActiveDurationMs, totalActiveDurationMs, firstPeriodDurationMs,
  lastCompletedPeriodDurationMs, timeSinceStopMs, timeSinceFirstActivationMs,   // number | null
  successfulChargeCount, lastChargeAt, hasEverPaid, hasConfirmedReactivation,
  lastDeactivationReason: EndReason | null,
}
```

Hesablama qaydaları, backend-in verməli olduğu xam məlumat (abunəlik intervalları, ödəniş cəhdləri) və statusların intervala çevrilməsi: [SUBSCRIPTION_ANALYTICS.md](SUBSCRIPTION_ANALYTICS.md) (§1–4 qaydalar, §6 backend inteqrasiyası).

### Log (Set)

| Metod | Təsvir |
|---|---|
| `listLogCells(dataset)` | Bütün xanalar |
| `saveLogCell(cell)` | Eyni kateqoriya + gün + sütun üzərinə yazılır |
| `deleteLogCells({ dataset, date?, category?, column? })` | Bütün verilmiş sahələrə uyğun xanaları silir |

```ts
LogCell = {
  datasetId, date: CalendarDate,
  category: 'VEHICLES' | 'PREMIUM_USERS' | 'EXAM' | 'DRIVING_LICENSES' | 'CARD_CUSTOMERS'
          | 'ACCIDENT_HISTORY_AZN3' | 'ACCIDENT_HISTORY_AZN6' | 'CHANCE' | 'PREMIUM_EXAM_ACTIVE',
  column: 'ACTIVE' | 'ALL',
  value: number,
  filters: string,     // dəyəri yaradan filtrlərin mətni (xananın tooltip-i)
  savedAt: string
}
```

Hazırda IndexedDB-də saxlanılır. Backend gələndə server saxlanmasına keçməlidir.

### Import (yalnız servis səviyyəsində, UI yoxdur)

`importDailyMetrics(rows, { policy, overrides? })`, `previewImportConflicts(rows)`: IMPORTED dataset üçün gündəlik göstəricilər. UI-dan silinib. Backend gəldikdən sonra bu metodlar müqavilədən çıxarıla bilər.

### UI-ın istifadə etmədiyi metodlar

Bu metodlar mock adapterdə var, amma hazırkı səhifələr onları çağırmır. Backend onları **ilk mərhələdə yazmaya bilər**:

- `getUniqueIntervalCounts`
- `getSubscriptionStatuses`, `getSubscriptionEvents`
- `getUserSummary`, `getUserInfo`, `getSubscriptionInfo`
- `importDailyMetrics`, `previewImportConflicts`

Backend-in mütləq verməli olduğu metodlar: gündəlik göstəricilər və qrafiklər (`getDailyMetrics`, `getDatasetBounds`, `getSubscriptionStatusDistribution`, `getSubscriptionEventSeries`, `getChargeStatusSeries`), `getUserRegistrations`, `getSubscriptionUsers`, `getVehicleSubscriptions`, `getVehicleAdditions`, `getChargeAttempts`, xülasələr (`getVehicleSummary`, `getSubscriptionSummary`, `getChargeSummary`), Log metodları və Abunəlik analitikası metodları (və ya Variant B-də onların xam datası).

## Data modelləri

```ts
DailyMetric = { datasetId, date, metricKey, service: Service | '', value: number | null, source, updatedAt }

Subscription = { subscriptionId, userId, service, object: { kind, id, display }, createdAt }
SubscriptionStatusSnapshot = { date, subscriptionId, userId, service, status }
SubscriptionEvent = {
  eventId, subscriptionId, userId, maskedPhone, service, object,
  eventType: 'SUBSCRIPTION_CREATED' | 'SUBSCRIPTION_ACTIVATED' | 'SUBSCRIPTION_REACTIVATED'
           | 'SUBSCRIPTION_DEACTIVATED' | 'SUBSCRIPTION_EXPIRED' | 'SUBSCRIPTION_CANCELLED',
  previousStatus: SubscriptionStatus | null, status, occurredAt,
  initiatedBy: 'USER' | 'ADMIN' | 'SYSTEM'   // kim dəyişib: istifadəçi, admin / call center, ödəniş sistemi
}
// SUBSCRIPTION_EXPIRED (müddət bitib) → status NO_BALANCE (Balans yoxdur), real sistemdəki kimi.
VehicleAdded = { eventId, vehicleId, userId, maskedPhone, plate, subscriptionId, platform, status, addedAt, additionType }
ChargeAttempt = { transactionId, subscriptionId, userId, maskedPhone, service, status, method, chargedAt, errorCode?, errorMessage? }
```

Enum dəyərləri və AZ adları: `registry/enums.js`, `registry/labels.js`.

- `Service` = `VEHICLES | PREMIUM | EXAM | LICENSES`.
- `SubscriptionStatus` = `ACTIVE | INACTIVE | NO_BALANCE | PENDING | CANCELLED | UNKNOWN`.
