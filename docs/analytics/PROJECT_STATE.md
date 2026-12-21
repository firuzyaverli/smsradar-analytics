# SMSRadar Analytics — cari vəziyyət

Tarix: 21.12.2026. Panelin hazırkı vəziyyəti bir yerdə: səhifələr, biznes qaydaları, hesablamalar, backend inteqrasiyası, struktur və açıq məsələlər. Yalnız indi qüvvədə olan qaydalar yazılır; dəyişiklik tarixçəsi git-dədir. Servis metodlarının dəqiq formaları: [§11 Servis müqaviləsi](#11-servis-müqaviləsi-analyticsservice).

**Qısa vəziyyət**

| | |
|---|---|
| Frontend | Hazırdır: 4 menyu bölməsi + 3 detal səhifəsi, DEMO data ilə |
| Bilinən açıq bug | Səhifələrdə yoxdur (BUG-01 – BUG-18 və 18.12.2026 siyahısı bağlanıb). DEMO datada bir qüsur və iki kiçik qeyd var ([§10](#10-açıq-məsələlər), 8–10). Komandanın qərarını gözləyən sual: Log-dakı köhnə data ([§10](#10-açıq-məsələlər)) |
| Testlər | 55 fayl, 599 test keçir; lint təmiz, production build alınır |
| Backend, real avtorizasiya | Qoşulmayıb — növbəti mərhələ ([§10](#10-açıq-məsələlər)) |

## 1. Ümumi

- Frontend-only admin panel: React 19 (JavaScript, JSX `.js` fayllarında), Rsbuild, Tailwind CSS 4, React Router, Vitest, oxlint. TypeScript yoxdur.
- Bütün məlumat `AnalyticsService` üzərindən gəlir, UI mock-u birbaşa oxumur. Backend qoşulanda yalnız servis adapteri dəyişir.
- **Bir baza.** SMSRadar-da bir istifadəçi bazası var. Bütün səhifələr eyni istifadəçilərdən, eyni abunəlik status dəyişikliklərindən və eyni ödənişlərdən hesablanır. Eyni gün üçün hər səhifə eyni rəqəmi göstərir (testlərlə yoxlanılır).
- **DEMO baza:** seed-li mock, 01.01.2026 – bu gün; abunəlik tarixçəsi 31.01.2024-dən. ~17 900 istifadəçi. Bütün tarixlər Asia/Baku təqvim günüdür.
- **Canlı an.** Real panel kimi bu günün rəqəmləri **indiki saata və dəqiqəyə qədər** olanlardır. Demo baza gündə bir dəfə tam qurulur, sonra hər dəqiqə indiki anda kəsilir (`cutoffAt`): bu andan sonrakı qeydiyyat, abunəlik, status dəyişikliyi, ödəniş, maşın, Avto hesabat hələ yoxdur.
- **Keçmiş gün dəyişmir.** Yeni gün demo datanın yalnız üzərinə əlavə olunur: əvvəlki günlərin bütün rəqəmləri, sətirləri və ID-ləri eyni qalır (`mock/stability.test.js` 1, 14 və 75 gün sonranı yoxlayır). Generatorda heç nə datanın son gününə (`config.to`) görə seçilməməlidir; ondan sonrakı hadisə sadəcə "hələ baş verməyib". Bu gün isə gün bitənədək dəyişir.
- **Canlı anın göstərilməsi:**
  - Bütün proqram eyni dəqiqəni oxuyur (`AnalyticsServiceProvider`): səhifə dəyişmək anı dəyişmir, dəqiqə dəyişəndə açıq səhifələr birlikdə yenilənir.
  - Bu günün kartlarında vaxt yazılır: "10.12.2026 01:15 vəziyyəti". Keçmiş gün üçün "günün sonu".
  - Gecə yarısı keçəndə açıq səhifə yeni günə özü keçir (`useDayRollover`).
- Testlər tarixi 03.12.2026-ya sabitləyir (`src/test/setup.js`).

## 2. Biznes qaydaları

### Abunəlik və ödəniş

- İstifadəçi abunəliyə **bir dəfə** qoşulur. Ödənilmiş dövr bitəndə ödəniş çıxılır və status ondan yaranır:
  - pul çıxdı → **Aktiv** (növbəti dövr);
  - pul çıxmadı → **Balans yoxdur** (`SUBSCRIPTION_EXPIRED`, xidmətə çıxış yoxdur).
- Qiymət: **Premium, İmtahan və hər avtomobil — 30 gündən bir 1 AZN; hər vəsiqə — 90 gündən bir 1 AZN.**
- Pul üç yerdən çıxılır: **SMSRadar virtual balansı**, **operator balansı**, kart əlavə edilibsə **kart hesabı** (`VIRTUAL_BALANCE`, `MOBILE_BALANCE`, `BANK_CARD`).
- Aktiv-ə qayıtmaq (pul gəldi, istifadəçi özü və ya call center bərpa etdi) yalnız uğurlu ödənişlə olur və yeni dövr başladır.
- Ödəniş yalnız abunəlik Aktiv olanda çıxır və ya onu Aktiv edir. Ödənişlə eyni gündə dayanan abunəliyin dayanma vaxtı həmişə ödənişdən sonradır (`mock/generator.test.js` yoxlayır).
- Pulsuz çıxış (sınaq, promo, hədiyyə) yoxdur. "Naməlum" status yoxdur: abunəlik Aktiv, Balans yoxdur və ya Deaktivdir; ödəniş Uğurlu və ya Uğursuzdur.

### Statuslar

| Status | Mənası |
|---|---|
| Aktiv | Pul çıxıb, çıxış var |
| Balans yoxdur | Pul çıxmayıb. **Gözləmədə də bura aiddir** — hər yerdə (kartlar, siyahılar, filtrlər, Log) |
| Deaktiv | **Deaktiv + Ləğv edilib.** Deaktiv edilən abunəlik ~5 dəqiqə sonra avtomatik silinir, ona görə ikisi bir sayılır ("Silinib") |

- Çıxış yalnız üç yolla bitir: istifadəçi deaktiv edib, admin / call center deaktiv edib, **Balans yoxdur**. Müddətin bitməsi, kartdan pul alınmaması, balansın çatmaması — hamısı eyni "Balans yoxdur"dur.
- **Premium / İmtahan:** istifadəçinin eyni anda yalnız bir açıq abunəliyi olur.
- **Avtomobillər / Vəsiqələr:** istifadəçinin bir neçəsi ola bilər, hər biri ayrıca abunəlikdir.

### İstifadəçi hesabı

- Hesabın statusu (Aktiv / Silinmiş) abunəlik statusundan ayrıdır: hesabı aktiv olan istifadəçi Premium-unu deaktiv edə bilər — o, Premium-da **Deaktiv** sayılır.
- **Hesab silinəndə həmin an istifadəçinin bütün abunəlikləri silinir** (Premium, İmtahan, avtomobillər, vəsiqələr → Ləğv edilib). Sonra ona pul çıxılmır, yeni abunəlik, maşın və ya Avto hesabat olmur.

### Silinmə nədir (xidmətə görə)

| Xidmət | "Silinmə" | Qeyd |
|---|---|---|
| Premium, İmtahan | **Silinmə yoxdur** — istifadəçi yalnız aktiv / deaktiv edə bilər. UI-da "Deaktiv", "Deaktiv edən" | Hesab silinəndə də deaktiv olur |
| Avtomobillər | İstifadəçi aktiv qalır, bir maşını silir — ayrıca sayılır. **Silinmiş maşın geri qayıtmır** (təzədən əlavə etsə yeni abunəlikdir) | Ümumidəki dəyişmə = Yeni − Silinən (dəqiq) |
| Vəsiqələr | İstifadəçi aktiv qalır, əlavə etdiyi vəsiqəni silir. **Silinmiş vəsiqə geri qayıtmır**; Balans yoxdur → Aktiv mümkündür | Silinən Ümumiyə daxildir |
| Hesabın silinməsi | Bütün xidmətlərdəki abunəlikləri avtomatik silinir | |

**Ekranda adı:** Deaktiv və Ləğv edilib bir statusdur. Avtomobillər və Vəsiqələrdə — **Silinən**, Premium və İmtahanda — **Deaktiv** (`registry/labels.js` → `deletedLabelOf`, `serviceStatusLabel`).

### Bir say hər yerdə

Ümumi panel, Ümumi statistika (Log / Set), "Abunəlik statusları" diaqramı və Abunəlik analitikası eyni gün üçün eyni Ümumi / Aktiv / Balans yoxdur / Deaktiv verir:

| Xidmət | Sayma vahidi | Ümumi |
|---|---|---|
| Premium, İmtahan | **istifadəçi**, son statusuna görə: açıq abunəliyi varsa onun statusu, yoxdursa Deaktiv | ən azı bir dəfə abunə olanlar = Aktiv + Balans yoxdur + Deaktiv |
| Avtomobillər | abunəlik (hər maşın). Deaktiv edilən maşın real bazadan silinir. **Silinən** = indiyədək deaktiv edilib silinən maşınların cəmi — ayrıca göstərilir, Ümumi-yə daxil deyil | Aktiv + Balans yoxdur (bazada olanlar) |
| Vəsiqələr | abunəlik (hər vəsiqə) | Aktiv + Balans yoxdur + **Silinən** (Deaktiv + Ləğv edilib) — Silinən Ümumi-yə daxildir |

Kodda bir mənbə: `statusesOn` (`services/demoDetail.js`).

### Avto hesabat

**Abunəlik deyil.** İstifadəçi maşının tarixçəsini yoxlamaq üçün bir dəfə **3 AZN** və ya **6 AZN** ödəyir. Hər ödəniş cəhdi Uğurlu (pul çıxıb, hesabat verilib = satılan hesabat) və ya Uğursuzdur (səbəb ödənişin xəta kodundadır). Bir istifadəçi bir neçə maşın yoxlaya bilər, uğursuz cəhddən sonra yenidən ödəyə bilər. Pul abunəlikdəki kimi üç yerdən çıxılır (`method`: virtual balans, operator balansı, kart), ona görə Charge analitikasına da daxildir.

### Digər hesablamalar

- **Loto şansı:** hər uğurlu Premium ödənişi bir şans. Seçilmiş günə qədər yığılır. Ayrıca şansı olan istifadəçilərin sayı da göstərilir. **DEMO-da** ödənişlər yalnız 01.01.2026-dan var (2024–2025 istifadəçilərinin ödəniş tarixçəsi yoxdur), ona görə Loto = 01.01.2026-dan bəri Premium ödənişləri (Ödəniş cəhdləri siyahısında Premium + Uğurlu ilə eyni say). Real bazada bütün tarixçə sayılacaq.
- **Kart müştəriləri:** o günə qədər kart əlavə edənlər (kumulyativ, sonradan silsələr də).
- **Snapshot və axın:** vəziyyət göstəriciləri intervalın son gününə aiddir, axın göstəriciləri interval ərzindəki cəmdir.

## 3. Tarix filtri

- **"Son tarix" daxildir:** UI həmişə intervalın son gününü göstərir (Cari ay = 01.12 – 21.12). Eksklüziv son (növbəti gün 00:00) yalnız servisin içindədir, URL-ə və ekrana çıxmır. Tək günlük interval bir tarix kimi yazılır.
- Hazır seçimlər: Bu gün, Dünən, Son 7 gün, Cari ay. Əl ilə daxil edilən interval "Xüsusi interval"dır. Tarix seçilməyəndə bütün DEMO intervalı götürülür: siyahıda "Bütün dövr", sahələrdə tətbiq olunan tarixlər boz rəngdə görünür (× yoxdur, URL-ə yazılmır; `DateRangeFilter` → `applied`).
- Sahə `10122026` yazılışını `10.12.2026` kimi qəbul edir.
- **İki tarix cüt kimi yoxlanır** (`useDatePair`): ardıcıllığı pozulan cüt sahələrdə qalır, heç nə tətbiq olunmur, xəta nəticələrin hansı intervala aid olduğunu deyir. O biri tarix düzələndə cüt birlikdə tətbiq olunur.
- "Belə tarix yoxdur" (31.02.2026) format xətasından ayrıdır. Xəta mətni heç bir elementi örtmür və yerindən tərpətmir. Hazır seçim və "Sıfırla" səhv mətni də silir.
- Bu gündən sonrakı tarix yoxdur: seçicidə seçilmir, URL-dəki gələcək tarix bu günə düzəldilir.
- **Datanın başlanğıcı 01.01.2026:** interval ondan əvvəl başlayanda Ümumi panel natamam cəm göstərmir və ən tez mümkün tarixi yazır; detal səhifələrinin kartları siyahı ilə eyni qeydləri sayır və hansı günlərin əhatə olunduğunu yazır. 31.01.2024-dən olan tarixçə yalnız Abunəlik analitikasındadır.
- **URL:** filtr, tab, sıralama və səhifə URL-dədir. Parametrsiz URL standart vəziyyəti açır; yaddaşdan heç nə bərpa olunmur, geri düyməsi əvvəlki görünüşü qaytarır. Axtarış, telefon və maşın nömrəsi URL-ə yazılmır.

## 4. Səhifələr

### 4.1 Ümumi panel — `/analytics/dashboard`

12 kart. Avtomobillər, Vəsiqələr, Premium və İmtahan kartları yalnız rəqəm göstərir (keçid yoxdur), qalan 8 kart uyğun səhifəni eyni filtrlərlə açır:

| Kart | Göstərici |
|---|---|
| Avtomobillər | Aktiv / Balans yoxdur / **Silinən** ("Ümumi-yə daxil deyil"), Ümumi = Aktiv + Balans yoxdur. Aylıq qrafikdə Aktiv + Balans yoxdur üst-üstə, Silinən tooltip və cədvəldə ayrıca sətir |
| Premium, İmtahan | Aktiv / Balans yoxdur / Deaktiv, Ümumi = üçünün cəmi (istifadəçi sayı) |
| Vəsiqələr | Aktiv / Balans yoxdur / **Silinən** ("Ümumi-yə daxildir"), Ümumi = üçünün cəmi (abunəlik sayı) |
| Kart müştəriləri | Ümumi (son günə qədər kart əlavə edənlər) = Aktiv kart + Kartı silinmiş |
| Loto şansları | Son günə qədər uğurlu Premium ödənişləri (şanslar) + "Şansı olan istifadəçilər" (keçidin açdığı siyahının sayı). DEMO-da kartda qeyd: "01.01.2026-dan bəri Premium ödənişləri (demo ödəniş tarixçəsi bu gündən başlayır)" (`LOTTERY_DEMO_NOTE`) |
| Avto hesabat | İnterval ərzində Uğurlu / Uğursuz / Cəmi cəhd. Klik — həmin intervalın ödəniş cəhdləri (`/analytics/charges?service=AUTO_REPORT`), siyahının sayı = Cəmi cəhd |
| Ümumi istifadəçilər | Aktiv + Silinmiş (hesabı silinib) istifadəçilər |
| Yeni istifadəçilər | İnterval ərzində qeydiyyatdan keçənlər |
| Yeni avtomobil əlavələri | İnterval ərzində əlavə olunan avtomobillər |
| Aktivləşən / Deaktiv olan abunəliklər | İnterval ərzində abunəlik hadisələri |

**Qrafiklər = kartlar aylar üzrə.** Hər kartın öz qrafiki var (kartlarla eyni metriklər, `pages/Dashboard/cardCharts.js`), son 12 təqvim ayı. Filtrin başlanğıcından asılı deyil; qrafiklərin üstündə bu yazılır, tam olmayan ay adı ilə göstərilir ("Dekabr 2026: ay davam edir …"):
- Vəziyyət kartları (xidmətlər, Kart müştəriləri, Loto, Ümumi istifadəçilər): sütun = **ayın son günündəki** dəyər; son ay = kart. Hissələr üst-üstə, hover-də Ümumi və hissələr.
- İnterval kartları (Avto hesabat, Yeni istifadəçilər, Yeni avtomobil əlavələri): sütun = **ayın cəmi**. Aktivləşən və Deaktiv olan abunəliklər bir qrafikdədir, hər ay iki sütun yan-yana.
- Bitməmiş ay hover-də "Ay hələ bitməyib" qeydi ilə göstərilir.
- **Müvəqqəti gizlədilib** (kodda şərhə alınıb): Premium + İmtahan aktiv kartı (`cards.js`) və qrafiki (`HIDDEN_CARD_CHARTS`), Charge əməliyyatları qrafiki (`pages/Dashboard/index.js`).
- Sonda **Abunəlik statusları** dairəvi diaqramı: seçilmiş xidmətin son gündəki Aktiv / Balans yoxdur / Deaktiv.

### 4.2 Ümumi statistika — `/analytics/users`

Hər istifadəçi bir sətir. Bütün rəqəmlər seçilmiş günə qədərdir ("Qeydiyyat tarixi" filtrinin son tarixi, boşdursa bu gün).

| Sütun / filtr | Seçimlər | Mənası |
|---|---|---|
| Avtomobillər | Aktiv, Balans yoxdur, Aktiv + Balans yoxdur | O gündəki real abunəlik statusları. **Bir format:** həmişə status adı; bir neçə abunəlik olanda adın yanında say — "Aktiv × 2 · Balans yoxdur × 1" (Avto hesabat sütunu kimi), bir sətirdə. Bütün xidmət sütunlarında və Excel-də eynidir (`pages/detail/serviceStatus.js`) |
| Sürücülük vəsiqələri, İmtahan, Premium | Yuxarıdakılar + Deaktiv (Vəsiqələrdə Silinən) | Premium / İmtahanda Aktiv + Balans yoxdur + Deaktiv = bu xidmətə nə vaxtsa abunə olmuş bütün istifadəçilər (heç vaxt olmayanda sütunda "—") |
| Kart | Kart əlavə edənlər (Ümumi), Aktiv kart, Kartı silinmiş | O günə qədər. Sütun filtrin sözləri ilə: **Aktiv kart** / **Kartı silinmiş** / "—" (heç vaxt əlavə etməyib) |
| Avto hesabat | 3 AZN, 6 AZN, Ən azı bir uğursuz cəhd, Cəhd edib, ala bilməyənlər | Paket: ən azı bir hesabat alanlar. Sütun: "3 AZN × 2 · 6 AZN × 1" |
| Loto şansları | Loto şansı | Ən azı bir şansı olanlar, sütunda şans sayı; şans yoxdursa "—" (digər sütunlar kimi, Excel-də də) |
| Status | Aktiv, Silinib | Hesabın siyahının son günündəki statusu |

Nömrə tam göstərilir (`994XXXXXXXXX`), axtarış tam nömrə ilə də işləyir — analitika, Avtomobil əlavələri və Charge siyahıları ilə eyni. Excel export cari filtrlərlə bütün sətirləri yazır. Başqa filtr olmayanda rəqəmlər həmin günün gündəlik göstəricilərinə **tam bərabərdir** (`users_total`, `card_customers_total`, `auto_report_azn3/6`, `lottery_chances_total`, `<xidmət>_active` və s.).

**Set → Log.** "Log" tabı gündəlik Excel cədvəlinin formasıdır: sətirlər kateqoriyalar, hər gün üçün **Aktiv | Hamısı** sütunları. "Set" cari filtrlərin nəticəsini bir xanaya yazır:

| Filtr | Log xanası | Dəyər |
|---|---|---|
| Xidmət = Aktiv | həmin sətir → Aktiv | aktivlər (Premium / İmtahan istifadəçi, digərləri abunəlik) |
| Xidmət = Aktiv + Balans yoxdur | həmin sətir → Hamısı | Aktiv + Balans yoxdur (Gözləmədə daxil, silinənlər yox) |
| Premium = Aktiv və İmtahan = Aktiv | Premium + İmtahan aktiv → Aktiv (Hamısı xanası bağlıdır) | istifadəçi sayı |
| Kart əlavə edənlər | Kart müştəriləri → Hamısı | istifadəçi sayı |
| Avto hesabat 3 / 6 AZN | öz sətri → Hamısı | satılan hesabatların sayı |
| Loto şansı | Loto şansları → Hamısı | şansların cəmi |

- Tarix — filtrin son günü. Eyni xanaya yenidən Set edəndə dialoq köhnə dəyəri göstərir.
- Dialoq yalnız səhifədə seçilmiş filtrləri yazır. Yazılacaq say istifadəçi deyilsə (abunəlik, şans, satılan hesabat), siyahının istifadəçi sayı da ayrıca göstərilir və fərqin səbəbi yazılır.
- Başqa statuslar, bir neçə sahə birlikdə və ya heç bir sahə seçilməyəndə Set bağlıdır, səbəb yazılır.
- Cədvəl ən son gündən açılır, köhnə günlər soldadır. Hələ Set edilməyən xana "—", bağlı xana ştrixlidir (Excel-də də). Gün sütun başlığındakı düymə ilə, təsdiqdən sonra silinir.
- Log brauzerdə saxlanılır (IndexedDB), Excel export var. IndexedDB 10 s-də açılmasa "Yenidən cəhd et" çıxır.
- **Köhnə data:** hər xana demo datanın versiyasını (`DEMO_CONFIG.version`, indi **5**) saxlayır. Başqa versiya ilə Set edilmiş xana silinmir, boz göstərilir, cədvəlin üstündə və export-da qeyd olunur. Demo rəqəmlərini dəyişən hər düzəlişdə versiya artırılmalıdır — artırılmasa `mock/stability.test.js` keçmir.
- Bu gün üçün gün bitməmiş Set edilən dəyər həmin anın vəziyyətidir, günün sonu ilə fərqlənə bilər (Set vaxtı xananın üzərində yazılır).

### 4.3 Abunəlik analitikası — `/analytics/subscription-analytics`

Tablar: Premium, İmtahan, Avtomobillər, Vəsiqələr, Avto hesabat. Yuxarıda **vəziyyət tarixi** (31.01.2024 – bu gün; bu gün üçün indiki an). Populyasiya filtri yoxdur — həmişə hamı. Bütün seçimlər URL-dədir. Tab dəyişəndə bir yükləmə göstərilir, sonra tabın bütün datası birlikdə.

**Hər tab Ümumi istifadəçilərdən başlayır** (Premium, İmtahan, Avtomobillər, Vəsiqələr, Avto hesabat — eyni say, Ümumi paneldəki `users_total`).

**Status ağacı** (rəqəmlər Ümumi panellə eynidir):

| Tab | Ağac |
|---|---|
| Premium / İmtahan | Ümumi istifadəçilər = **Heç vaxt qoşulmayıb** + **Qoşulanlar**; qoşulanlar = **Aktiv** + **Balans yoxdur** + **Deaktiv edib** |
| Avtomobillər / Vəsiqələr | Ümumi istifadəçilər = **Abunəsi yoxdur** + **Abunəsi olanlar** (istifadəçi); onların altında **Ümumi abunəliklər** = Aktiv + Balans yoxdur (+ **Silinən**, yalnız Vəsiqələr) — bir istifadəçinin bir neçə abunəliyi ola bilər |

Ağacın altındakı izah: Premium / İmtahanda "Ümumi rəqəmi **Deaktivi** də sayır", Vəsiqələrdə "Ümumi rəqəmi **Silinəni** də sayır" (testlə yoxlanılır). Avtomobillərdə bu izah yoxdur (Aktiv + Balans yoxdur = Ümumi abunəliklər sətri özü); silinən maşın bazadan çıxır, ağaclarda sayılmır, yalnız aylıq qrafiklərdə, mövcud olduğu aylarda görünür. Avtomobil / Vəsiqə tarixçəsində "deaktiv edib" yazılmır ("dayanıb").

**Tarixçə ağacı** (eyni qoşulanlar / abunəliklər, 5 hissə, kəsişmir): **Aktiv, ilk dəfədən davam edir** + **Qayıdıb, yenə aktivdir** (cəmi = Aktiv) + **Bir dəfə aktiv olub, qayıtmayıb** + **Bir neçə dəfə aktiv olub, yenə dayanıb** + **Heç vaxt aktiv olmayıb** (qoşulub, pulu bir dəfə də çıxmayıb); son üçünün cəmi = Balans yoxdur + Deaktiv edib.

**Qrafiklər** — son 12 ay, ayın **içində** baş verənlər (tarixə görə vəziyyət yox). Hover yalnız həmin ayın və həmin qrafikin rəqəmlərini göstərir, aya klik həmin ayın siyahısını açır:
- **Aylıq hərəkət** (`monthlyFlow`): qeydiyyatdan keçən (Avtomobil / Vəsiqə: yeni əlavə olunan abunəlik); aktiv olan — yeni / qayıdan; deaktiv olan — səbəbə görə (adları [§5](#5-abunəlik-analitikasının-hesablama-qaydaları)-də: Avtomobillər / Vəsiqələrdə "İstifadəçi silib", Premium / İmtahanda "İstifadəçi deaktiv edib"). **Hər ay Aktiv olan − Deaktiv olan = Aktivlərdə dəyişmə:** ay içində həm başlayıb, həm dayanan sətir ayın sonuna görə bir tərəfdə sayılır. "Deaktiv olan" = Aktiv idi, Aktiv olmayan statusa keçdi (istifadəçi, admin və ya balans bitib). **Balans yoxdur ikən silinən** ayrıca sətirdir. Hesab qrafikin altında yazılır. Hər ayın sonu Ümumi panelin ay sonu rəqəmi ilə eynidir (Avtomobillərdə maşın mövcud olduğu aylarda sayılır).
- **Kumulativ göstəricilər** (tək tarixli): aktivlər ilk aktivləşmədən bəri — Son 1 / 3 / 6 / 12 ay, 1 il və daha əvvəl.
- **Deaktiv olanlar — neçə dəfə aktiv olub** (`frequencyFlow`): 1, 2, 3+ dəfə.
- Yalnız Premium: **Qeydiyyatdan bəri keçən müddət** — abunəçilər köhnə istifadəçilərdir, yoxsa yeni qeydiyyatdan keçənlər; iki görünüş: Aktiv + Balans yoxdur və yalnız Aktiv.

**Avto hesabat tabı** — kartlar **adam** sayır, hər adam bir dəfə:
1. **Ümumi istifadəçilər** = **Heç vaxt hesabat almağa cəhd etməyib** + **Hesabat almağa cəhd edənlər**; cəhd edənlər = **Hesabat alanlar** + **Cəhd edib, ala bilməyənlər**. Altında: bir neçə hesabat alanlar (hesabat alanların içindən).
2. **Cəhd edənlər — paketə görə** (eyni adamlar): Hesabat alanlar = Yalnız 3 AZN + Yalnız 6 AZN + Hər iki paket; Ala bilməyənlər = eyni bölgü, cəhd etdiyi paketə görə. İki sütunun cəmi = cəhd edənlər.
3. Qrafiklər **ödəniş cəhdlərini** sayır: aylar üzrə (son 12 ay) və günlər üzrə (ay seçilir). Hər ayda / gündə Uğurlu və Uğursuz sütunları, içində 3 AZN / 6 AZN. Hər gün paneldəki `auto_report_attempts / _successful / _failed`-ə bərabərdir.

Ödəniş cəhdləri üçün ayrıca kart yoxdur — kartlar adam, qrafiklər əməliyyat sayır.

**Siyahı (drill-down), Info, export.** Hər rəqəm (kart, ağac hissəsi, qrafik sütunu) öz siyahısını açır; siyahının cəmi klik edilən rəqəmə bərabərdir (say və siyahı eyni funksiyadan).
- Abunəlik tabları: User ID, tam mobil, seqment, dövr sayı, ilk / son aktivləşmə, son dayanma, səbəb (Avtomobil / Vəsiqədə həm də Abunəlik ID və maşın / vəsiqə). **Info:** aktivlik dövrləri, fasilələr, ödəniş cəhdləri.
- Avto hesabat: istifadəçi siyahısı (User ID, Mobil, Qeydiyyat, Alınan hesabat, 3 AZN / 6 AZN, Uğursuz cəhd, İlk / son alış, Son cəhd) və ya cəhd siyahısı (Tranzaksiya ID, Tarix, Paket, Avtomobil, Status, Səbəb).
- Axtarış (User ID, mobil; Avto hesabatda maşın nömrəsi və tranzaksiya da), sıralama, səhifələmə, Excel export (tam nömrə, "Məlumat" vərəqi, limit 100 000). Premium / İmtahan siyahılarında "Qeydiyyat tarixi" də var.
- Info: "Son dayanmanın səbəbi" yenidən aktiv olan istifadəçidə də göstərilir. Info-dan Escape (və ×) siyahıya qaytarır, ikinci Escape siyahını bağlayır.

### 4.4 Charge analitikası — `/analytics/charge-analytics`

İcazə: `analytics.view`. Sual: neçə **istifadəçi** SMSRadar virtual balansı ilə, neçəsi operator balansı ilə, neçəsi kartla ödəyir. Səhifədə ödəniş sayı və AZN göstərilmir.

- Yalnız **uğurlu** ödənişlər sayılır (pul çıxıb); uğursuz cəhdlər sayılmır. Sayılanlar: abunəlik ödənişləri (bir dövr = 1 AZN) və **Avto hesabat** alışları (birdəfəlik 3 / 6 AZN).
- Tablar: Hamısı (abunəliklər + Avto hesabat) + 4 xidmət + Avto hesabat (URL `service`). Bir neçə xidmətə ödəyən istifadəçi Hamısında bir dəfə sayılır. Tarix filtri ümumi filtrdir.
- Kartlar: hər metod üçün **həmin metodla ən azı bir uğurlu ödəniş etmiş istifadəçilərin sayı** və ödəniş edən istifadəçilərə görə payı. Bir neçə metodla ödəyən hər birində sayılır, ona görə üç kartın cəmi ödəniş edənlərdən (payların cəmi 100%-dən) çox ola bilər. `analytics.view_details` varsa kart öz istifadəçi siyahısını açır (siyahının sayı = kart); izahdakı "Ödənişlərin siyahısı" linki Ödəniş cəhdləri səhifəsini açır (eyni günlər, eyni tab, Uğurlu; Avto hesabat daxildir).
- **Ödəniş edən istifadəçilər** ağacı: Yalnız SMSRadar virtual balans / Yalnız operator balansı / Yalnız kart / Bir neçə metodla — hər istifadəçi bir hissədədir, dörd hissənin cəmi = ödəniş edənlər. `analytics.view_details` varsa kart və hər hissə öz istifadəçi siyahısını açır (siyahının sayı = klik edilən rəqəm): User ID, Mobil (tam), Ödəniş sayı, metodlar üzrə say ("Yalnız …" hissələrində yoxdur — Ödəniş sayını təkrarlayardı), İlk / Son ödəniş; axtarış, sıralama, Excel export (limit 100 000).
- Qrafik: son 12 ay, hər ay hər metodla ödəyən istifadəçilər (yan-yana üç sütun, yığılmır), tooltip-də ayın ödəniş edən istifadəçiləri (hər biri bir dəfə). Hər ay = həmin ayın kartları. Tam olmayan ay qrafikin üstündə yazılır ("Dekabr 2026: ay davam edir …", `partialMonthNote`).
- **Abunəlik analitikası ilə uyğunluq:** hər ödəyən istifadəçi həmin dövrdə Aktiv olub. Dövrdə Aktiv olub ödənişi olmayanlar — son ödənişini dövrdən əvvəl edib, növbəti ödənişə çatmadan dayananlardır. Müqayisə edəndə: Abunəlik analitikası Avtomobillər / Vəsiqələrdə **abunəlik**, bu səhifə **istifadəçi** sayır.
- 01.01.2026-dan əvvəlki günlər (Avto hesabat daxil) sayılmır: DEMO ödənişləri bu gündən başlayır.
- IMPORTED datasetdə ödəniş yoxdur → "mövcud deyil".

### 4.5 Menyuda olmayan səhifələr

- `/analytics/vehicles` — avtomobil əlavələri ("Yeni avtomobil əlavələri" kartından açılır). Status = maşının intervalın son günündəki statusu: Aktiv / Balans yoxdur / Silinən.
- `/analytics/events` — **Abunəlik hadisələri**: Ümumi paneldə "Aktivləşən abunəliklər" (`eventGroup=activation`, qeyri-Aktiv → Aktiv) və "Deaktiv olan abunəliklər" (`eventGroup=deactivation`, Aktiv → qeyri-Aktiv) kartlarından açılır. Siyahının sayı = kartın rəqəmi. Filtrlər: Xidmət, Hadisə, Kim, Subscription ID, User ID, Mobil; hər tabda yalnız nəticə verən seçimlər (Aktivləşən: Aktivləşdi / Yenidən aktivləşdi; Deaktiv olan: Deaktiv edildi / Balans bitdi / Ləğv edildi). Balans yoxdur ikən silinən maşın Aktiv-dən çıxmadığı üçün burada yoxdur — səhifədə yazılır.
- `/analytics/charges` — ödəniş cəhdləri: abunəlik ödənişləri + Avto hesabat cəhdləri (Xidmət = Avto hesabat, `RPT-…`, Subscription ID "—"). "Uğurla charge olunan unikal abunəlik" yalnız abunəlikləri sayır. "Metod" filtri: SMSRadar virtual balans, Operator balansı, Kart hesabı.
- `/analytics/statistics` → `/analytics/users`-ə yönləndirilir.
- Bu səhifələr menyuya **əlavə edilmir**; açıq olanda menyuda aid olduqları bölmə seçilmiş görünür: Hadisələr və Avtomobil əlavələri → Ümumi panel, Ödəniş cəhdləri → Charge analitikası.

### 4.6 Bütün səhifələr üçün ümumi qaydalar

- **Adlar:** status adı hər yerdə Balans yoxdur (Gözləmədə filtrdə də ona daxildir). Log sətirlərinin adları Ümumi panellə eynidir. Brauzer tabı: `<Səhifə adı> · SMSRadar Analytics`.
- **Rənglər** bir yerdəndir (`charts/palette.js` → `STATUS_COLORS`): Aktiv yaşıl, Balans yoxdur narıncı, Deaktiv / Silinən / Uğursuz qırmızı.
- **Telefon** siyahılarda və export-da tamdır: `994XXXXXXXXX`. Axtarış hər yazılışı tanıyır (`0773268436`, `994773268436`, `773268436`, `+994 77 326 84 36`). **Vəsiqə nömrəsi** tamdır: `AZE 12345678`. ID sahələri yalnız rəqəm qəbul edir.
- **Faizlər:** `12,3%` (`formatShare`): hər faiz öz dəqiq qiymətindən yuvarlaqlaşdırılır (4,05 → 4,1). Cəmi 100,0% etmək üçün düzəldilmir, ona görə hissələrin cəmi 99,9% və ya 100,1% ola bilər.
- **Sıralama:** Status / Xidmət / Platforma məntiqi sıra ilədir (Aktiv → Balans yoxdur → Deaktiv → Silinən; xidmətlər tab sırası ilə).
- **Cədvəl:** səhifə, sətir sayı, sıralama və ya filtr dəyişəndə daxili scroll yuxarı qayıdır. Səhifələmə 7 səhifəyə qədər hamısını göstərir.
- **Scroll:** bölmə dəyişəndə səhifə yuxarıdan açılır, brauzerin geri / irəli düyməsi qaldığı yerə qaytarır (`hooks/useScrollPosition.js`).
- **Servis cavabının halları:** yüklənmə → "Səhifə yüklənir…", xəta → "Məlumatları yükləmək mümkün olmadı" + "Yenidən cəhd et", boş cavab → "məlumat mövcud deyil" / "qeyd yoxdur". Çəkilə bilməyən səhifənin yerində "Səhifə açıla bilmədi" kartı çıxır (`pages/PageError`), menyu işləyir.
- **Excel** (`excel/workbook.js`, sütunun `type`-ı): tarix əsl Excel tarixidir (Bakı vaxtı, `DD.MM.YYYY` / `DD.MM.YYYY HH:mm:ss`), rəqəmli ID rəqəmdir, telefon mətndir; `CHG-…`, `EVT-…`, `RPT-…` ID-ləri hərfli olduğu üçün mətn qalır. Boş tarix və müddət boş xanadır. Başlanğıc tarixi seçilməyibsə faylın adı `…_2026-12-17-dek.xlsx` olur.
- Escape ən üstdəki pəncərəni bağlayır.

## 5. Abunəlik analitikasının hesablama qaydaları

- **Vəziyyət tarixi (as-of):** seçilmiş günün sonu (növbəti gün 00:00 Bakı, daxil deyil); bu gün üçün indiki an. Sonrakı hadisələr nəzərə alınmır.
- **Interval:** abunəliyin Aktiv olduğu müddət, `[startedAt, endedAt)`.
- **Aktivlik dövrü:** bir istifadəçinin (Avtomobil / Vəsiqədə — bir abunəliyin) fasiləsiz çıxış müddəti. Bitişik və ya üst-üstə düşən intervallar bir dövrdür; istənilən real fasilə yeni dövr başladır. Dövrün dayanma səbəbi = ən son bitən intervalın səbəbi.
- **Seqment:** `ACTIVE` (açıq dövr var), `FORMER` (aktiv deyil, dövrü olub), `NEVER_PAID` (qoşulub, heç vaxt aktiv olmayıb), `NEVER_SUBSCRIBED` (heç vaxt qoşulmayıb). `UNKNOWN` yalnız natamam tarixçədə — real datada boşdur və göstərilmir.
- **Dayanma səbəbi:**

| Aktivdən sonra status | `initiatedBy` | Səbəb |
|---|---|---|
| Balans yoxdur | `SYSTEM` | `NO_BALANCE` |
| Deaktiv / Ləğv | `ADMIN` (admin, call center) | `ADMIN_DEACTIVATED` |
| Deaktiv / Ləğv | `USER` | `USER_CANCELLED` |

- **Səbəbin ekrandakı adı xidmətə görədir** (`registry/lifecycleMetrics.js` → `endReasonLabel(reason, service)`; qrafik, siyahı, Excel və Info eyni adı göstərir):

| Səbəb | Premium, İmtahan | Avtomobillər, Vəsiqələr (deaktiv edilən silinir) |
|---|---|---|
| `USER_CANCELLED` | İstifadəçi deaktiv edib | İstifadəçi silib |
| `ADMIN_DEACTIVATED` | Admin / call center deaktiv edib | Admin / call center silib |
| `NO_BALANCE` | Balans yoxdur | Balans yoxdur |

- Müddət hədləri: 1 gün = 24 saat, 1 ay = 30 gün, 1 il = 365 gün; aralıqlar `[min, max)`.
- İstifadəçi aylıq qrafikin hər kateqoriyasında ayda bir dəfə sayılır.
- API-də ekranda göstərilməyən tək tarixli qrafiklər də qalır (`tenure`, `userBase`, `frequency`, `completedDuration`, `churnRecency`, `deactivationReason`, `composition`) — formaları [§11](#11-servis-müqaviləsi-analyticsservice)-dədir.

## 6. Backend inteqrasiyası

UI yalnız servis metodlarını çağırır, ona görə backend qoşulanda səhifələr dəyişmir. Metodlar, sorğu / cavab formaları, gündəlik göstəricilər və entity-lər: [§11](#11-servis-müqaviləsi-analyticsservice).

**Abunəlik analitikası üçün iki yol:**
- **Variant A (tövsiyə olunur):** backend lifecycle metodlarını eyni sorğu və cavab formatı ilə özü hesablayır (`{ availability, data, generatedAt, fetchedAt }`), bu sənədin 2 və 5-ci bölmələrindəki qaydalarla.
- **Variant B:** backend xam məlumat verir, hesablama frontend-də qalır (`services/lifecycle/source.js` → `lifecycleSourceOf({ users, events, charges, historyFrom, referenceDate, generatedAt })`):

| Obyekt | Sahələr |
|---|---|
| İstifadəçi (silinmiş hesablar daxil) | `userId`, `phone`, `maskedPhone`, `registeredAt` (saniyə dəqiqliyi) |
| Abunəlik status dəyişikliyi (`SubscriptionEvent`) — bütün tarixçə | `subscriptionId`, `userId`, `service`, `eventType`, `previousStatus`, `status`, `occurredAt`, `initiatedBy` (`USER` / `ADMIN` / `SYSTEM`) |
| Ödəniş cəhdi (`ChargeAttempt`) | `transactionId`, `subscriptionId`, `userId`, `service`, `chargedAt`, `status`, `method`, `amount`, `errorCode` |
| Avto hesabat ödəniş cəhdi | `transactionId`, `userId`, `package` (`AZN_3` / `AZN_6`), `amount`, `plate`, `method`, `status`, `errorCode?`, `attemptedAt` |

Daha böyük bazada Variant A seçilməlidir.

**Status tarixçəsi saxlanılmırsa** (04.12.2026 cavabı), status dəyişiklikləri backend-də abunəlik qeydlərindən və ödəniş cəhdlərindən bərpa olunub verilməlidir. Bu, panellərin aktivləşmə / deaktivləşmə sayları üçün də lazımdır:
1. Interval uğurlu ödənişlə açılır.
2. Dövrün uğursuz ödənişi intervalı bağlayır → Balans yoxdur.
3. Sonrakı uğurlu ödəniş yeni interval açır.
4. Abunəlik silinəndə (`deletedAt`) açıq interval bağlanır; hesab silinəndə istifadəçinin bütün abunəlikləri həmin an bağlanır.

04.12.2026 cavabları: silinmiş abunəliklərin qeydi qalır; silinmiş hesablar "Ümumi istifadəçilər"ə daxildir.

## 7. İcazələr

`analytics.view` (panel, Abunəlik analitikası), `analytics.view_details` (detal səhifələri, siyahı və Info), `analytics.export` (Excel export), `analytics.import` (UI-da istifadə olunmur). Dev rejimində mock auth bütün icazələri verir; production build-də real auth qoşulana qədər "Avtorizasiya xidməti hələ qoşulmayıb" göstərilir.

## 8. Struktur

```
public/            favicon.svg (serverin birbaşa verdiyi fayllar; ikon linkini Rsbuild özü əlavə edir)
src/
  main.js  index.css  app/  test/ (setup.js, renderApp.js)
  modules/analytics/
    components/      ümumi UI komponentləri (Banner, ChartCard, DataTable, DateInput, KpiCard, Modal, …), index.js barrel
    layouts/         AnalyticsLayout/ (useDayRollover burada), AnalyticsSidebar/
    pages/
      Dashboard/     Ümumi panel: index.js, cards.js, cardCharts.js, QueryCharts/
      Users/         Ümumi statistika: index.js, setTarget.js (Set qaydaları), badges.js
      ChargeAnalytics/  Charge analitikası: index.js, PayersDrawer/ (ödəniş edən istifadəçilərin siyahısı)
      Events/  Vehicles/  Charges/
      PageError/  NotFound/  AccessDenied/  PageScaffold/
      SubscriptionAnalytics/  index.js, TreeCard/ (ağac kartı), LifecycleDrawer/, UserTimeline/, MonthlyCard/,
                              AutoReportContent/, AutoReportDrawer/, model.js, autoReportModel.js
      detail/        detal səhifələrinin ortaq hissəsi: DetailList/, SummaryStrip/
    charts/          ApexChart/ (lazy), palette, options, series
    log/             LogView/, SetDialog/, logModel.js, logWorkbook.js
    permissions/     AppAuthProvider/, MockAuthProvider/, RequirePermission/
    services/        analyticsService.js (DEMO adapter), demoDetail.js (statusesOn), ServiceContext/ (bir an),
                     chargeMethods.js, dashboardMonthly.js, worker/ (Web Worker),
                     lifecycle/ (source, periods, durations, lifecycle, service, reconcile), autoReport/service.js
    registry/        enums.js, labels.js (AZ mətnlər), metrics.js, lifecycleMetrics.js, autoReportMetrics.js
    mock/            generator.js (baza, ödəniş, hesab silinməsi, canlı kəsim), history.js (01.01.2026-dan əvvəlki tarixçə),
                     baseStore.js (hazır bazanın brauzerdə saxlanması), autoReports.js, config.js, prng.js
    storage/         db.js (IndexedDB: Log), lazyDb.js
    excel/  hooks/ (useUrlFilters, useDayRollover, useScrollPosition, …)  utils/ (dates, format)  routes/
```

**Konvensiyalar**
- Komponent = qovluq: `Ad/index.js`, testi `Ad/Ad.test.js`. Qrup barrel-i (`components/index.js`) `export *` edir; qrupdan kənarda barrel-dən, qrupun içində qonşu qovluqdan birbaşa import.
- Səhifələr `routes/lazyPages.js` ilə lazy yüklənir — barrel-ə əlavə etməyin.
- Üslub: tək dırnaq, nöqtəli vergül yoxdur, 2 boşluq. Prettier işlətməyin.
- JSX `.js` fayllarındadır (Rsbuild özü, Vitest `jsx-in-js` plugin-i ilə).

## 9. Testlər

- 55 test faylı, 599 test. Windows-da PowerShell-dən işlədin (`maxWorkers: 25%`). Yük altında tam run bəzən timeout verir — düşən faylı ayrıca yoxlayın: `npx vitest run <fayl>`.
- Əsas yoxlamalar:
  - səhifələr arası eynilik: Ümumi panel = Ümumi statistika = diaqram = Abunəlik analitikası (`routes/consistency.test.js`, `services/lifecycle/lifecycleService.test.js`, `services/detailService.test.js`);
  - canlı an və bir an (`services/liveMoment.test.js`, `services/ServiceContext/oneMoment.test.js`, `routes/oneDay.test.js`, `hooks/useDayRollover.test.js`);
  - ödəniş təqvimi və hesab silinməsi (`mock/generator.test.js`), dayanandan sonra ödəniş olmaması, keçmiş günlərin sabitliyi və demo versiyası (`mock/stability.test.js`);
  - Excel sütun tipləri (`excel/workbook.test.js`), səhifə xətası (`routes/pageError.test.js`);
  - hər rəqəm = öz siyahısı, ağacların cəmləri, Avto hesabat (`pages/SubscriptionAnalytics/*.test.js`, `services/autoReport/*.test.js`);
  - Charge analitikası: hər metodun istifadəçi sayı = öz siyahısı, Avto hesabat ödənişləri, export (`services/chargeMethods.test.js`, `pages/ChargeAnalytics/ChargeAnalytics.test.js`);
  - Set / Log qaydaları (`log/logModel.test.js`, `pages/detail/DetailPages.test.js`).

## 10. Açıq məsələlər

1. **Backend adapteri** [§11](#11-servis-müqaviləsi-analyticsservice)-ə uyğun yazılmalıdır; endpoint adları təsdiqlənməyib.
2. **Status tarixçəsi** saxlanılmır (04.12.2026): status dəyişiklikləri 6-cı bölmədəki qayda ilə bərpa olunmalıdır.
3. **Backend-lə dəqiqləşdirilməli:**
   - abunəliyi kimin sildiyi (istifadəçi / call center) yazılırmı? Yazılmırsa, `USER_CANCELLED` və `ADMIN_DEACTIVATED` bir "Deaktiv edilib" kateqoriyasında birləşəcək;
   - uğursuz ödənişdən sonra çıxış dərhal kəsilirmi, yoxsa təkrar cəhdlər bitənə qədər qalır?
   - Avto hesabat: hesabat hansı maşına aiddir (nömrə, VIN, SMSRadar avtomobil ID-si)? Uğursuz cəhdlər saxlanılırmı? Pul çıxıb hesabat verilməyibsə (geri qaytarma) ayrıca status varmı? Hər ödənişin **metodu** (virtual balans, operator balansı, kart) saxlanılırmı? Charge analitikası üçün lazımdır; DEMO-da metod abunəlik ödənişləri ilə eyni nisbətlə seçilir.
4. **Log** brauzerdə saxlanılır — komanda üçün backend saxlanması lazımdır.
   - **Komandanın qərarı gözlənilir:** Log-da 03.12 və 17.12 tarixli köhnə data versiyası ilə Set edilmiş xanalar qalıb. Silinmir, "köhnə data" kimi boz göstərilir ([§4.2](#42-ümumi-statistika--analyticsusers)). Silinsinmi — komanda qərar verməlidir; lazım olsa gün sütunu başlıqdakı düymə ilə silinir.
5. **IMPORTED (Excel) dataset** — import UI-ı silinib; kod backend gəldikdən sonra tam silinə bilər. Abunəlik analitikası onun üçün `UNAVAILABLE` qaytarır.
6. **Real avtorizasiya** qoşulmalıdır ([§7](#7-icazələr)); ona qədər production build açılmır.
7. **Real API halları:** xəta, boş cavab və yüklənmə yalnız simulyasiya ilə yoxlanıb, API qoşulanda yenidən yoxlanmalıdır. Cavab heç gəlmirsə yüklənmə göstəricisi qalır — vaxt limitini (timeout → xəta) backend adapteri verməlidir.
8. **Demo sürəti:** baza və hesablamalar Web Worker-dədir (`services/worker/`; açılmasa əsas axına qayıdır). Qurulan baza brauzerdə saxlanır (`mock/baseStore.js`, IndexedDB `smsradar-demo-base`, ~17 MB); gün, `DEMO_CONFIG.version` və ya build dəyişəndə yenidən qurulur, ona görə günün ilk açılışı sonrakılardan yavaşdır. Real sistemdə hesablamanı backend edəcək, worker və bu saxlanma silinəcək. Baza yeni qurulanda Charge analitikasında ilk tab dəyişməsi ~3 saniyə çəkə bilər; bu müddətdə əvvəlki tabın rəqəmləri görünür (sonra ~0,2 saniyə).
9. **DEMO qüsuru:** 478 abunəliyin 2025-dən 2026-ya keçid ödənişi 30 / 90 günlük dövrdən tez və ya gec düşür (yaradılmış tarixçə ilə əsas bazanın birləşdiyi yer). 2026-nın içindəki ödənişlər dəqiqdir. Real dataya aidiyyəti yoxdur.
10. **Dev server:** yeni başlayanda ilk açılan səhifə "Aborted because … lazyPages.js is not accepted" xətası verə bilər (səhifələr ilk açılışda kompilyasiya olunur). Səhifəni yeniləmək kifayətdir; hazır build-də bu mexanizm yoxdur.

## 11. Servis müqaviləsi (AnalyticsService)

UI məlumatı yalnız bu servisdən alır (`services/ServiceContext` → `useAnalyticsService()`). Hazırkı implementasiya DEMO mock adapteridir (`services/analyticsService.js`). Backend adapteri eyni metodları eyni formada qaytarmalıdır. Səhifələr dəyişmir.

Proyekt JavaScript-ə keçdiyi üçün tiplər koddan silinib. Bu sənəd müqavilənin tək mənbəyidir. Aşağıda TypeScript sintaksisi yalnız formaları göstərmək üçündür.

Endpoint adları təsdiqlənməyib. Ümumi qaydalar:

- ID-lər sətirdir.
- Ani vaxtlar ISO 8601 UTC formatındadır.
- `CalendarDate` = `'YYYY-MM-DD'` (Asia/Baku günü).
- Telefon: UI hər siyahıda **tam nömrə** göstərir (`phone`, `994XXXXXXXXX`); `maskedPhone` da qaytarılır. Bölməni yalnız sahibi görür (qərar 04.12.2026).

### Ümumi formalar

```ts
ServiceResult<T> = {
  availability: 'SUCCESS' | 'EMPTY' | 'PARTIAL' | 'UNAVAILABLE'
  data: T
  covered?: { from, to }       // xülasələrdə, PARTIAL olanda: datanın əhatə etdiyi günlər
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
  search?: string,   // ID-lər, tam telefon nömrəsi, DQN üzrə sərbəst mətn
  phone?: string     // telefon, istənilən yazılışda (tam nömrəyə görə)
}
```

`search`, `phone` və `plate` həssas sahələrdir. UI onları URL-də və ya yaddaşda saxlamır, yalnız sorğuda göndərir.

> `to` həm UI-da, həm servisdə daxildir: UI-da 30.11 görünürsə servisə `to = '2026-11-30'` gedir.

### Metodlar

#### Gündəlik göstəricilər və qrafiklər

| Metod | Sorğu | Cavab |
|---|---|---|
| `getDailyMetrics` | `RangeQuery & { metricKeys?: string[] }` | `ServiceResult<DailyMetric[]>` |
| `getDatasetBounds` | `dataset` | `{ first, last } \| null` (data olan ilk və son gün, `CalendarDate`) |
| `getUniqueIntervalCounts` ¹ | `RangeQuery` | `ServiceResult<Record<metricKey, number \| null>>`. UNIQUE_FLOW göstəricilərinin bütün interval üzrə distinct sayı (gündəlik unikalların cəmi deyil) |
| `getSubscriptionStatusDistribution` | `{ dataset, date, service }` | `ServiceResult<Partial<Record<SubscriptionStatus, number>>>` — panel vahidi ilə: Premium / İmtahan istifadəçi başına bir status (açıq abunəlik varsa onun), silinmiş maşın yoxdur, Vəsiqələr hər abunəlik; cəmi = `<xidmət>_total` |
| `getSubscriptionEventSeries` | `RangeQuery & { service }` | `ServiceResult<{ date, counts: { activation, deactivation } \| null }[]>` |
| `getChargeStatusSeries` | `RangeQuery` | `ServiceResult<{ date, counts: Record<ChargeStatus, number> \| null }[]>` |
| `getDashboardMonthly` | `{ dataset, to }` | `ServiceResult<{ to, months: DashboardMonth[] } \| null>` — Ümumi panelin aylıq qrafikləri: `to`-nun ayınadək son 12 təqvim ayı (datanın ilk ayından əvvəlkilər yoxdur), hər ay = həmin ayın İÇİNDƏ baş verənlər. `to` datanın son günündən sonradırsa həmin günə kəsilir (`PARTIAL`, `data.to` = istifadə olunan gün); ilk günündən əvvəldirsə və ya `imported` → `UNAVAILABLE` |

`DashboardMonth` = `{ month: 'YYYY-MM', partial, subscriptions: Record<Service, { NEW, RETURNING, DELETED, NO_BALANCE }>, cardCustomers, lotteryChances, premiumExam: { STARTED, STOPPED }, newUsers, vehicleAdditions, charges: { SUCCESS, FAILED } }`. `NEW` / `RETURNING` = ilk / yenidən aktivləşmə (`SUBSCRIPTION_ACTIVATED` / `_REACTIVATED`), `DELETED` = Aktiv → Deaktiv / Ləğv edilib, `NO_BALANCE` = Aktiv → Balans yoxdur. Eynilik: `NEW + RETURNING − DELETED − NO_BALANCE` = `<service>_active`-in ay ərzində dəyişməsi; `cardCustomers`, `lotteryChances`, `STARTED − STOPPED` = `card_customers_total`, `lottery_chances_total`, `premium_exam_active_users`-in dəyişməsi.

`getSubscriptionEventSeries` və `getChargeStatusSeries` (gündəlik) UI tərəfindən artıq çağırılmır: Ümumi panelin qrafikləri aylıqdır.

Gündəlik göstəricilər (`registry/metrics.js`, 47 açar). `SNAPSHOT` = günün sonundakı vəziyyət, `FLOW` = gün ərzindəki hadisələrin sayı, `UNIQUE_FLOW` = gün ərzində distinct say (günlər üzrə toplanmır).

| Açar | Ad | Tip | Vahid | Mənası |
|---|---|---|---|---|
| `vehicles_active` | Avtomobillər — aktiv abunəliklər | SNAPSHOT | SUBSCRIPTION | Günün sonuna ACTIVE statusunda olan abunəliklər. |
| `vehicles_inactive` | Avtomobillər — silinən | SNAPSHOT | SUBSCRIPTION | Günün sonunadək silinmiş (deaktiv edilmiş) avtomobillər. Bazada deyil, `vehicles_total`-a daxil deyil. Analitikanın status ağacı və status paylanması bazanı göstərir, Silinəni yox. |
| `vehicles_total` | Avtomobillər — ümumi abunəliklər | SNAPSHOT | SUBSCRIPTION | Günün sonuna bazada olan avtomobillər: Aktiv + Balans yoxdur. |
| `<xidmət>_no_balance` | Balans yoxdur (4 xidmət) | SNAPSHOT | SUBSCRIPTION | Günün sonuna Balans yoxdur və ya Gözləmədə olanlar (`vehicles_`, `premium_`, `exam_`, `licenses_`). |
| `premium_active` | Premium — aktiv abunəliklər | SNAPSHOT | SUBSCRIPTION | Günün sonuna ACTIVE statusunda olan abunəliklər. |
| `premium_inactive` | Premium — deaktiv | SNAPSHOT | SUBSCRIPTION | **İstifadəçi** sayılır: bütün abunəlikləri silinmiş olanlar. |
| `premium_total` | Premium — ümumi | SNAPSHOT | SUBSCRIPTION | **İstifadəçi** sayılır: ən azı bir dəfə abunə olanlar = Aktiv + Balans yoxdur + Deaktiv. |
| `exam_active` | İmtahan — aktiv abunəliklər | SNAPSHOT | SUBSCRIPTION | Günün sonuna ACTIVE statusunda olan abunəliklər. |
| `exam_inactive` | İmtahan — deaktiv | SNAPSHOT | SUBSCRIPTION | **İstifadəçi** sayılır: bütün abunəlikləri silinmiş olanlar. |
| `exam_total` | İmtahan — ümumi | SNAPSHOT | SUBSCRIPTION | **İstifadəçi** sayılır: ən azı bir dəfə abunə olanlar = Aktiv + Balans yoxdur + Deaktiv. |
| `licenses_active` | Vəsiqələr — aktiv abunəliklər | SNAPSHOT | SUBSCRIPTION | Günün sonuna ACTIVE statusunda olan abunəliklər. |
| `licenses_inactive` | Vəsiqələr — silinən | SNAPSHOT | SUBSCRIPTION | Günün sonunadək silinmiş vəsiqələr (Deaktiv + Ləğv edilib). `licenses_total`-a daxildir. |
| `licenses_total` | Vəsiqələr — ümumi abunəliklər | SNAPSHOT | SUBSCRIPTION | Aktiv + Balans yoxdur + Silinən. |
| `card_customers_total` | Kart müştəriləri | SNAPSHOT | USER | Günün sonuna qədər kart əlavə etmiş distinct istifadəçilər (sonradan silsələr də). |
| `card_customers_active` | Aktiv kart | SNAPSHOT | USER | Günün sonuna kartı olan istifadəçilər. |
| `card_customers_deleted` | Kartı silinmiş | SNAPSHOT | USER | Kart əlavə edib, günün sonuna kartı silinmiş istifadəçilər (Ümumi − Aktiv). |
| `auto_report_azn3` | Avto hesabat — 3 AZN | SNAPSHOT | REPORT | Günün sonunadək satılmış (ödənişi uğurlu) 3 AZN-lik hesabatlar — kumulyativ. |
| `auto_report_azn6` | Avto hesabat — 6 AZN | SNAPSHOT | REPORT | Günün sonunadək satılmış (ödənişi uğurlu) 6 AZN-lik hesabatlar — kumulyativ. |
| `auto_report_total` | Avto hesabat — cəmi (3 + 6 AZN) | SNAPSHOT | REPORT | Günün sonunadək satılmış hesabatların cəmi (Excel-də "Avto hesabat sayı"). |
| `auto_report_attempts` | Avto hesabat — ödəniş cəhdləri | FLOW | TRANSACTION | Gün ərzində hesabat üçün bütün ödəniş cəhdləri (uğurlu + uğursuz). |
| `auto_report_successful` | Avto hesabat — uğurlu ödənişlər | FLOW | TRANSACTION | Gün ərzində pulu çıxan və hesabatı verilən cəhdlər (satılan hesabatlar). |
| `auto_report_failed` | Avto hesabat — uğursuz ödənişlər | FLOW | TRANSACTION | Gün ərzində pulu çıxmayan cəhdlər (balans yoxdur, kart rədd edib və s.). |
| `auto_report_successful_azn3` / `_azn6` | Avto hesabat — uğurlu ödənişlər (3 / 6 AZN) | FLOW | TRANSACTION | Uğurlu cəhdlər paket üzrə (3 AZN + 6 AZN = `auto_report_successful`). Ümumi paneldə qrafikin tooltip-i / cədvəli. |
| `auto_report_failed_azn3` / `_azn6` | Avto hesabat — uğursuz ödənişlər (3 / 6 AZN) | FLOW | TRANSACTION | Uğursuz cəhdlər paket üzrə (3 AZN + 6 AZN = `auto_report_failed`). |
| `lottery_chances_total` | Loto şansları | SNAPSHOT | CHANCE | Gün sonuna mövcud şanslar. |
| `lottery_users_total` | Şansı olan istifadəçilər | SNAPSHOT | USER | Gün sonuna ən azı bir şansı olan istifadəçilər. |
| `premium_exam_active_users` | Premium + İmtahan aktiv | SNAPSHOT | USER | Premium və İmtahan abunəliyi eyni anda aktiv olan distinct istifadəçilər (iki sayın cəmi deyil). |
| `users_total` | Ümumi istifadəçilər | SNAPSHOT | USER | Günün sonuna qeydiyyatda olan bütün istifadəçilər (İstifadəçilər siyahısı ilə eyni). |
| `users_active` | Aktiv istifadəçilər | SNAPSHOT | USER | Günün sonuna hesabı aktiv olanlar (`users_total` − `users_inactive`). |
| `users_inactive` | Deaktiv istifadəçilər | SNAPSHOT | USER | Günün sonuna hesabı silinmiş (Silinib) istifadəçilər — silinmə tarixi lazımdır. |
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

#### Ümumi statistika — `getUserRegistrations(q)`

```ts
q = ListQuery<'registeredAt' | 'userId' | 'lotteryChances'> & {
  platform?, userId?,
  services?: Partial<Record<'VEHICLES' | 'LICENSES' | 'EXAM' | 'PREMIUM', ServiceFilter>>,
  //   ServiceFilter = 'ACTIVE' | 'NO_BALANCE' | 'OPEN' | 'DEACTIVATED' — `to` günündəki status (OPEN: Aktiv və ya Balans yoxdur; DEACTIVATED: hamısı silinib, VEHICLES-də yoxdur)
  accountStatus?: 'ACTIVE' | 'DELETED',
  autoReport?: 'AZN_3' | 'AZN_6' | 'FAILED_ANY' | 'FAILED_ONLY',   // `to`-ya qədər: paketdən ən azı bir hesabat alanlar / ən azı bir uğursuz cəhd / cəhd edib, ala bilməyənlər
  card?: 'ADDED' | 'ACTIVE' | 'DELETED',   // `to`-ya qədər kart əlavə edənlər (sonradan silsə də) / kartı olanlar / kartı silinmişlər
  lottery?: 'WITH',      // `to`-ya qədər ən azı bir Loto şansı olanlar
}
// from / to: qeydiyyat tarixi intervalı; bütün göstəricilər `to` gününə görə hesablanır.

→ ServiceResult<Page<UserListRow>>

UserListRow = {
  userId, maskedPhone, platform, registeredAt,
  operator: 'AZERCELL' | 'BAKCELL' | 'NAR' | …,
  accountStatus,
  autoReports: { AZN_3: number, AZN_6: number },  // `to` daxil olmaqla alınan (uğurlu) Avto hesabatlar, paketə görə
  lotteryChances: number,                       // `to` daxil olmaqla uğurlu Premium ödənişlərinin sayı
  hasCard: boolean,                             // `to`-ya qədər kart əlavə edib
  cardActive: boolean,                          // `to` günü kartı var (hasCard && !cardActive = Kartı silinmiş)
  services: Record<Service, SubscriptionStatus[]>   // `to` günündəki abunəlik statusları (gündəlik snapshot ilə eyni)
}

sums = {
  lotteryChances: number,     // bütün filtrlənmiş istifadəçilərin şansları
  autoReportAzn3, autoReportAzn6: number,   // filtrlənmiş istifadəçilərin aldığı hesabatlar; başqa filtr olmadıqda = auto_report_azn3 / _azn6
  VEHICLES, LICENSES, EXAM, PREMIUM: number
  //   hər xidmət üçün filtrin saydığı abunəliklər (filtr yoxdursa, hamısı)
  //   başqa filtr olmadıqda = həmin günün `<xidmət>_active` / `<xidmət>_total` göstəricisi
}
```

Set → Log dəyərləri bu `sums` və `total` sahələrindən götürülür ([§4.2 Ümumi statistika](#42-ümumi-statistika--analyticsusers)).

#### Detal siyahıları

| Metod | Sorğu (ListQuery + filtrlər) | Sətir |
|---|---|---|
| `getSubscriptionEvents` | `service?`, `status?`, `eventType?`, `eventGroup?` (`activation` / `deactivation` / `creation`), `initiatedBy?` (`USER` / `ADMIN` / `SYSTEM`), `subscriptionId?`, `userId?`; sətirdə tam `phone` | `SubscriptionEvent` — Abunəlik hadisələri səhifəsi (`/analytics/events`) |
| `getVehicleAdditions` | `platform?`, `status?`, `vehicleId?`, `userId?`, `plate?` | `VehicleAdded` |
| `getChargeAttempts` | `service?`, `status?`, `method?`, `subscriptionId?`, `transactionId?`, `userId?` | `ChargeAttempt` (`transactionId` üzrə dublikatsız) + Avto hesabat cəhdləri: `service: 'AUTO_REPORT'`, `subscriptionId: null`, `chargedAt` = `attemptedAt` |

Xülasə kartları (cədvəl filtrlərindən asılı deyil; interval datadan kənara çıxırsa → `PARTIAL`, siyahı ilə eyni mövcud qeydlər sayılır, `covered` = əhatə olunan günlər; data yoxdursa → `UNAVAILABLE`, dəyərlər `null`):

| Metod | Cavab |
|---|---|
| `getUserSummary(RangeQuery)` ¹ | `{ total, android, ios, other }` |
| `getVehicleSummary(RangeQuery)` | `{ additions, uniqueUsers, uniqueVehicles }` |
| `getSubscriptionSummary(RangeQuery & { service? })` ¹ | `{ total, active, noBalance, deleted, inactive }` (son gün, panel vahidi ilə: Premium / İmtahan istifadəçi başına bir status (açıq abunəlik varsa onun), silinmiş maşın yoxdur, Vəsiqələr hər abunəlik; `noBalance` = NO_BALANCE + PENDING; `deleted` = INACTIVE + CANCELLED, VEHICLES-də 0; `total` = active + noBalance + deleted = Ümumi panelin kartı) + `{ created, deletions, deletionsFromActive, deletionsFromNoBalance, activated, deactivated }` (interval; `deletions` = silinmiş olmayan statusdan INACTIVE/CANCELLED-ə keçid; `deletions` = `deletionsFromActive` (ACTIVE-dən; = lifecycle USER_CANCELLED + ADMIN_DEACTIVATED) + `deletionsFromNoBalance` (qalanı; həm aktiv ikən, həm sonra silinən vahid yalnız birincidə); PREMIUM / EXAM-da `created` və `deletions` fərqli istifadəçilərdir, xidmətsiz sorğu = tabların cəmi) |
| `getChargeSummary(RangeQuery)` | `{ attempts, successful, failed, uniqueSuccessfulSubscriptions }` — Avto hesabat cəhdləri daxil, unikal abunəlikdən başqa |

Əlavə ¹: `getUserInfo({ dataset, userId, asOf })`, `getSubscriptionInfo(RangeQuery & { subscriptionId })`.

IMPORTED dataset üçün detal metodları `availability: 'UNAVAILABLE'` qaytarır.

#### Abunəlik analitikası (lifecycle)

Bütün panellərlə eyni baza: `demo` (istifadəçilər, abunəlik status dəyişiklikləri, ödənişlər; vəziyyət tarixi 31.01.2024 – bu gün; Premium, İmtahan, Avtomobillər, Vəsiqələr). Premium / İmtahan istifadəçi üzrə sayılır, Avtomobillər / Vəsiqələr abunəlik üzrə (hər maşın / vəsiqə bir sətir; "Ümumi" = əlavə olunan abunəliklər, "qeydiyyat" = abunəliyin `createdAt`-i). `imported` (Excel) abunəlik tarixçəsi olmadığı üçün `UNAVAILABLE` qaytarır — demo fallback yoxdur. Mənbə müqaviləsi: [§6](#6-backend-inteqrasiyası).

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
| `getLifecycleSummary` | — | `{ population, total, segments: { ACTIVE, FORMER, NEVER_PAID (Premium), NEVER_SUBSCRIBED, UNKNOWN }, open: { total }, cards: Record<cardId, { availability: 'SUCCESS' \| 'NOT_APPLICABLE', value }>, subscribed: { total, parts: { active, noBalance, deactivated } }, users?: { total, owners, none } }` — `users` only for SUBSCRIPTION-unit services (VEHICLES, LICENSES): registered users up to the cutoff (= `users_total` = PREMIUM `total`), `owners` = distinct users among the subscription rows, `none = total - owners`; `subscribed` and `cards.activeFirst`, `cards.returningActive`, `cards.onceInactive`, `cards.multiInactive` for every service (parts sum to total and equal the Ümumi panel's `<p>_active / _no_balance / _inactive / _total`; VEHICLES rows exclude deleted subscriptions; `subscribed`, `noBalance`, `deactivated` and those card ids are also drill-down `cardId`s) |
| `getActiveSubscriberTenure` | `tenureMode?: 'firstActivation' \| 'currentContinuous' \| 'totalActive'` | `{ mode, total, buckets: { id, label, count }[] }` |
| `getCumulativeActivationMetrics` | — | `{ total, buckets }` (üst-üstə düşür: LAST_1M ⊂ … ⊂ LAST_12M; LAST_12M + OLDER_1Y + UNKNOWN = aktiv) |
| `getUserBaseDistribution` | — | `{ total, buckets }` (ACTIVE / FORMER / NEVER_SUBSCRIBED / UNKNOWN) |
| `getFormerSubscriberFrequency` | — | `{ total, buckets }` (P1, P2, P3_PLUS, UNKNOWN) |
| `getSubscriptionDurationDistribution` | `completedDurationMode?: 'lastCompletedPeriod' \| 'firstPeriod' \| 'totalActive'` | `{ mode, total, buckets }` |
| `getChurnRecencyDistribution` | — | `{ total, buckets }` |
| `getDeactivationReasonDistribution` | — | `{ total, buckets }` (USER_CANCELLED, NO_BALANCE — Balans yoxdur, ADMIN_DEACTIVATED, OTHER, UNKNOWN; ekran adı xidmətə görə — [§5](#5-abunəlik-analitikasının-hesablama-qaydaları)) |
| `getActiveSubscriberComposition` | — | `{ total, buckets }` (FIRST_PERIOD / RETURNING / UNKNOWN) |
| `getChartTrend` | `chartId`: `monthlyFlow`, `frequencyFlow` | `{ months: { month: 'YYYY-MM', buckets: { id, label, count }[], activeEnd, activeStart, partial, deletedNotActive?, deactivatedBack? }[] }` (`deactivatedBack` yalnız `monthlyFlow`-da: ay içində deaktiv edib, ay sonuna yenə Aktiv olanlar; `deletedNotActive` yalnız `monthlyFlow`-da: ayda Aktiv olmadan — Balans yoxdur / Gözləmədə ikən — silinən / deaktiv edilən sətirlər; `getSubscriptionSummary` → `deletionsFromNoBalance` ilə eyni) (`partial` = vəziyyət tarixinin ayı və ay hələ bitməyib) — son 12 təqvim ayı, hər ayda baş verən hadisələr (cari ay vəziyyət tarixinədək). Kateqoriyaların qrupu (`REGISTERED` / `ACTIVATED` / `DEACTIVATED`) registry-dədir. `activeEnd` = ay sonu aktiv (`chartId: 'monthly'`, `categoryId: 'ACTIVE_END'`), `activeStart` = əvvəlki ayın `activeEnd`-i. Siyahı: `getLifecycleUsers({ chartId, categoryId, mode: 'YYYY-MM' })`. Başqa `chartId` → `UNAVAILABLE` |
| `getMonthlyMovement` | — | `{ months: { month: 'YYYY-MM', REGISTERED, ACTIVATED, NEW, RETURNING, STOPPED, stopReasons: Record<EndReason, number>, ACTIVE_END, activeStart }[] }` (`ACTIVATED` = NEW və ya RETURNING, istifadəçi bir dəfə; `stopReasons` cəmi = STOPPED, ayda bitən son dövrün səbəbi) — vəziyyət tarixinin ayı daxil son 12 təqvim ayı (tarixçədən əvvəlki aylar yoxdur; cari ay vəziyyət tarixinədək). İstifadəçi sayıdır, hadisə sayı deyil. `activeStart` = əvvəlki ayın `ACTIVE_END`-i. Siyahı: `chartId: 'monthly'`, `categoryId`, `mode: 'YYYY-MM'` |
| `getLifecycleUsers` | `cardId` (`total` və ya 6 kartdan biri) **və ya** `chartId + categoryId + mode?`; `search?` (User ID / telefon; abunəlik vahidində həm də Abunəlik ID / maşın nömrəsi / vəsiqə), `sort?: { key, dir }`, `limit?` (≤ 100 001), `offset?` | `{ rows: UserSubscriptionLifecycle[], total }` — `total` klik edilən rəqəmə bərabərdir |
| `getUserSubscriptionTimeline` | `rowId` (köhnə: `userId`) | `{ lifecycle, periods, pauses, charges }` — yalnız vəziyyət tarixinə qədər; abunəlik vahidində ödənişlər yalnız həmin abunəliyindir |

Müddət hədləri və hesablama qaydaları: [§5](#5-abunəlik-analitikasının-hesablama-qaydaları). `UNKNOWN` və `OTHER` real datada boş qalır; UI boş "Naməlum"u göstərmir.

Kartlar (`cardId`): `active`, `everUsed` (= active + former), `former`, `neverSubscribed` (yalnız ALL; başqa populyasiyada NOT_APPLICABLE), `singlePeriodInactive` (former-in içindən), `returningActive` (active-in içindən). Ağac kartları: `subscribed`, `noBalance`, `deactivated`, `activeFirst`, `onceInactive`, `multiInactive`, `neverActive`.

```ts
UserSubscriptionLifecycle = {
  rowId,                     // sətrin açarı: PREMIUM / EXAM → userId, VEHICLES / LICENSES → subscriptionId
  subscriptionId?, subscriptionDisplay?,   // yalnız abunəlik vahidində (maşın nömrəsi / vəsiqə)
  userId, service, phone, registeredAt,    // abunəlik vahidində registeredAt = abunəliyin createdAt-i
  accessStatus: 'ACTIVE' | 'INACTIVE' | 'UNKNOWN',
  lifecycleSegment: 'ACTIVE' | 'FORMER' | 'NEVER_PAID' | 'NEVER_SUBSCRIBED' | 'UNKNOWN',   // NEVER_PAID: qoşulub, pulu heç vaxt çıxmayıb
  billingStatus, subscriptionIds,
  firstActivatedAt, lastActivatedAt, lastDeactivatedAt,          // ISO | null
  subscriptionPeriodCount, completedPeriodCount,                 // number | null (null = məlum deyil, 0 deyil)
  currentActiveDurationMs, totalActiveDurationMs, firstPeriodDurationMs,
  lastCompletedPeriodDurationMs, timeSinceStopMs, timeSinceFirstActivationMs,   // number | null
  successfulChargeCount, lastChargeAt, hasEverPaid, hasConfirmedReactivation,
  lastDeactivationReason: EndReason | null,
}
```

Hesablama qaydaları, backend-in verməli olduğu xam məlumat (abunəlik intervalları, ödəniş cəhdləri) və statusların intervala çevrilməsi: yuxarıdakı bölmələr (§2 və §5 qaydalar, §6 backend inteqrasiyası).

#### Abunəlik analitikası → Avto hesabat

Avto hesabat **abunəlik deyil**: istifadəçi maşının tarixçəsini yoxlamaq üçün bir dəfə 3 AZN və ya 6 AZN ödəyir. Lifecycle metodları onu qəbul etmir (`service: 'AUTO_REPORT'` → `UNAVAILABLE`); öz metodları var. Hamısı eyni bazadandır (`demo`: istifadəçilər + hesabat ödəniş cəhdləri), vəziyyət tarixinin sonunadək. Qaydalar: [§2 və §4.3](#43-abunəlik-analitikası--analyticssubscription-analytics).

```ts
AutoReportQuery = { dataset: 'demo', asOf: CalendarDate }   // başqa dataset / tarix → UNAVAILABLE
```

| Metod | Əlavə sorğu | Cavab (`data`) |
|---|---|---|
| `getAutoReportSummary` | — | `{ cards: { total, success, failed, successAzn3, successAzn6, users, neverTried, tried, buyers, repeatBuyers, failedOnly } }` — total = success + failed, success = successAzn3 + successAzn6 (= `auto_report_azn3` / `_azn6` / `_total` həmin gün); users = `users_total` = neverTried + tried; tried = buyers + failedOnly; buyers = buyersAzn3Only + buyersAzn6Only + buyersBoth; failedOnly = failedAzn3Only + failedAzn6Only + failedBoth (cəhd etdiyi paket) |
| `getAutoReportMonthly` | — | `{ months: { month: 'YYYY-MM', counts: Record<AutoReportCategory, number>, partial }[] }` — son 12 təqvim ayı, ayın İÇİNDƏ edilən cəhdlər |
| `getAutoReportDaily` | `month?: 'YYYY-MM'` (aylıq qrafikin aylarından biri; default — vəziyyət tarixinin ayı) | `{ month, months, days: { date, counts }[] }` — ayın günləri vəziyyət tarixinədək; hər gün = `auto_report_attempts` / `_successful` / `_failed` |
| `getAutoReportRows` | `cardId` **və ya** `chartId: 'monthly' \| 'daily'` + `categoryId` (`SUCCESS_AZN_3` …, `SUCCESS`, `FAILED`, `ALL`) + `mode` (ay / gün); `search?` (User ID / telefon / maşın nömrəsi / tranzaksiya), `sort?`, `limit?` (≤ 100 001), `offset?` | `{ kind: 'ATTEMPT' \| 'USER', rows, total }` — `total` klik edilən rəqəmə bərabərdir. İstifadəçi kartları (`users`, `neverTried`, `tried`, `buyers`, `repeatBuyers`, `failedOnly`) istifadəçi sətirləri qaytarır |

```ts
AutoReportCategory = 'SUCCESS_AZN_3' | 'SUCCESS_AZN_6' | 'FAILED_AZN_3' | 'FAILED_AZN_6'
AutoReportAttemptRow = { rowId, transactionId, userId, phone, maskedPhone, package: 'AZN_3' | 'AZN_6', amount, plate,
                         status: 'SUCCESS' | 'FAILED', errorCode?, errorMessage?, attemptedAt }
AutoReportUserRow = { rowId, userId, phone, registeredAt, attempts, sold, soldAzn3, soldAzn6, failed,
                      firstSoldAt, lastSoldAt, lastAttemptAt }
```

#### Log (Set)

| Metod | Təsvir |
|---|---|
| `listLogCells(dataset)` | Bütün xanalar |
| `saveLogCell(cell)` | Eyni kateqoriya + gün + sütun üzərinə yazılır |
| `deleteLogCells({ dataset, date?, category?, column? })` | Bütün verilmiş sahələrə uyğun xanaları silir |

```ts
LogCell = {
  datasetId, date: CalendarDate,
  category: 'VEHICLES' | 'PREMIUM_USERS' | 'EXAM' | 'DRIVING_LICENSES' | 'CARD_CUSTOMERS'
          | 'AUTO_REPORT_AZN3' | 'AUTO_REPORT_AZN6' | 'CHANCE' | 'PREMIUM_EXAM_ACTIVE',
  column: 'ACTIVE' | 'ALL',
  value: number,
  filters: string,     // dəyəri yaradan filtrlərin mətni (xananın tooltip-i)
  savedAt: string,
  dataVersion?: number, // demo: Set anındakı DEMO_CONFIG.version
  stale?: true         // yalnız oxunanda (listLogCells): demo xanası başqa data versiyasındandır
}
```

Hazırda IndexedDB-də saxlanılır. Backend gələndə server saxlanmasına keçməlidir.

#### Charge analitikası

`ChargeMethodQuery = { dataset, from, to, service? }` (`service`: `Service | 'AUTO_REPORT'`; yoxdursa — bütün abunəliklər + Avto hesabat). Yalnız `status = SUCCESS` ödənişlər (dublikatsız, `transactionId`), `chargedAt` günü [from, to] daxilində. `method`: `VIRTUAL_BALANCE | MOBILE_BALANCE | BANK_CARD`.

| Metod | Cavab (`data`) |
| --- | --- |
| `getChargeMethodSummary(ChargeMethodQuery)` | `{ total: { payments, amount, users }, methods: { [method]: { payments, amount, users } }, users: { total, onlyOne: { [method]: n }, several } }` |
| `getChargeMethodUsers(ChargeMethodQuery & { part, search?, sortBy?, sortOrder?, page, pageSize })` — `part`: `'all'`, metod (bütün ödənişləri bu metodla), `'several'` və ya `'WITH_<metod>'` (bu metodla ən azı bir ödəniş); `search`: User ID / telefon | `{ rows: [{ userId, phone, payments, VIRTUAL_BALANCE, MOBILE_BALANCE, BANK_CARD, firstPaidAt, lastPaidAt }], total }` — `total` = `getChargeMethodSummary().users`-in uyğun hissəsi; `WITH_<metod>` üçün `methods[metod].users` |
| `getChargeMethodMonthly({ dataset, to, service? })` | `{ months: [{ month: 'YYYY-MM', partial, total, VIRTUAL_BALANCE, MOBILE_BALANCE, BANK_CARD }] }` — **istifadəçi** sayı (`total` = ayın fərqli ödəyənləri, metodların cəmi deyil); son 12 ay, `to` ayına qədər |

Qaydalar: `Σ methods.payments = total.payments`; `Σ users.onlyOne + users.several = users.total`; `methods[m].payments = getChargeAttempts({ method: m, status: 'SUCCESS' }).total` (Avto hesabat daxil); Avto hesabatda gün = `attemptedAt`; hər ay = həmin ayın `getChargeMethodSummary`. IMPORTED → `UNAVAILABLE`.

#### Import (yalnız servis səviyyəsində, UI yoxdur)

`importDailyMetrics(rows, { policy, overrides? })`, `previewImportConflicts(rows)`: IMPORTED dataset üçün gündəlik göstəricilər. UI-dan silinib. Backend gəldikdən sonra bu metodlar müqavilədən çıxarıla bilər.

#### UI-ın istifadə etmədiyi metodlar

Bu metodlar mock adapterdə var, amma hazırkı səhifələr onları çağırmır. Backend onları **ilk mərhələdə yazmaya bilər**:

- `getUniqueIntervalCounts`
- `getSubscriptionEventSeries`, `getChargeStatusSeries`
- `getUserSummary`, `getUserInfo`, `getSubscriptionInfo`
- `getSubscriptionSummary` (testlər səhifələrin rəqəmlərini onunla tutuşdurur)
- `importDailyMetrics`, `previewImportConflicts`

Backend-in mütləq verməli olduğu metodlar: gündəlik göstəricilər və qrafiklər (`getDailyMetrics`, `getDatasetBounds`, `getSubscriptionStatusDistribution`, `getDashboardMonthly`), `getUserRegistrations`, `getSubscriptionEvents`, `getVehicleAdditions`, `getChargeAttempts`, xülasələr (`getVehicleSummary`, `getChargeSummary`), Log metodları, Abunəlik analitikası metodları (və ya Variant B-də onların xam datası), Charge analitikası metodları (`getChargeMethodSummary`, `getChargeMethodUsers`, `getChargeMethodMonthly`) və Avto hesabat metodları (və ya `AutoReportPayment` xam datası).

### Data modelləri

```ts
DailyMetric = { datasetId, date, metricKey, service: Service | '', value: number | null, source, updatedAt }

Subscription = { subscriptionId, userId, service, object: { kind, id, display }, createdAt }
SubscriptionEvent = {
  eventId, subscriptionId, userId, maskedPhone, service, object,
  eventType: 'SUBSCRIPTION_CREATED' | 'SUBSCRIPTION_ACTIVATED' | 'SUBSCRIPTION_REACTIVATED'
           | 'SUBSCRIPTION_DEACTIVATED' | 'SUBSCRIPTION_EXPIRED' | 'SUBSCRIPTION_CANCELLED',
  previousStatus: SubscriptionStatus | null, status, occurredAt,
  initiatedBy: 'USER' | 'ADMIN' | 'SYSTEM'   // kim dəyişib: istifadəçi, admin / call center, ödəniş sistemi
}
// SUBSCRIPTION_EXPIRED (müddət bitib) → status NO_BALANCE (Balans yoxdur), real sistemdəki kimi.
VehicleAdded = { eventId, vehicleId, userId, maskedPhone, plate, subscriptionId, platform, status, addedAt, additionType }
ChargeAttempt = { transactionId, subscriptionId, userId, maskedPhone, service, status, method, chargedAt, amount, errorCode?, errorMessage? }   // method: 'VIRTUAL_BALANCE' | 'MOBILE_BALANCE' | 'BANK_CARD'; amount = 1 AZN per period (30 days; LICENSES 90)
// Avto hesabat: abunəlik deyil — hər hesabat ödəniş cəhdi bir sətir (uğursuz cəhd təkrarlansa, yeni sətir).
AutoReportPayment = { transactionId, userId, maskedPhone, package: 'AZN_3' | 'AZN_6', amount: 3 | 6, plate,
                      method: 'VIRTUAL_BALANCE' | 'MOBILE_BALANCE' | 'BANK_CARD',
                      status: 'SUCCESS' | 'FAILED', errorCode?, errorMessage?, attemptedAt }
```

Enum dəyərləri və AZ adları: `registry/enums.js`, `registry/labels.js`.

- `Service` = `VEHICLES | PREMIUM | EXAM | LICENSES`.
- `SubscriptionStatus` = `ACTIVE | INACTIVE | NO_BALANCE | PENDING | CANCELLED` (SMSRadar-da "Naməlum" status yoxdur).
- `ChargeStatus` = `SUCCESS | FAILED` (pul çıxıb → Aktiv, çıxmayıb → Balans yoxdur; Gözləmədə / Naməlum yoxdur).
