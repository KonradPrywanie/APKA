# Stan realizacji

> Plan źródłowy: [PLAN.md](PLAN.md)
> Aktualizuj ten plik po każdej sesji pracy. Sekcja „Następny krok" to punkt wejścia.

**Ostatnia aktualizacja:** 2026-07-29
**Ukończone:** WSZYSTKIE zaplanowane fazy (0, 1, 1.5, 2, 4, 5, 6, 7). Faza 3 — silnik gotowy, baza danych mała.
**Aplikacja jest używalna od początku do końca:** profil → plan → jadłospis → logowanie → progresja → zakupy → postępy → kopia zapasowa → odnowienie planu.

**Stan weryfikacji:**
| Sprawdzenie | Wynik |
|---|---|
| `npm test` | ✅ **431/431 testów** w 11 plikach, 3 przebiegi pod rząd |
| `npx tsc -b --noEmit` | ✅ bez błędów |
| `npm run build` | ✅ 487 kB JS (153 kB gzip) + osobny fragment 404 kB na wykresy |
| Podgląd diety (`scripts/dietReport.ts`) | ✅ porcje realne, odchylenia < 1% |
| Podgląd planu (`scripts/planReport.ts`) | ✅ periodyzacja, cardio i izolacja poprawne |
| Paleta wykresów | ✅ zwalidowana narzędziem względem tła `#1a2337` |

Rozkład testów: `domain/` 250 · `db/` 86 · renderowanie UI 27.
Środowisko: Node 24.18.0, npm 11.16.0.

---

## Zmiany 2026-07-29 (sesja piąta)

- [x] **Ekran startowy z gotowym profilem** (`QuickStartScreen` + `PRESET_PROFILE`).
      Pyta o JEDNĄ rzecz — wagę. Reszta jest w presecie: Ewelina, kobieta, 2000,
      169 cm, redukcja, aktywność średnia, początkująca, siłownia + basen + bieganie,
      wszystkie dni, nacisk na dolną część, 60 min, bez kontuzji, dieta bez
      ograniczeń, gotowanie na zapas bez limitu czasu.
      Waga świadomie POZA presetem: od niej zależą BMI, BMR, TDEE i jadłospis,
      więc wartość domyślna dałaby plan policzony dla nieistniejącej osoby.
      Podana waga trafia w **dwa** miejsca — do profilu jako masa startowa i do
      pomiarów jako pierwszy wpis; bez drugiego wykres masy startowałby pusty,
      a adaptacyjny TDEE nie miałby ciągu pomiarów.
      Pełny kreator zostaje pod `/profil/kreator`.
- [x] **Cel: tylko redukcja.** Zgłoszone były dwa („redukcja i poprawa kondycji"),
      ale cel steruje kalorycznością i te dwa dałyby sprzeczne liczby — redukcja
      to deficyt, kondycja to utrzymanie. Część „kondycja" realizuje struktura
      tygodnia: najwyżej dwie sesje siłowe, bieganie i basen w każdym tygodniu.
- [x] **Spacer jako typ aktywności** (`SessionType += 'walk'`) z dystansem w metrach.
      Występuje wyłącznie w logu, nigdy w planie — generator spacerów nie planuje.
      Ma **własną serię** na wykresie dystansów (zwalidowany slot 3 `#199e70`):
      6 km marszu z psem i 6 km biegu to inny wysiłek, zliczenie razem
      zawyżałoby statystykę biegową.
- [x] **Zastąpienie zaplanowanego treningu** — pole wyboru „Zamiast zaplanowanego"
      w panelu dopisywania. Plan zostaje nietknięty, sesja jest oznaczana jako
      POMINIĘTA, a obok zapisujemy, co faktycznie się stało. Nadpisanie planu
      skasowałoby informację, że zamiana nastąpiła.
- [x] **Realizacja planu liczy tylko sesje z planu.** Treningi dopisane poza
      planem raportowane osobno — spacer z psem w dniu wolnym nie jest wykonaniem
      zaplanowanej sesji, choć jest aktywnością wartą policzenia. To był błąd
      wprowadzony razem z dopisywaniem treningów.
- [x] **`FieldGroup` obok `Field`** — grupy przycisków były owinięte w `<label>`,
      co sprawiało, że nazwa dostępna przycisku liczyła się z treści całej
      etykiety: czytnik ekranu odczytywał „Co to było Siłowy Bieganie Pływanie
      Spacer" zamiast „Siłowy". Poprawione w ~30 miejscach (kreator, edycja
      profilu, panel dopisywania). Błąd wyszedł z testu, który nie mógł znaleźć
      przycisku po nazwie.

## Zmiany 2026-07-29 (sesja czwarta)

- [x] **Siłownia najwyżej 2 sesje w tygodniu, bieganie i basen w KAŻDYM tygodniu.**
      Reszta dni idzie na cardio. Gwarancja cardio jest silniejsza niż druga sesja
      siłowa — przy dwóch dostępnych dniach dostajesz 1 siłownię + 1 cardio.
      Typowy tydzień: 2 siłownia + bieg + basen.
- [x] **Liczba sesji wyliczana z aktywności i doświadczenia** (`derivedWeeklySessions`).
      Pole `weeklySessionTarget` USUNIĘTE z profilu — cofnięcie zmiany z sesji drugiej.
      Powód: trzy spójne ze sobą wartości w profilu dawały trzy okazje do sprzeczności
      („siedząca, początkująca, 6 treningów") i zapisywały w bazie dane, które mogły
      rozjechać się z resztą. Zakres 3–6, typowo 4 albo 5.
      Liczba jest **stała dla profilu**, nie losowana co tydzień: struktura tygodnia
      musi być powtarzalna, bo na niej opiera się śledzenie progresji.
- [x] **Nacisk na dolną część działa też przy dwóch sesjach** — dzień dolny JEST
      dniem biodrowo-pośladkowym (`['glutes', 'upper']`), zamiast odbierać sesję górną.
- [x] **Trening poza planem** (`ExtraSessionCard`) — w dzień odpoczynku karta
      z zaproszeniem, w dzień treningowy dyskretny przycisk. Wlicza się do statystyk
      i realnego wydatku, ale **nie wpływa na progresję**: obciążenia liczymy tylko
      z sesji zaplanowanych, żeby dodatkowy trening ich nie zaburzał.
      Model przewidywał to od początku — `sessionLogs.plannedSessionId` może być `null`.
- [x] **Automatyczne dopasowanie po zmianie profilu** (`resyncPlan`,
      `dietRepo.resyncFromDate`). Wcześniej zapis ustawiał tylko flagę „plan
      nieaktualny" i czekał na kliknięcie — użytkowniczka zostawała z planem,
      o którym aplikacja wiedziała, że jest zły. Teraz przeliczamy od razu:
      - **nietknięte** zostają sesje z przeszłości i te już zalogowane,
      - **identyfikatory sesji zachowane**, żeby logi nie straciły powiązania,
      - **bez nowej wersji planu** — to korekta, nie regeneracja,
      - rytm bloków odtwarzany z nowego pola `TrainingPlan.blockOffsetWeeks`,
        żeby korekta nie przestawiła deloadu na inny tydzień,
      - dni jadłospisu z zalogowanym posiłkiem są pomijane (zjedzonego obiadu
        nie da się zmienić), listy zakupów przebudowywane automatycznie.

## Zmiany 2026-07-29 (sesja trzecia)

- [x] **Punkt wyjścia w cardio pytany w kreatorze** (`runBaseline`, `swimBaseline`) —
      dystans i tempo biegu, liczba długości basenu, jego długość i styl. Krok
      pojawia się TYLKO gdy wśród sprzętu jest bieganie albo basen; kreator ma
      dynamiczną liczbę kroków. Wcześniej dystanse i tempo brały się z trzech
      sztywnych presetów po `experience` — a dwie osoby „średniozaawansowane"
      mogą różnić się o dwie minuty na kilometrze.
      Bieg spokojny jest teraz **30 s wolniejszy** od podanego tempa, interwały
      30 s szybsze; podane tempo to tempo z wysiłkiem, nie tempo strefy 2.
- [x] **REGRESJA: pływanie nie wchodziło do planu.** Licznik cardio startował od
      zera przy warunku `% 2 === 1`, więc pierwszy dzień cardio zawsze był
      bieganiem — a w planie sylwetkowym jest tylko jeden dzień cardio. Basen
      ma teraz pierwszeństwo (jest zasobem trudniejszym: dojazd i godziny otwarcia).
- [x] **Serie pływackie liczone odwrotnie.** Dwa błędy wyszły z testów po kolei:
      przycięcie liczby serii dawało „2200 m, 20 serii po 50 m" = 1000 m, a potem
      dzielenie zaokrąglonego dystansu dawało 170 m na serię, czyli 6,8 długości
      basenu. Teraz najpierw odcinek i serie, dystans jako ich iloczyn — więc
      550 m = 11×50 m zawsze się zgadza i odcinek jest całą liczbą długości.
- [x] **Nawigacja tygodniami w jadłospisie** — strzałki ‹ ›, informacja czy tydzień
      ma już jadłospis, powrót do bieżącego. Wcześniej widać było wyłącznie tydzień
      z dzisiejszą datą, więc nie dało się ani zajrzeć do następnego, ani
      wygenerować go z wyprzedzeniem.
- [x] **Zakresy w postępach: 7 dni / 30 dni / wszystko** (domyślnie 30).
- [x] **Ostrzeżenie, gdy jedna dyscyplina cardio nie zmieściła się** — trzy sesje
      siłowe plus dwie cardio nie wchodzą w cztery dni. Drugi dzień cardio
      rezerwujemy od piątego treningu; przy czterech pierwszeństwo ma siła, żeby
      nie kasować sesji biodrowo-pośladkowej, o którą użytkowniczka poprosiła.
- [x] Potwierdzone: **lista zakupów nadąża za zamianą posiłku** — `DietDayPanel`
      przebudowuje ją automatycznie, `ShoppingScreen` ma ręczne „Przebuduj
      z jadłospisu". Dopisany test porównujący listę z gramaturami w bazie.

## Zmiany 2026-07-29 (sesja druga)

- [x] **Cel liczby treningów w tygodniu** (`weeklySessionTarget`, domyślnie 4) —
      niezależny od liczby zaznaczonych dni. „Wolna pon–pt, ale trenuję 4 razy" to
      normalna sytuacja; bez tego pola trzeba było kłamać w kalendarzu. Wybrane dni
      są rozstawiane równomiernie, nie brane pierwsze z rzędu.
- [x] **Ukierunkowanie objętości** (`emphasis`: równomiernie / dolna część / górna
      część) + nowa sesja `glutes`. To rozkład objętości między tymi samymi wzorcami
      ruchowymi, **nie osobne „damskie" ćwiczenia** — fizjologia takich nie zna.
- [x] **Katalog ćwiczeń 18 → 34.** Realne luki: tylko dwa ruchy na wzorzec `hinge`
      i zero izolacji pośladków (sesja dolna nie miała z czego się złożyć), brak
      stopni pośrednich progresji górnej części (podciąganie i pełna pompka są dla
      wielu osób zbyt trudne na start — generator albo je wstawiał i sesja była
      niewykonalna, albo pomijał wzorzec).
- [x] **Ograniczenie `pelvicFloor`** — wyklucza ćwiczenia z mocnym parciem tłoczni
      brzusznej (przysiad ze sztangą, martwy ciąg, wyciskanie nad głowę, sumo,
      good morning) oraz interwały biegowe jako bieg o wysokim wpływie.
- [x] **Ostrzeżenie, gdy reguła odstępów odebrała sesję** — przy dniach pod rząd
      (pon–pt, 5 treningów) reguła „max 2 wymagające dni z rzędu" musi odjąć sesje.
      Ograniczenie jest słuszne, ale przemilczenie go nie było: teraz plan mówi
      „zaplanowano 3 z 5" i dlaczego.
- [x] **Przycisk czyszczenia danych** (`db/reset.ts` + `ResetCard`) — dwa kroki
      potwierdzenia, liczba rekordów do usunięcia w komunikacie. Tu świadomie
      usuwamy TWARDO, wbrew zasadzie append-only: ta zasada chroni od przypadkowej
      utraty przy zwykłej pracy, a reset jest jawnym żądaniem, żeby nic nie zostało.
- [x] **Kopia zapasowa ukryta w interfejsie** na życzenie. Kod i 34 testy
      nietknięte — przywrócenie to jedna linia `<BackupCard />` w `ProfileScreen`.
- [x] **`render.yaml` + [DEPLOY.md](DEPLOY.md)** — wdrożenie na Render jako serwis
      statyczny (HTTPS, czyli warunek działania service workera i instalacji PWA
      na iPhonie) plus instrukcja instalacji na telefonie.

---

## 🔜 Następny krok — uruchomienie na urządzeniu, potem baza danych

Kod nie ma już otwartych dziur funkcjonalnych. Największa niepewność jest teraz
poza kodem: **UI nigdy nie działało w przeglądarce**.

1. **Uruchom u siebie** — `npm --prefix "C:\AI\Claude\FitPlanner" run dev`, potem
   `http://localhost:5173`. Jedno przejście przez aplikację może wywrócić założenia
   o układzie, zanim dopiszemy kolejne ekrany. Szczególnie do sprawdzenia:
   **pasek nawigacji ma teraz 6 zakładek** i na 375 px może być ciasny.
2. **Test na telefonie** — `npm run dev -- --host`, wejście po LAN. Uwaga: przez HTTP
   service worker się nie zarejestruje, więc tryb offline i instalacja PWA wymagają
   HTTPS (tunel albo hosting).
3. **Rozbudowa bazy** — produkty 31 → 150–250, przepisy 18 → 60–80. Praca odtwórcza,
   ale to ona decyduje, czy aplikacja da się używać dłużej niż dwa tygodnie.
4. **Materiały wizualne do ćwiczeń** — wybór licencji: free-exercise-db (domena
   publiczna) albo wger (CC-BY-SA, czyli atrybucja + share-alike).

---

## Faza 0 — Fundamenty ✅
- [x] Scaffold Vite + React 19 + TS strict + Tailwind v4 + vite-plugin-pwa
- [x] `domain/types.ts` — cały model, rozdzielenie plan/log, `setLogs` per seria
- [x] Dexie schemat v1 (UUID PK, `updatedAt`, `deletedAt`, wersjonowane migracje)
- [x] `navigator.storage.persist()`, ikony PWA (SVG + PNG 192/512 + apple-touch 180)
- [x] Bezpieczne marginesy iOS, `font-size: 16px` na inputach

## Faza 1 — Kalkulatory + profil ✅
- [x] BMI, BMR (Mifflin-St Jeor / Katch-McArdle), TDEE
- [x] Cel kaloryczny z podłogami 1500/1200, limitem deficytu 750 i nadwyżki 400;
      brak deficytu przy niedowadze; podłoga obowiązuje też przy ręcznym nadpisaniu
- [x] Makro z kliniczną korektą masy odniesienia przy otyłości
- [x] Trend masy EWMA z półokresem + regresja tempa
- [x] Adaptacyjny TDEE z danych (≥14 dni, pokrycie ≥70%, sanity-check zakresu)
- [x] Kreator profilu (7 kroków) z alergenami, kontuzjami, czasem sesji, datą zawodów
- [x] **Ekran edycji profilu** z wykrywaniem, co unieważnia plan, a co jadłospis

## Faza 1.5 — SPIKE diety ✅ BRAMKA ZALICZONA
Wszystkie kryteria spełnione przy pierwszym uruchomieniu:
- [x] kcal ±5%, każde makro ±10% — dla 7 profili od 1600 do 3000 kcal, w tym
      najtrudniejszego (95 kg na redukcji = 38% kalorii z białka)
- [x] gramatury jako wielokrotności `roundToG`, składniki dyskretne w całych sztukach
- [x] alergeny, styl diety i „czego nie jem" jako warunek konieczny

**Co bramka wykryła:** brak pozycji chudych i wysokobiałkowych (ostry deficyt
nieosiągalny, −14% białka) oraz brak wegańskich o wysokiej gęstości białka (−25%).
Dodano 5 przepisów. Gdyby test przyszedł w Fazie 4, poprawka kosztowałaby tygodnie.

## Faza 2 — Silnik treningowy ✅
- [x] Mezocykle 3 + 1; objętość resetuje się w bloku, intensywność narasta między blokami
- [x] Tapering dla celu „zawody" — plan liczony wstecz od daty startu
- [x] Filtr ćwiczeń: sprzęt, kontuzje jako warunek konieczny, poziom
- [x] Reguły kolizji: mocny bieg nie po dniu nóg; max 2 wymagające dni z rzędu
      (cyklicznie); przynajmniej jeden dzień odpoczynku; cardio ma zarezerwowany dzień
- [x] Sesje docinane do budżetu czasowego; bieg i pływanie z progresją
- [x] Progresja z danych: pełne wykonanie przy RPE ≤ 8 → dokładamy; dolne partie skok
      procentowy; niedobór powtórzeń → cofamy; masa własna → progresja w powtórzeniach

**Co wykrył podgląd, a nie testy** (dlatego `scripts/planReport.ts` istnieje):
plan bez ani jednego biegu mimo zaznaczonego biegania; brak wzorca `isolation`
w katalogu; biceps w sesji „push". Każdy błąd ma test regresyjny.

## Faza 3 — Silnik diety ⚠ silnik gotowy, baza mała
- [x] Solver na opcjach wstępnie zaokrąglonych, spadek współrzędnych z 8 restartów,
      funkcja kosztu z klifem na granicy tolerancji
- [x] `solveWeek()` z miękkim unikaniem powtórzeń; determinizm przez ziarno
- [x] Zamienniki posiłków — ranking po koszcie całego dnia
- [ ] **Baza: 31 produktów, 18 przepisów.** Cel: 150–250 i 60–80. Praca odtwórcza.
- [ ] Konfigurowalny rozkład kalorii na posiłki (pole istnieje, brak UI)

## Faza 4 — Lista zakupów ✅
- [x] Konwersje przez gęstość i masę sztuki; agregacja tygodnia
- [x] Zaokrąglanie do opakowań handlowych (1,8 kg ryżu → 2 × 1 kg)
- [x] Przyprawy i zapasy w osobnej sekcji; działy w kolejności obchodu sklepu
- [x] Nieznane produkty raportowane, nie pomijane po cichu

## Faza 5 — Podłączenie silników + logowanie ✅
- [x] `lib/catalog.ts` — jedyna granica wiążąca dane statyczne z silnikami
- [x] `planRepo` — generowanie i zapis w transakcji, archiwizacja poprzedniej wersji
- [x] `applyWeekProgression()` — **domknięcie pętli**: log tygodnia N ustawia
      obciążenia w N+1; idempotentna, liczy z logu a nie z bieżącego stanu planu
- [x] `dietRepo` — generowanie tygodnia, regeneracja dnia, zamienniki, podmiana posiłku
- [x] `shoppingRepo` — materializacja listy, przebudowa zachowująca odhaczenia
- [x] Nawigacja (5 zakładek) + ekrany: Dziś, Plan, Sesja, Dieta, Zakupy, Profil
- [x] **Log serii** — powtórzenia, ciężar i RPE per seria, z prefillem z planu
- [x] **Logowanie odstępstwa** — ręczne kcal/makro; obywatel pierwszej kategorii
- [x] `undoLog()` — poprawka wpisu bez łamania zasady append-only (soft delete)
- [x] 42 testy warstwy bazy na podstawionym IndexedDB, w tym niezmiennik
      „regeneracja planu nie rusza zalogowanych treningów"
- [x] 20 testów renderowania UI — jedyna możliwa weryfikacja ekranów (patrz długi)

## Faza 7 — Kopia zapasowa + eksport ✅
- [x] **Eksport całej bazy do JSON** — surowy zrzut wszystkich tabel z wersją formatu
      i wersją schematu; zawiera też rekordy usunięte miękko (kopia odtwarza stan
      BAZY, nie stan widoku — inaczej scalanie wskrzeszałoby usunięte wpisy)
- [x] **Walidacja pliku przed dotknięciem bazy** — format, wersja formatu, wersja
      schematu (odmowa dla nowszej), struktura tabel; komunikaty konkretne, bo to
      ostatni moment, żeby wychwycić zły plik
- [x] **Dwa tryby przywracania:** `replace` (odtworzenie po awarii) i `merge`
      (scalanie po `updatedAt`, zostawia nowszy rekord). Tryb scalania jest możliwy
      wyłącznie dzięki temu, że schemat od początku ma UUID i `updatedAt` — patrz PLAN.md §1
- [x] **Przypomnienie o kopii** — data ostatniej kopii w `localStorage`, ostrzeżenie
      po 14 dniach i osobne, mocniejsze, gdy kopii nigdy nie było
- [x] **Eksport historii do CSV** — masa z trendem, serie z policzoną objętością,
      cardio z tempem, posiłki z rozróżnieniem plan / odstępstwo. Separator średnik
      i przecinek dziesiętny, bo polski Excel inaczej wrzuca wiersz do jednej komórki
- [x] **Druk zamiast generowania PDF** — arkusz `@media print` plus przycisk na liście
      zakupów. Dialog druku przeglądarki zapisuje do PDF, więc jsPDF dokładałby
      ~150 kB i drugi silnik układu treści bez zysku
- [x] 34 testy: obieg eksport → parsowanie → przywrócenie, odmowy walidacji,
      oba tryby scalania, escaping CSV

## Faza 6 — Historia + statystyki ✅
Wykresy powstały według wytycznych wizualizacji danych, nie „na oko":

- [x] **Paleta zwalidowana narzędziem** względem powierzchni karty `#1a2337`, nie
      referencyjnej. Zapis wyników i uzasadnień w `features/stats/chartTheme.ts`.
      Akcent interfejsu `#38bdf8` **odrzucony** jako kolor serii — wypada z pasma
      jasności dla ciemnego tła (L 0,754 wobec 0,48–0,67). Zostaje dla chrome UI.
- [x] **Masa ciała** — wyróżnienie jednej serii: trend to linia 2 px w kolorze serii,
      pomiary to punkty w szarym kontekście. Obcięta oś Y jest tu poprawna (masa nie
      zaczyna się od zera); na wykresach słupkowych linia bazowa zostaje na zerze
- [x] **Objętość treningowa** — jedna seria, tygodnie deloadu w szarym kontekście.
      Fazę zna plan, nie log, więc zbiór tygodni deloadu wstrzykuje wywołujący
- [x] **Kalorie** — słupki skumulowane (z planu / poza planem) z linią celu.
      Dni bez wpisu są **pomijane, nie zerowane**: „nie zalogowałem" ≠ „zjadłem zero"
- [x] **Dystanse** — bieganie i pływanie **obok siebie, nie w stosie**: suma
      kilometrów biegu i metrów pływania nie jest sensowną liczbą
- [x] **Realizacja planu jako rząd kafli, nie wykres** — kilka liczb nagłówkowych to
      kafle. Kolory statusów zawsze z etykietą tekstową, nigdy sam kolor
- [x] **Widok tabelaryczny dla każdego wykresu** — wartość nigdy nie jest dostępna
      wyłącznie przez kolor albo najechanie kursorem
- [x] Jeden filtr zakresu (30/90/365/wszystko) nad wszystkim, co obejmuje
- [x] Znaczniki zgodne ze specyfikacją: 2 px linie, ≥8 px punkty z pierścieniem w kolorze
      tła, 4 px zaokrąglenie szczytu słupka, siatka hairline **ciągła** (nie kreskowana),
      tekst w tokenach tekstu — nigdy w kolorze danych
- [x] **Recharts ładowany leniwie** — waży ~400 kB, tyle co cała reszta aplikacji,
      a jest potrzebny na jednym ekranie z sześciu

---

## Narzędzia deweloperskie

```bash
npx vite-node scripts/dietReport.ts 2207 cut 80 180
npx vite-node scripts/planReport.ts intermediate cut 1,2,4,5
```

Oba istnieją, bo trzy realne błędy w silniku treningowym i dwie luki w bazie
przepisów wyszły z **oglądania wyjścia**, nie z asercji.

---

## Dziennik decyzji

| Data | Decyzja | Uzasadnienie |
|---|---|---|
| 2026-07-29 | PWA zamiast Fluttera | wybór użytkownika; brak Maca/konta Apple Dev |
| 2026-07-29 | Dexie/IndexedDB, nie SQLite WASM | OPFS wymaga COOP/COEP, +1 MB WASM, młode na iOS |
| 2026-07-29 | Etap 9 (powiadomienia) wypada z v1 | Notification Triggers API nie istnieje; Web Push wymaga serwera VAPID |
| 2026-07-29 | Clean Architecture odrzucona | przerost dla solo projektu; dyscyplina tylko w `domain/` |
| 2026-07-29 | Ręcznie kuratorowana baza produktów | USDA = produkty US; Open Food Facts = ODbL share-alike |
| 2026-07-29 | Ryzyko pierwsze: spike diety po Fazie 1 | w oryginale dowód wykonalności przychodził w tyg. 8 |
| 2026-07-29 | Solver na opcjach zaokrąglonych, nie LP | po zaokrągleniu gramatur problem nie jest ciągły |
| 2026-07-29 | Klif kosztu na granicy tolerancji (×12) | bez niego optymalizator rozmazuje błąd po wszystkim |
| 2026-07-29 | `weeklySchedule` bez generatora losowego | równomierne rozstawienie bije losowe |
| 2026-07-29 | Ćwiczenia dobierane raz na plan | rotacja co tydzień uniemożliwia ocenę postępu |
| 2026-07-29 | `PlannedMeal` przechowuje gramatury | plan jest migawką; odtwarzanie z `recipeId`+`scale` rozjechałoby się z listą zakupów po korekcie katalogu |
| 2026-07-29 | Generowanie jako jawna akcja, nie efekt wejścia na ekran | generator zwraca ostrzeżenia, które trzeba pokazać w oczekiwanym momencie |
| 2026-07-29 | `undoLog` przez soft delete | literówka w ciężarze psuje progresję; historia zostaje w bazie |
| 2026-07-29 | `buildShoppingList` przyjmuje same składniki | ta sama funkcja obsługuje świeży tydzień i posiłki z bazy, bez podrabiania struktur |
| 2026-07-29 | Faza 7 (backup) przed Fazą 6 (statystyki) | aplikacja gromadzi już nieodtwarzalne dane; brak kopii może skasować pracę użytkownika |
| 2026-07-29 | Kopia zawiera rekordy usunięte miękko | kopia odtwarza stan bazy, nie widoku; bez `deletedAt` scalanie wskrzeszałoby usunięte wpisy |
| 2026-07-29 | Data ostatniej kopii w `localStorage`, nie w Dexie | dotyczy urządzenia, nie użytkownika; w bazie przywrócenie nadpisywałoby ją datą ze zrzutu i aplikacja twierdziłaby, że backup jest świeży |
| 2026-07-29 | Druk przez `@media print`, bez jsPDF | dialog przeglądarki zapisuje do PDF; biblioteka to +150 kB i drugi silnik układu bez zysku |
| 2026-07-29 | CSV ze średnikiem i przecinkiem dziesiętnym | polski Excel przy przecinku wrzuca cały wiersz do jednej komórki |
| 2026-07-29 | Ciężary przenoszone automatycznie w `generateAndSave` | żaden wywołujący nie może pominąć; pominięcie = utrata dorobku |
| 2026-07-29 | Ciężar z ostatniej sesji, nie rekord życiowy | rekord sprzed pół roku nie jest ciężarem, od którego da się dziś zacząć |
| 2026-07-29 | Przeniesiony ciężar identyczny we wszystkich tygodniach | plan nie zgaduje przyszłego przyrostu; podnosi go progresja z logu. Wyjątek: deload −10% |
| 2026-07-29 | Akcent UI `#38bdf8` odrzucony jako kolor serii | wypada z pasma jasności dla ciemnego tła (walidator) |
| 2026-07-29 | Dni bez wpisu pomijane na wykresie kalorii | „nie zalogowałem" ≠ „zjadłem zero"; zerowanie fałszowałoby obraz diety |
| 2026-07-29 | Dystanse obok siebie, nie w stosie | suma km biegu i m pływania nie jest sensowną liczbą |
| 2026-07-29 | Recharts ładowany leniwie | ~400 kB, tyle co reszta aplikacji, potrzebny na 1 z 6 ekranów |

## Znane długi techniczne

### Zamknięte 2026-07-29 (Faza „odnowienie planu")

Wszystkie trzy dziury funkcjonalne z poprzedniej listy zostały naprawione:

- ✅ **Plan po ostatnim tygodniu** — `planTimeline()` rozpoznaje stan wyczerpania,
  a ekrany „Dziś" i „Plan" pokazują kartę odnowienia. W ostatnim tygodniu propozycja
  pojawia się zawczasu.
- ✅ **Przenoszenie ciężarów** — `latestWorkingLoads()` czyta najcięższą serię
  z najnowszej sesji per ćwiczenie (nie rekord życiowy — ten sprzed pół roku nie jest
  ciężarem, od którego da się dziś zacząć). `generateAndSave()` robi to
  **automatycznie**, żeby żaden wywołujący nie mógł pominąć.
- ✅ **Pozycja w mezocyklu** — `weekLoad(…, blockOffsetWeeks)` przesuwa rytm bloków,
  więc regeneracja w tygodniu 7 nie odrzuca do pierwszego tygodnia akumulacji
  i nie odsuwa deloadu. Tapering nadal liczony od końca planu, nie od rytmu.

### Pozostałe

- **Baza produktów i przepisów jest mała** (31 / 18 wobec celu 150–250 / 60–80).
  Solver działa, ale przy dłuższym używaniu jadłospisy będą się powtarzać —
  odczuwalnie po ~2 tygodniach.
- **Ścieżka wegańska z wykluczeniem glutenu i soi nie ma rozwiązania** — solver
  poprawnie zwraca `null` i UI to komunikuje, ale ta kombinacja jest praktycznie
  nieużywalna do czasu rozbudowy bazy.
- **UI nie było uruchomione w przeglądarce.** Polityka środowiska blokuje panel
  przeglądarki dla localhost. Zamiast tego 21 testów renderowania montuje prawdziwy
  `App` na podstawionym IndexedDB i sprawdza każdy ekran. To wyłapuje błędy hooków,
  brakujące propsy i wyjątki w renderze — **nie wyłapuje** wyglądu, układu na wąskim
  ekranie, zachowania gestów, działania service workera ani tego, czy pobieranie
  plików faktycznie startuje (`downloadText` dotyka DOM i nie jest testowany).
  Test na realnym telefonie jest nadal potrzebny.
- ~~Pasek nawigacji ma 6 zakładek~~ — rozwiązane: **Postępy przeniesione pod
  przycisk na ekranie Profil**, pasek ma 5 zakładek. Postępy to ekran, do którego
  zagląda się raz na jakiś czas, nie codziennie jak „Dziś" czy „Dieta".
  Ekran ma własny link powrotny, bo nie jest już osiągalny z paska.
- **Dwie pułapki w testach UI** (obie już raz doprowadziły do fałszywie
  przechodzącego testu, więc warto o nich pamiętać):
  1. Asercja o *braku* tekstu spełnia się natychmiast na ekranie wczytywania —
     najpierw `findBy*` na pozytywny sygnał, że ekran się złożył.
  2. Sygnał musi być **unikalny dla treści ekranu**. `findByText('Postępy')` pasował
     do etykiety w pasku nawigacji, więc przechodził, gdy ekran jeszcze się wczytywał.
     Czekaj na tytuł sekcji, nie na nazwę zakładki.
- **Katalog ćwiczeń bez materiałów wizualnych** — `imageUrl` puste. Źródło:
  free-exercise-db (public domain) lub wger (CC-BY-SA, do weryfikacji).
  Nigdy nie generować obrazków AI — błędna technika to ryzyko kontuzji.
- **Brak historii wersji planu w UI** — archiwalne plany są w bazie, ale nie ma
  ekranu do ich przeglądania.
- **npm blokuje skrypty postinstall esbuilda** — działa przez `optionalDependencies`;
  gdyby przestało: `npm approve-scripts esbuild`.
