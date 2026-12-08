# Abunəlik analitikası — hesablama qaydaları və backend müqaviləsi

Tarix: 04.12.2026. Səhifə: `/analytics/subscription-analytics` (menyuda "Abunəlik analitikası").
Servis metodlarının formaları: [SERVICE_API.md → Abunəlik analitikası](SERVICE_API.md#abunəlik-analitikası-lifecycle).

Premium, İmtahan, Avtomobillər və Vəsiqələr abunəliklərinin həyat dövrünü göstərir: kim aktivdir, kim çıxıb, kim qayıdıb, nə qədər qalıb, niyə dayandırıb. 5-ci tab — **Avto hesabat** — abunəlik deyil, birdəfəlik ödənişdir; onun qaydaları [§8](#8-avto-hesabat)-dədir.

**Sayma vahidi (06.12.2026):**

| Xidmət | Bir sətir = | "Ümumi" | "Hazırda aktiv" = panelin |
|---|---|---|---|
| Premium, İmtahan (`unit: 'USER'`) | istifadəçi (bir açıq abunəliyi olur) | Ümumi istifadəçilər — qeydiyyatdan keçənlər (`users_total`) | `premium_active` / `exam_active` |
| Avtomobillər, Vəsiqələr (`unit: 'SUBSCRIPTION'`) | abunəlik (bir maşın / vəsiqə; istifadəçinin bir neçəsi ola bilər) | Ümumi abunəliklər — həmin günədək əlavə olunanlar (`vehicles_total` / `licenses_total`) | `vehicles_active` / `licenses_active` |

Abunəlik vahidində "qeydiyyat" = abunəliyin əlavə olunma tarixi (`createdAt`), "Heç vaxt qoşulmayıb" = əlavə olunub, heç vaxt Aktiv olmayıb. Qalan bütün qaydalar (dövr, fasilə, səbəb, aylıq hərəkət) eynidir — sadəcə vahid abunəlikdir. Vahid `LIFECYCLE_UNITS`-dədir (registry), mətnlər `lifecycleTextsOf(service)`-dən gəlir.

## 1. Biznes qaydaları

| Real hal | Hesablamada mənası |
|---|---|
| Pul çıxıb | **Aktiv**: xidmətə çıxış var, interval açıqdır |
| Pul çıxmayıb (**Balans yoxdur**; **Gözləmədə** da bura aiddir) | Çıxış yoxdur, interval bitir. Səbəb `NO_BALANCE` (kartdan alınmayıb və ya balans çatmayıb — eyni status) |
| İstifadəçi deaktiv edib | Deaktiv = **silinib**. Interval bitir, səbəb `USER_CANCELLED` |
| Call center / admin deaktiv edib | Interval bitir, səbəb `ADMIN_DEACTIVATED` |
| İmtahan paketi / müddət bitib, yenilənməyib | Pul çıxmayıb → `NO_BALANCE` (Balans yoxdur) |
| Yenidən aktivləşmə (istifadəçi özü və ya call center) | **Yeni interval → yeni dövr** |
| Premium / İmtahan | Bir istifadəçinin eyni xidmətdə eyni anda yalnız bir açıq abunəliyi olur |
| Avtomobillər / Vəsiqələr | İstifadəçinin bir neçə maşın / vəsiqə abunəliyi ola bilər — hər biri ayrıca sətirdir |

Real sistemdə olmayan hallar hesablamaya daxil edilmir:
- pulsuz çıxış (sınaq, promo, hədiyyə, admin tərəfindən verilən) — çıxış həmişə ödənişlidir;
- natamam tarixçə — tarixçə qeydiyyatdan bu günə tamdır;
- dəqiq olmayan vaxt — vaxtlar saniyə dəqiqliyindədir.

Hesablama kodu belə məlumat gəlsə də düzgün işləyir: rəqəm uydurulmur, istifadəçi "Naməlum" kateqoriyasına düşür. "Naməlum" yalnız boş olmayanda göstərilir.

## 2. Əsas anlayışlar

- **Vəziyyət tarixi (as-of):** seçilmiş günün sonu = növbəti gün 00:00 Asia/Baku (daxil deyil). Bu andan sonrakı hadisələr nəzərə alınmır. İcazə verilən aralıq: bazanın ilk qeydiyyatı (31.01.2024) – bu gün.
- **Interval:** bir abunəliyin xidmətə çıxış verdiyi vaxt, `[startedAt, endedAt)`. Aktivdirsə `endedAt = null`.
- **Aktivlik dövrü:** bir istifadəçinin bir xidmətdə fasiləsiz çıxış müddəti.
  - Üst-üstə düşən və ya bitişik intervallar (köhnənin sonu = yenisinin başlanğıcı, məsələn ID dəyişməsi, yenilənmə, İmtahan paketinin dərhal uzadılması) **bir dövrdür**.
  - İstənilən real fasilə, hətta bir neçə dəqiqə, **yeni dövr** başladır.
  - Dövrün dayanma səbəbi = ən son bitən intervalın səbəbi.
- **Ödəniş ≠ çıxış:** ödəniş cəhdləri ayrıca faktdır. Uğursuz cəhd özü-özlüyündə çıxışı bitirmir — çıxışın bitməsi intervalın bitməsidir. Bitmədən əvvəlki güzəşt müddəti (grace) intervalın içindədir.

### Seqment (hər istifadəçi + xidmət üçün biri)

| Seqment | Şərt |
|---|---|
| `ACTIVE` — Hazırda aktiv | Vəziyyət tarixində açıq dövr var |
| `FORMER` — Əvvəllər istifadə edib | Aktiv deyil, ən azı bir dövrü olub |
| `NEVER_SUBSCRIBED` — Heç vaxt istifadə etməyib | Aktiv deyil, heç bir dövrü olmayıb |
| `UNKNOWN` — Naməlum | Yalnız tarixçə natamam olanda (real sistemdə gözlənilmir) |

**Ümumi istifadəçilər** = vəziyyət tarixinədək qeydiyyatdan keçmiş bütün istifadəçilər = ACTIVE + FORMER + NEVER_SUBSCRIBED (+ UNKNOWN).

### Populyasiya

Səhifədə populyasiya filtri yoxdur — UI həmişə `ALL` göndərir. `EVER_PAID` yalnız servis müqaviləsində qalır.

| Dəyər | Kimlər |
|---|---|
| `ALL` (default) | Bütün istifadəçilər |
| `EVER_PAID` | Ən azı bir ödənişli intervalı olanlar (= xidmətdən istifadə edənlər) |

## 3. Kartlar

| Kart (`cardId`) | Şərt | Əlaqə |
|---|---|---|
| Ümumi istifadəçilər (`total`) | Populyasiyadakı hamı | = aktiv + keçmiş + heç qoşulmayan |
| Hazırda aktiv (`active`) | ACTIVE | ümumi sayın hissəsi |
| Ən azı bir dəfə istifadə edənlər (`everUsed`) | ≥ 1 dövr | = active + former |
| Əvvəllər istifadə edib, hazırda aktiv deyil (`former`) | FORMER | ümumi sayın hissəsi |
| Heç vaxt istifadə etməyənlər (`neverSubscribed`) | NEVER_SUBSCRIBED; yalnız `ALL`-da, başqa populyasiyada `NOT_APPLICABLE` | ümumi sayın hissəsi |
| Bir dəfə istifadə edib, qayıtmayıb (`singlePeriodInactive`) | FORMER və dövr sayı = 1 | former-in içindən |
| Qayıdıb yenidən aktiv olanlar (`returningActive`) | ACTIVE və əvvəlki dövrü bitib (≥ 2 dövr) | active-in içindən |

Kartlar bir-birinin içindədir, **toplanmır**. UI hər kartın altında bu əlaqəni yazır.

## 4. Qrafiklər

Bütün müddət hədləri: 1 gün = 24 saat, 1 ay = 30 gün, 1 il = 365 gün. Hər aralıqda alt sərhəd daxildir, üst sərhəd daxil deyil: `[min, max)`.

**Ekranda hər qrafik son 12 ay üzrədir və ayın İÇİNDƏ baş verənləri göstərir** (06.12.2026; tarixə görə vəziyyət yox). Hər ay üçün qrafikin qrupları (Qeydiyyatdan keçən / Aktiv olan / Deaktiv olan) ayrıca sütundur, qrupun kateqoriyaları üst-üstə yığılır. Hover yalnız həmin ayın və həmin qrafikin rəqəmlərini göstərir (qrup cəmi + hissələri), başlıqda yalnız ay adı var. Aya klik — həmin ayın siyahısı (`chartId` + `categoryId` + `mode: 'YYYY-MM'`). Qrafiklər (təkrarlananlar birləşdirilib, 06.12.2026): **Aylıq hərəkət** (`monthlyFlow`, əsas qrafik, tam en: qeydiyyatdan keçən; aktiv olan = yeni / qayıdan; deaktiv olan — səbəbə görə; hover-də və cədvəldə ay sonu aktiv və dəyişməsi; altında kumulativ göstəricilər); **Deaktiv olanlar — neçə dəfə** (`frequencyFlow`: bitən dövr istifadəçinin neçənci dövrü idi). Silinənlər: `tenureFlow`, `userBaseFlow`, `deactivationReasonFlow`, `compositionFlow` və ayrıca aylıq hərəkət kartı — hamısı `monthlyFlow`-un təkrarı idi; `completedDurationFlow`, `churnRecencyFlow` — müddət bölgüləri ("2+ il", "6–12 ay") aylıq qrafikdə məntiqsizdir. İstifadəçi hər kateqoriyada ayda bir dəfə sayılır (ayda bir neçə hadisə varsa — sonuncusu). Aşağıdakı tək tarixli qrafiklər (cədvəl) API-də qalır; kumulativ göstəricilər ekranda tək tarixlidir.

| # | Qrafik (`chartId`) | Baza | Kateqoriyalar |
|---|---|---|---|
| 1 | Aktivlərin xidmətdə olma müddəti (`tenure`) | ACTIVE | 0–30 gün, 1–3 ay, 3–6 ay, 6–12 ay, 1–2 il, 2–3 il, 3+ il |
| 1a | Kumulativ göstəricilər (`cumulative`) | ACTIVE, ilk aktivləşmədən bəri | Son 1 / 3 / 6 / 12 ay, 1 il və daha əvvəl. **Üst-üstə düşür**: Son 12 ay + 1 il və daha əvvəl = aktivlər |
| 1b | Aylıq hərəkət — API (`monthly`, `mode` = ay `YYYY-MM`; ekranda `monthlyFlow`) | Seçilmiş populyasiya | Hər ay: qeydiyyatdan keçən; aktiv olan = yeni (ilk dövrü həmin ay başlayıb) **və ya** qayıdan (istifadəçi bir dəfə; ilk dəfə qoşulub həmin ay qayıdıbsa — yeni); deaktiv olan (dövrü bitib); ay sonu aktiv. Ayda həm aktiv olub, həm deaktiv olubsa: ayı aktivsiz başlayıb aktiv bitiribsə — yalnız aktiv olan, aktiv başlayıb aktivsiz bitiribsə — yalnız deaktiv olan, eyni vəziyyətdə başlayıb-bitibsə — hər ikisi. Beləliklə **ay sonu aktiv − ay əvvəli aktiv = aktiv olan − deaktiv olan** (dəqiq, testlə yoxlanılır). Cari ayın sonu = vəziyyət tarixi |
| 2 | İstifadəçi bazasının bölgüsü (`userBase`) | Hamı | ACTIVE, FORMER, NEVER_SUBSCRIBED |
| 3 | Keçmişlər — neçə dəfə istifadə edib (`frequency`) | FORMER | 1, 2, 3–5, 6–10, 11+ dövr |
| 4 | Keçmişlər — nə qədər müddət istifadə edib (`completedDuration`) | FORMER | <1 gün, 1–7 gün, 7–30 gün, 1–3 ay, 3–6 ay, 6–12 ay, 1–2 il, 2+ il |
| 5 | Dayandırandan bəri keçən müddət (`churnRecency`) | FORMER | 0–7 gün, 7–30 gün, 1–3 ay, 3–6 ay, 6–12 ay, 1–2 il, 2+ il |
| 6 | Son dayanmanın səbəbi (`deactivationReason`) | FORMER | USER_CANCELLED, NO_BALANCE (Balans yoxdur), ADMIN_DEACTIVATED (+ `OTHER` naməlum səbəb kodu üçün) |
| 7 | Aktivlərin tərkibi (`composition`) | ACTIVE | İlk dövründə olanlar (`FIRST_PERIOD`), qayıdıb aktiv olanlar (`RETURNING`) |

Hesablama rejimləri (`mode`):

| Qrafik | Rejim | Nə ölçülür |
|---|---|---|
| 1 (`tenureMode`) | `firstActivation` (default) | İlk aktivləşmədən vəziyyət tarixinə qədər |
| | `currentContinuous` | Cari fasiləsiz dövrün uzunluğu |
| | `totalActive` | Bütün dövrlərin cəmi |
| 4 (`completedDurationMode`) | `lastCompletedPeriod` (default) | Son bitmiş dövrün uzunluğu |
| | `firstPeriod` | İlk dövrün uzunluğu |
| | `totalActive` | Bütün dövrlərin cəmi |

Yoxlanılan bərabərliklər (testlərlə):
- Qrafik 2 = ümumi; ACTIVE / FORMER / NEVER_SUBSCRIBED = kartlar.
- Qrafik 1, 7 və kumulativ (12 ay + köhnə) = "Hazırda aktiv" kartı.
- Qrafik 1b: son ayın "ay sonu aktiv"i = "Hazırda aktiv" kartı; hər ayın əvvəli = əvvəlki ayın sonu.
- Qrafik 3, 4, 5, 6 = "Əvvəllər istifadə edib" kartı; qrafik 3-ün "1 dəfə" sütunu = "Bir dəfə istifadə edib, qayıtmayıb" kartı.
- Hər kartın və sütunun siyahısının cəmi = klik edilən rəqəm.
- "Hazırda aktiv" = xam intervallardan müstəqil sayılmış açıq intervalların sayı.

## 5. Siyahı (drill-down), Info, export

- Kart, qrafik sütunu və ya kateqoriya düyməsi siyahı açır (`getLifecycleUsers`). Kart və qrafiklə **eyni qayda** işlədilir.
- Sütunlar: User ID, Mobil (tam nömrə `994XXXXXXXXX`), Seqment, Dövr sayı, İlk aktivləşmə, Son aktivləşmə, Son dayanma, Səbəb.
- Axtarış: User ID və ya mobil. Axtarış URL-ə yazılmır. Sıralama, səhifələmə (10 / 20 / 50 / 100).
- **Info** (`getUserSubscriptionTimeline`): xülasə, aktivlik dövrləri (başlanğıc, son, müddət, səbəb), aralarındakı fasilələr, ödəniş cəhdləri (tarix, status, səbəb; məbləğ yoxdur) — yalnız vəziyyət tarixinə qədər.
- **Excel export:** bütün siyahı (yalnız cari səhifə yox), tam nömrə, "Məlumat" vərəqi (xidmət, vəziyyət tarixi, rejim, sətir sayı). Limit 100 000 sətir.
- İcazələr: səhifə — `analytics.view`; siyahı və Info — `analytics.view_details`; export — əlavə olaraq `analytics.export`.

## 6. Backend inteqrasiyası

**Bir baza (06.12.2026).** SMSRadar-da bir istifadəçi bazası var və bütün panellər ondan hesablanır. Abunəlik analitikası da həmin bazadan gəlir: eyni istifadəçilər, eyni abunəlik status dəyişiklikləri, eyni ödəniş cəhdləri (`dataset: 'demo'`; ayrıca `lifecycleDemo` bazası silinib). Nəticədə rəqəmlər digər panellərlə üst-üstə düşür və testlə yoxlanılır:

- Premium / İmtahan "Hazırda aktiv" = həmin gün Aktiv Premium / İmtahan abunəlikləri (`premium_active` / `exam_active`; istifadəçinin bir açıq abunəliyi olur);
- Avtomobillər / Vəsiqələr "Hazırda aktiv" = həmin gün Aktiv abunəliklər (`vehicles_active` / `licenses_active`), "Ümumi abunəliklər" = həmin günədək əlavə olunanlar (`vehicles_total` / `licenses_total`);
- "Ümumi istifadəçilər" (Bütün istifadəçilər) = həmin günədək qeydiyyatdan keçənlər (`users_total`).

Demo bazada 01.01.2026-dan əvvəlki abunəliklərin yalnız həmin günkü statusu var idi; onların əvvəlki tarixçəsi `mock/history.js`-də bu statusla uyğun yaradılır (ayrı seed — panellərin rəqəmləri dəyişmir). Real bazada tarixçə onsuz da var. Vəziyyət tarixi: bazanın ilk qeydiyyatı (31.01.2024) – bu gün. UI yalnız servis metodlarını çağırır, ona görə backend qoşulanda səhifə dəyişmir. İki yol var:

### Variant A — aqreqatları backend hesablayır (tövsiyə olunur)

[SERVICE_API.md](SERVICE_API.md#abunəlik-analitikası-lifecycle)-dəki metodlar eyni sorğu və eyni cavab formatı ilə (`{ availability, data, generatedAt, fetchedAt }`). Qaydalar bu sənədin 1–5-ci bölmələrindədir. Mənbə — panellərin istifadə etdiyi eyni cədvəllər.

### Variant B — backend xam məlumatı verir, hesablama frontend-də qalır

`services/lifecycle/source.js` → `lifecycleSourceOf({ users, events, charges, historyFrom, referenceDate, generatedAt })`. Bu, panellərin özlərinin istifadə etdiyi obyektlərdir (SERVICE_API.md "Entity-lər"):

| Obyekt | Sahələr |
|---|---|
| İstifadəçi (silinmiş hesablar daxil) | `userId`, `phone` (`994XXXXXXXXX`), `maskedPhone`, `registeredAt` (ISO 8601, saniyə dəqiqliyi) |
| Abunəlik status dəyişikliyi (`SubscriptionEvent`) — **bütün tarixçə**, panelin tarix aralığı yox | `subscriptionId`, `userId`, `service`, `eventType`, `previousStatus`, `status`, `occurredAt`, `initiatedBy` (`USER` / `ADMIN` — admin, call center / `SYSTEM` — ödəniş sistemi) |
| Ödəniş cəhdi (`ChargeAttempt`) | `transactionId`, `subscriptionId`, `userId`, `service`, `chargedAt`, `status`, `errorCode` |

Çıxış intervalı = abunəlik **Aktiv** olduğu müddət (pul çıxıb). Aktivdən çıxanda bağlanır, səbəb statusdan və onu kimin etdiyindən gəlir:

| Aktivdən sonra status | `initiatedBy` | Dayanma səbəbi |
|---|---|---|
| Balans yoxdur (`NO_BALANCE`) — müddət bitib, kartdan / balansdan pul çıxmayıb | `SYSTEM` | `NO_BALANCE` |
| Deaktiv / Ləğv (`INACTIVE` / `CANCELLED`, silinir) | `ADMIN` | `ADMIN_DEACTIVATED` |
| Deaktiv / Ləğv | `USER` | `USER_CANCELLED` |

Sonrakı Aktiv (özü və ya call center bərpa edib) yeni interval açır. Adapter sabitləri: `accessType = 'PAID'`, `precision = 'SECOND'`, tarixçə `COMPLETE` (qeydiyyatdan bu günə). Performans (demo baza: ~17 000 istifadəçi, 01.01.2026-dan): baza ~0,5 s, bir xidmət + tarix üçün bütün kartlar və qrafiklər ~0,05 s. Daha böyük bazada Variant A seçilməlidir.

**Status tarixçəsi saxlanılmırsa** (04.12.2026 cavabı), eyni `events` aşağıdakı "Intervalların bərpası" qaydası ilə abunəlik qeydlərindən və ödəniş cəhdlərindən backend-də qurulub verilməlidir. Bu, panellərin "Hadisələr" siyahısı və aktivləşmə / deaktivləşmə sayları üçün də eyni dərəcədə lazımdır — hər ikisi eyni mənbədən gəlməlidir.

### Cavablar (04.12.2026)

| Sual | Cavab | Nəticə |
|---|---|---|
| Status tarixçəsi saxlanılırmı? | **Xeyr** | İntervallar birbaşa oxuna bilmir, aşağıdakı qayda ilə bərpa olunur |
| Silinmiş abunəliklərin qeydi qalırmı? | **Bəli** | "Əvvəllər istifadə edib" və qayıdış sayları hesablana bilir |
| Silinmiş hesablar "Ümumi istifadəçilər"ə daxildirmi? | **Bəli** | Hazırkı qayda ilə eynidir |
| Dayanma səbəbi hardan götürülür? | Açıqdır | Aşağıya bax |

### Intervalların bərpası (status tarixçəsi olmadan)

Hər abunəlik qeydində `createdAt` və silinibsə `deletedAt` var. Yenidən aktivləşmə yeni abunəlik qeydi yaradır, çünki deaktiv edilən abunəlik silinir. Qeydin içindəki "Balans yoxdur" fasilələri ödəniş cəhdlərindən tapılır:

1. Interval uğurlu ödənişlə açılır.
2. Uğursuz ödəniş (balans yoxdur / kart) intervalı həmin anda bağlayır. Səbəb `NO_BALANCE` (Balans yoxdur) olur; balans və ya kart xəta kodu ödənişdə qalır.
3. Sonrakı uğurlu ödəniş yeni interval açır.
4. Abunəlik silinəndə (`deletedAt`) açıq interval bağlanır.

Backend-in təsdiqləməli olduğu məqamlar:
- Uğursuz ödənişdən sonra çıxış dərhal kəsilirmi, yoxsa təkrar cəhdlər (retry) bitənə qədər qalır?
- Premium-da bir uğurlu ödəniş neçə gün çıxış verir (gündəlik, aylıq)? Bu, ödəniş gəlmədikdə intervalın harada bitdiyini müəyyən edir.

Əgər bu qayda kifayət qədər dəqiq olmasa, alternativ yol var: status dəyişikliklərini bundan sonra ayrıca cədvəldə yazmağa başlamaq. Bu halda analitika yalnız həmin tarixdən etibarən tam dəqiq olur.

### Dayanma səbəbi

Dayanma səbəbi **istifadəçinin xidmətə çıxışının niyə kəsildiyidir**. Qrafik 6 bunu göstərir, siyahıdakı "Səbəb" sütunu da oradan gəlir:

| Səbəb | Real hal | Mənbə |
|---|---|---|
| `USER_CANCELLED` | İstifadəçi abunəliyi özü deaktiv edib (abunəlik silinir) | abunəliyi kim silib |
| `ADMIN_DEACTIVATED` | Call center / admin deaktiv edib | abunəliyi kim silib |
| `NO_BALANCE` | **Balans yoxdur** — pul çıxmayıb. Müddəti / paketi bitib və yenilənməyib, kartdan ödəniş alınmayıb, balans çatmayıb — real sistemdə hamısı eyni statusdur (06.12.2026) | uğursuz ödəniş (xəta kodu — balans və ya kart — ödənişin özündə qalır) |

`OTHER` — tanınmayan kod, `UNKNOWN` — məlum deyil; real datada boşdur.

**Açıq sual:** abunəlik silinəndə onu kimin sildiyi (istifadəçi özü və ya call center — `initiatedBy`) bazada yazılırmı? Yazılmırsa, bu iki səbəb vahid "Deaktiv edilib" kateqoriyasında birləşdiriləcək.

## 7. Kod

| Fayl | Nə edir |
|---|---|
| `services/lifecycle/source.js` | Bazadan (istifadəçilər, status dəyişiklikləri, ödənişlər) intervallar — backend müqaviləsi; demo üçün `demoLifecycleSource` |
| `mock/history.js` | Demo bazanın 01.01.2026-dan əvvəlki Premium / İmtahan / Avtomobil / Vəsiqə tarixçəsi (ayrı seed) |
| `services/lifecycle/periods.js` | Vəziyyət tarixi kəsimi, intervalların dövrlərə birləşdirilməsi, dayanma səbəbi |
| `services/lifecycle/durations.js` | Müddət aralıqları, kumulativ göstəricilər |
| `services/lifecycle/lifecycle.js` | Bir istifadəçi + xidmət üçün sətir (`UserSubscriptionLifecycle`) |
| `services/lifecycle/service.js` | Servis metodları (cache, filtr, sıralama, səhifələmə) |
| `services/lifecycle/reconcile.js` | Xam datadan müstəqil gündəlik say (testlərdə yoxlama üçün) |
| `registry/lifecycleMetrics.js` | Kartların və qrafiklərin tərifi; say və siyahı eyni funksiyadan |
| `pages/SubscriptionAnalytics/` | Səhifə, `LifecycleDrawer/` (siyahı, export), `UserTimeline/` (Info), `MonthlyCard/` (aylıq / günlük qrafik kartı), `model.js` |
| `mock/autoReports.js` | Demo bazanın Avto hesabat ödəniş cəhdləri (ayrı seed — digər rəqəmlər dəyişmir) |
| `registry/autoReportMetrics.js` | Avto hesabat kartları və kateqoriyaları; say və siyahı eyni funksiyadan |
| `services/autoReport/service.js` | Avto hesabat servis metodları |
| `pages/SubscriptionAnalytics/AutoReportContent/`, `AutoReportDrawer/`, `autoReportModel.js` | Avto hesabat tabı, siyahı / export, qrafik datası |

## 8. Avto hesabat

Tarix: 08.12.2026. Səhifədə 5-ci tab: `?service=AUTO_REPORT`.

**Abunəlik deyil.** İstifadəçi maşının tarixçəsini yoxlamaq üçün (bir növ car fax) bir dəfə **3 AZN** və ya **6 AZN** ödəyir və hesabatı alır. Aktiv / Deaktiv, dövr, qayıdış, dayanma səbəbi burada yoxdur, ona görə lifecycle hesablaması bu taba tətbiq edilmir. Hesablanan vahid **ödəniş cəhdidir**:

| Real hal | Mənası |
|---|---|
| Pul çıxıb | **Uğurlu** — hesabat verilib (= satılan hesabat) |
| Pul çıxmayıb (balans yoxdur, kart rədd edib, operator xətası və s.) | **Uğursuz** — hesabat verilməyib. Səbəb ödəniş xəta kodundadır |
| Uğursuz cəhddən sonra yenidən ödəniş | Yeni cəhd — ayrıca sətir |
| Bir istifadəçi bir neçə maşın yoxlayır | Hər hesabat ayrıca sayılır; istifadəçi kartlarında istifadəçi bir dəfə sayılır |

Hamısı bütün panellərlə eyni bazadandır (istifadəçilər + hesabat ödəniş cəhdləri). Hər şey vəziyyət tarixinin sonunadək hesablanır (Bakı vaxtı).

### Kartlar

| Kart (`cardId`) | Nə sayır | Əlaqə |
|---|---|---|
| Ümumi ödəniş cəhdləri (`total`) | bütün cəhdlər | = Uğurlu + Uğursuz |
| Uğurlu (`success`) | pulu çıxan cəhdlər = satılan hesabatlar | = 3 AZN + 6 AZN = paneldəki `auto_report_total` |
| Uğursuz (`failed`) | pulu çıxmayan cəhdlər | |
| 3 AZN / 6 AZN (`successAzn3` / `successAzn6`) | satılan hesabatlar, paketə görə | = `auto_report_azn3` / `auto_report_azn6` |
| Hesabat alan istifadəçilər (`buyers`) | ən azı bir uğurlu cəhdi olan istifadəçilər | + `failedOnly` = cəhd edən istifadəçilər |
| Bir neçə hesabat alanlar (`repeatBuyers`) | ≥ 2 hesabat alanlar | `buyers`-in içindən |
| Cəhd edib, ala bilməyənlər (`failedOnly`) | cəhdi olub, heç biri uğurlu olmayanlar | |

### Qrafiklər

Digər tablar kimi, ayın (günün) İÇİNDƏ baş verənlər göstərilir, tarixə görə vəziyyət yox:

- **Aylar üzrə ödəniş cəhdləri** — son 12 ay. Hər ayda iki sütun var: Uğurlu və Uğursuz. Hər sütunda 3 AZN və 6 AZN üst-üstə yığılır. Hover-də yalnız həmin ayın rəqəmləri və "Cəmi cəhd" görünür.
- **Günlər üzrə ödəniş cəhdləri** — seçilən ayın günləri (default: vəziyyət tarixinin ayı, onun gününədək). Qrafik eyni qaydadadır. Hər gün paneldəki `auto_report_attempts` / `_successful` / `_failed` göstəricilərinə bərabərdir.
- Sütuna və ya kateqoriya düyməsinə klik siyahı açır: paket, status, status cəmi və ya "Cəmi cəhd".

### Siyahı və export

- **Cəhd siyahısı:** Tranzaksiya ID, Tarix, User ID, Mobil (tam nömrə), Paket, Avtomobil (maşın nömrəsi), Status, Səbəb.
- **İstifadəçi siyahısı** (istifadəçi kartları): User ID, Mobil, Qeydiyyat, Alınan hesabat (3 AZN / 6 AZN), Uğursuz cəhd, İlk / son alış, Son cəhd.
- Axtarış: User ID, mobil, maşın nömrəsi, tranzaksiya. Excel export var, limit 100 000 sətir.

### Digər panellərdə

| Yer | Nə göstərir |
|---|---|
| Ümumi panel — "Avto hesabat" kartı | İnterval ərzində Uğurlu / Uğursuz / Cəmi cəhd (FLOW). Kart bu taba vəziyyət tarixi = intervalın son günü ilə keçir |
| Ümumi panel — qrafik | Son 12 ay: hər ayın Uğurlu / Uğursuz cəhdləri, paketə görə (bu tabın aylıq qrafiki ilə eyni, `getAutoReportMonthly`) |
| Ümumi statistika — "Avto hesabat" filtri | 3 AZN / 6 AZN: həmin paketdən seçilmiş günədək ən azı bir hesabat alanlar. Sütunda "3 AZN × 2 · 6 AZN × 1" kimi göstərilir |
| Set → Log "Avto hesabat — 3 AZN / 6 AZN" | Satılan hesabatların sayı (istifadəçi sayı deyil) = `auto_report_azn3` / `_azn6` |

Bərabərliklər testlərlə yoxlanılır (`services/autoReport/autoReportService.test.js`).

### Backend-dən lazım olan

Hər hesabat ödəniş cəhdi bir sətir: `{ transactionId, userId, package: 'AZN_3' | 'AZN_6', amount, plate, status: 'SUCCESS' | 'FAILED', errorCode?, attemptedAt }` — bütün tarixçə. Forma: [SERVICE_API.md → Avto hesabat](SERVICE_API.md#abunəlik-analitikası--avto-hesabat).

Backend-lə dəqiqləşdirilməli:
- Hesabat hansı maşına aiddir: maşın nömrəsi, VIN və ya SMSRadar-dakı avtomobil ID-si?
- Uğursuz cəhdlər bazada saxlanılırmı, yoxsa yalnız uğurlu alışlar yazılır?
- Pul çıxıb, amma hesabat verilməyibsə (geri qaytarma) — bu ayrıca status kimi yazılırmı?
