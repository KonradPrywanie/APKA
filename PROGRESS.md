# Stan realizacji

> Plan źródłowy: [PLAN.md](PLAN.md)
> Aktualizuj ten plik po każdej sesji pracy. Sekcja „Następny krok" to punkt wejścia.

**Ostatnia aktualizacja:** 2026-07-30
**Ukończone:** WSZYSTKIE zaplanowane fazy (0, 1, 1.5, 2, 4, 5, 6, 7). Faza 3 — silnik gotowy, baza danych mała.
**Aplikacja jest używalna od początku do końca:** profil → plan → jadłospis → logowanie → progresja → zakupy → postępy → kopia zapasowa → odnowienie planu.

**Stan weryfikacji:**
| Sprawdzenie | Wynik |
|---|---|
| `npm test` | ✅ **590/590 testów** w 15 plikach |
| `npx tsc -b --noEmit` | ✅ bez błędów |
| `npm run build` | ✅ 631 kB JS (188 kB gzip) + osobny fragment 374 kB na wykresy |
| Podgląd diety (`scripts/dietReport.ts`) | ✅ porcje realne, odchylenia < 1% |
| Podgląd planu (`scripts/planReport.ts`) | ✅ periodyzacja, cardio i izolacja poprawne |
| Paleta wykresów | ✅ zwalidowana narzędziem względem tła `#1a2337` |
| **Przejście przez aplikację w przeglądarce** | ✅ **pierwsze w historii projektu** — patrz niżej |

Rozkład testów: `domain/` 291 · `db/` 153 · `lib/` 50 · renderowanie UI 64 (z granicą błędu).
Środowisko: Node 24.18.0, npm 11.16.0.

---

## Kontrola po zmianach 2026-07-30 (sesja szesnasta)

Drugi przelot po całym projekcie, już po poprawkach z sesji piętnastej —
z naciskiem na to, czy same poprawki nie wprowadziły nowych problemów.

### Znalezione i naprawione

- [x] **Mój własny błąd z poprzedniej sesji: ekran awaryjny odsyłał do karty,
      której nie ma.** `ErrorBoundary` radził „zrób kopię danych w Profilu
      (Kopia zapasowa → Pobierz kopię)", a ta karta jest w tej wersji UKRYTA
      (`ProfileScreen`, na życzenie użytkowniczki). Ekran awaryjny to ostatnie
      miejsce, w którym wolno wysłać człowieka po nic. Tekst mówi teraz to, co
      jest prawdą: przepisz treść błędu, a odświeżenie i ponowna instalacja nie
      usuwają danych z przeglądarki. Osobny test pilnuje, że nie ma tam odesłania
      do ukrytej karty.
- [x] **Wpis poza planem w dniu BEZ jadłospisu nadal był nie do wytłumaczenia.**
      Poprawka z sesji piętnastej objęła tylko dzień z jadłospisem; gałąź „brak
      jadłospisu" pokazywała samą sumę („zjedzone 750 z 1742 kcal") i nic więcej —
      ani co to było, ani skąd to usunąć. Ta gałąź ma teraz tę samą listę wpisów.
- [x] **Eksport CSV mieszał polskie nagłówki z surowymi kluczami z kodu.**
      Kolumna „Posiłek" zawierała `lunch`/`snack`/`other`, „Dyscyplina" — `run`,
      „Status" — `done`, choć obok w tym samym wierszu stało przetłumaczone
      „z planu / poza planem". Nowy slot `other` robił z tego widoczny przeciek
      implementacji do arkusza użytkowniczki. Wszystkie trzy kolumny idą teraz
      przez słowniki etykiet; `SESSION_STATUS_LABELS` powstał przy okazji jako
      jedno miejsce zamiast kopii w ekranie sesji.
- [x] **„1 pomiar(ów)", „5 rekord(ów)".** Projekt ma regułę o polskiej odmianie
      po liczebniku (`countLabel`) i własne skróty w trzech miejscach ją łamały.
      Doszły `measurementsLabel` i `recordsLabel`.
- [x] **Ciche błędy w dwóch pozostałych miejscach:** generowanie jadłospisu
      (`GenerateCards`) i zapis profilu na ekranie startowym (`QuickStartScreen`).
      To drugie jest najgorszym możliwym miejscem na cichy błąd: bez profilu
      aplikacja nie wpuszcza dalej niż ten ekran, więc nieudany zapis zostawiał
      człowieka przy wypełnionym formularzu i przycisku, który „nic nie robi".

### Sprawdzone i w porządku

- `tsc --force`, 590 testów, build (194 kB gzip + osobny fragment na wykresy),
  `npm audit`: 0 luk. Brak pozostałości po `react-router-dom` w kodzie.
- Nowy slot `other` nie przecieka tam, gdzie nie powinien: `MEAL_SLOTS` (solver),
  `MEAL_SLOT_ORDER` (ekran), `plannedMealsToDietDay`, statystyki i agregacje
  nie zmieniły zachowania. Stare wpisy zapisane wcześniej jako `snack` nadal
  wyświetlają się w karcie przekąski — bez migracji, świadomie.
- Pełny przebieg na świeżym profilu w przeglądarce: kreator startowy → plan na
  dwa tygodnie (układ tygodnia 2 dokładnie taki, jak ma być: sob basen, pon bieg,
  wt i czw siłownia) → sesja siłowa z pięcioma ćwiczeniami, gramaturami z arkusza
  i pięcioma linkami wideo → zapis treningu (15 serii w logu) → Postępy z wykresem
  i realizacją planu → Profil z wyliczeniami → jadłospis → lista zakupów.
- Spójność bazy po wszystkich operacjach: zero osieroconych serii, wpisów cardio,
  sesji bez planu i logów wskazujących na nieistniejący posiłek; zero duplikatów
  slotu w dniu; miękkie usunięcia widoczne tam, gdzie powinny być.
- Konsola przeglądarki bez ostrzeżeń i błędów na wszystkich ekranach.

### Do rozważenia (bez zmian w kodzie)

1. **Kopia zapasowa jest gotowa, przetestowana i NIEDOSTĘPNA.** `db/backup.ts`
   i `features/backup/BackupCard.tsx` działają, ale karta jest ukryta na życzenie.
   Przy magazynie wyłącznie lokalnym to największe pojedyncze ryzyko w projekcie:
   zgubiony telefon = koniec historii. Przywrócenie to jedna linia w `ProfileScreen`.
2. **`resyncFromDate` zamraża dzień, w którym cokolwiek zalogowano** — także wtedy,
   gdy jedynym wpisem jest przekąska albo coś poza planem. Zamiana profilu nie
   przeliczy wtedy posiłków, których nikt nie tknął. Do rozważenia: blokować dzień
   tylko wtedy, gdy zalogowano posiłek Z PLANU.
3. **Główna paczka to 652 kB (194 kB gzip)** i rośnie z bazą przepisów, bo
   `data/recipes.ts` jest w niej w całości. Gdy przepisów będzie 300, warto je
   wczytywać leniwie — dziś jeszcze nie ma czego optymalizować.

---

## Poprawka 2026-07-30 (sesja siedemnasta) — obiady wracały co drugi tydzień

Zgłoszenie: „znów plan zakłada ciągle to samo na obiad i podaje ten sam przepis".
I tak było, choć tydzień z osobna wyglądał dobrze.

- [x] **Historia sięgała JEDNEGO tygodnia wstecz.** Tydzień 3 nie wiedział
      o tygodniu 1, więc wracał do jego optimum; tydzień 4 powtarzał tydzień 2.
      Zmierzone na cel 1754 kcal: **8 różnych obiadów na 28 dni, każdy po cztery
      razy** — dwa tygodnie na przemian, w nieskończoność. Poprzednia poprawka
      („żaden przepis nie wraca w tym samym tygodniu") działała dokładnie tak,
      jak ją napisałem: w obrębie tygodnia. Miesiąc już nie był jej problemem.
      Teraz `dietRepo.recentRecipeIds` bierze okno **±`DIET_HISTORY_WEEKS` (4
      tygodnie)**, w obie strony — bo tygodnie da się generować w dowolnej
      kolejności i wcześniejszy równie dobrze może powtórzyć późniejszy.
      Po miesiącu danie może wrócić i to jest zamierzone: baza ma 50 przepisów
      na slot, a wykluczanie wszystkiego na zawsze skończyłoby się awaryjnym
      powrotem do pełnej listy, czyli tym samym, co naprawiamy.
- [x] **Ponowne generowanie tego samego tygodnia dawało identyczny jadłospis.**
      Ziarno zmienia tylko punkty startowe spadku współrzędnych, nie wynik —
      solver dostaje to samo zadanie i wraca do tego samego minimum. Teraz
      wszystko, co w tym tygodniu już stoi, wchodzi do wykluczeń, więc drugie
      kliknięcie daje inny tydzień. Kto generuje drugi raz, robi to właśnie
      dlatego, że nie chce tego samego.
      Po drodze złapałem własną pomyłkę w tej poprawce: `generateWeek` czyta
      historię PRZED miękkim skasowaniem starego jadłospisu, więc warunek „tylko
      wpisy usunięte" nie widział niczego. Test to pokazał („nowych dań: 0/21")
      i dlatego liczy się teraz każdy wpis z tego tygodnia, żywy czy usunięty.

Efekt na danych aplikacji, cztery tygodnie z rzędu (cel 1754 kcal):

| slot | przed | po |
|---|---|---|
| obiad | 8 różnych / 28 dni | **16 różnych / 28 dni** (maksimum przy gotowaniu na dwa dni) |
| posiłek po pracy | — | **28 różnych / 28 dni** |
| kolacja | — | **27 różnych / 28 dni** |

Cena: nieco słabsze trafienie w kalorie w dalszych tygodniach (średnia z posiłków
T1 1426 kcal → T4 1386 kcal, czyli 3%). Przy celu powyżej sufitu bazy i tak żaden
tydzień nie trafia w tolerancję, więc różnica ginie w tym, co już wiadomo.

598 testów (3 nowe: miesiąc bez powtórek, ponowne generowanie daje inny tydzień,
okno historii nie jest wieczne).

---

## Drugi przegląd techniczny 2026-07-30 (sesja szesnasta)

Powtórny przelot po projekcie. Równoległy przegląd sześciu wymiarów przez agentów
NIE WYKONAŁ SIĘ — wszystkie sześć dostało limit sesji. Przegląd zrobiony ręcznie,
z naciskiem na pliki nieczytane wcześniej (matematyka treningowa i `planRepo`).

### Naprawione

- [x] **NAJPOWAŻNIEJSZE: progresja kasowała deload.** Po zalogowaniu tygodnia
      akumulacji progresja wpisywała PODNIESIONY ciężar także w tydzień deloadu.
      Zmierzone na prawdziwym planie: akumulacja 40 kg → deload dostawał 42,5 kg
      zamiast 35 kg, przy jednej serii mniej. Tydzień, którego jedynym zadaniem
      jest być lżejszym, wychodził o 21% CIĘŻSZY od poprzedniego — rytm 3 + 1
      przestawał istnieć, choć plan nadal go pokazywał (`phase: 'deload'`).
      Ta sama pomyłka była w DRUGIEJ drodze: przycisk „zaktualizuj tydzień
      z historii" wpisywał pełny ciężar roboczy w deload.
      Naprawa: reguła obniżki żyje teraz w jednym miejscu (`deloadWeight`
      w `domain/training/progression.ts`), a korzystają z niej wszystkie trzy
      drogi ustawiania obciążenia — budowanie sesji z arkusza, progresja z logu
      i aktualizacja z historii. `applyProgression` dostało opcję `deload`;
      w deloadzie nie dokładamy też POWTÓRZEŃ przy ćwiczeniach z masą własną.
      Drugie odkrycie w trakcie: obniżka musi zaokrąglać **w dół**, nie do
      najbliższego kroku. Przy 32,5 kg dziewięćdziesiąt procent to 29,25 kg,
      a najbliższy krok to 30 kg — dokładnie tyle, ile było w akumulacji, czyli
      deload „lżejszy" o zero kilogramów. Podłoga to jeden krok (2,5 kg), bo
      zero kilogramów nie jest deloadem.
- [x] **Eksport CSV mieszał polskie nagłówki z surowymi kluczami z kodu.**
      Kolumna „Posiłek" zawierała `lunch`, `snack`, `other`; „Status" — `done`,
      `partial`; „Dyscyplina" — `run`, `strength`. W tym samym wierszu źródło
      było już przetłumaczone („z planu"). Teraz wszystkie kolumny po polsku,
      przez wspólne słowniki; doszedł `SESSION_STATUS_LABELS` (jedno miejsce
      zamiast kopii w ekranie sesji).
- [x] **Dzień BEZ jadłospisu nie pokazywał wpisów poza planem.** Gałąź „brak
      jadłospisu" liczyła kalorie do bilansu („zjedzone 750 z 1742"), ale nie
      wyświetlała ani co to było, ani skąd to usunąć. Ten sam błąd, który
      naprawiliśmy dzień wcześniej dla dnia Z jadłospisem — tylko w drugiej
      gałęzi tego samego komponentu.
- [x] **Ekran awaryjny odsyłał do karty, której nie ma.** Mój własny błąd
      z poprzedniej sesji: `ErrorBoundary` radził „zrób kopię danych w Profilu
      (Kopia zapasowa → Pobierz kopię)", a ta karta jest w tej wersji świadomie
      UKRYTA. Ekran awaryjny to ostatnie miejsce, w którym wolno wysłać człowieka
      po nic. Jest na to test.
- [x] **Odmiana polska w interfejsie:** „1 pomiar(ów)" i „Przywrócono 5
      rekord(ów)" zamienione na `measurementsLabel` / `recordsLabel` (projekt ma
      `countLabel` dokładnie na to).
- [x] Nieudane generowanie jadłospisu i nieudany zapis profilu w kreatorze
      startowym pokazują teraz komunikat (dopełnienie poprzedniej sesji —
      kreator był najgorszym możliwym miejscem na ciche milczenie, bo bez profilu
      aplikacja nie wpuszcza dalej).

### Sprawdzone i bez zastrzeżeń

- `npx tsc -b --force` czysto, **595 testów** przechodzi, build 4,3 s, `npm audit` 0 luk.
- **Powtarzalność:** trzy kolejne przebiegi pełnego zestawu — bez migotania.
- **Strefy czasowe:** zestaw przechodzi w `Pacific/Kiritimati` (UTC+14),
  `Pacific/Midway` (UTC-11) i `America/New_York`. Parsowanie dat na południe UTC
  robi swoje.
- **Wersja ZBUDOWANA** (nie tylko dev): `vite preview`, service worker
  aktywowany, precache zawiera cały szkielet — `index.html`, CSS, główny pakiet,
  **leniwy fragment wykresów**, ikony i manifest. Twierdzenie z komentarza
  w `App.tsx`, że leniwy podział nie psuje trybu offline, jest prawdziwe.
- Układ tygodnia z planu: sob basen, pon bieg, wt i czw siłownia — zgodnie
  z `FIXED_WEEK_LAYOUT`.
- `kcalTarget`: kolejność ograniczeń poprawna (cel → limit deficytu → ręczne
  nadpisanie → podłoga bezpieczeństwa → ostrzeżenie o BMR). Ręczne nadpisanie
  omija limit deficytu świadomie i jest to opisane.
- Zapis sesji treningowej na prawdziwym planie: 15 serii w logu, progresja
  policzona, ekran „Dziś" pokazuje wykonane.

---

## Przegląd techniczny 2026-07-30 (sesja piętnasta)

Przejście po całym projekcie: typy, testy, build, `npm audit`, martwy kod,
obsługa błędów, dostępność, konsola przeglądarki na każdym ekranie.

### Naprawione

- [x] **Dwie luki wysokiej wagi w zależnościach produkcyjnych.** `react-router`
      7.12–8.2 ma podatność (obejście CSRF w trybie RSC), a `react-router-dom`
      skończył się na 7.x — łatka jest tylko w `react-router@8`. Migracja: jeden
      pakiet mniej i zmiana ścieżki importu w 12 plikach (API `BrowserRouter`,
      `Routes`, `Route`, `Navigate`, `Link`, `NavLink`, `useNavigate`,
      `useParams` bez zmian). `npm audit`: 0 luk.
      Uczciwie: sama podatność tej aplikacji nie dotyczy — dotyczy trybu RSC,
      czyli serwera, a to statyczne SPA bez backendu. Zrobione i tak, bo
      publiczne repo z alertem Dependabota to koszt bez pożytku.
- [x] **Brak granicy błędu — każdy wyjątek w renderowaniu dawał biały ekran.**
      W aplikacji local-first to nie kosmetyka: biała strona wygląda jak utrata
      wszystkich danych i nie mówi, gdzie po nie sięgnąć. `ErrorBoundary` pokazuje
      wprost, że dane są całe, treść błędu do przekazania dalej i dwa wyjścia
      (ekran główny, restart).
- [x] **Wpisy „Zjadłem coś innego" udawały słodką przekąskę.** Formularz nie miał
      innego slotu niż `snack`, więc pizza pokazywała się w karcie przekąski,
      a DRUGI wpis tego dnia BYŁ NIEWIDOCZNY, choć odejmował kalorie od dnia —
      „pozostało dziś" spadało bez pozycji, przy której to widać. Doszedł slot
      `other` („Poza planem"), a karta przekąski pokazuje teraz wszystkie wpisy
      z sumą, nie pierwszy z nich.
- [x] **Ciche błędy zapisu.** `try/finally` bez `catch` zjadał wyjątki w miejscach,
      gdzie milczenie wygląda jak sukces: zapis treningu (siłowego i cardio),
      zapis profilu (`resyncPlan` umie rzucić `MissingPlanInputsError`)
      i budowanie listy zakupów. Teraz każdy z nich pokazuje komunikat.
- [x] **Lista zakupów tworzona za plecami użytkowniczki.** Zapis profilu wołał
      `shoppingRepo.build` dla każdego dotkniętego tygodnia, więc zakładał listy
      tygodniom, dla których nikt ich nie budował. Zmienione na `rebuildIfExists`.
- [x] **Pozycje listy zakupów nie były checkboxami dla czytnika ekranu** — brak
      `role="checkbox"` i `aria-checked` znaczył, że komunikat brzmiał „przycisk,
      Marchew 480 g", bez informacji, czy pozycja jest kupiona.
- [x] **Martwy kod:** `features/dashboard/Dashboard.tsx` (200 linii nieużywanego
      ekranu z NIEAKTUALNĄ logiką celów — dokładnie tą, którą `useTargets` opisuje
      jako błędną), plus `daysFromToday`, `recipeName`, `runPayloadOf`,
      `strengthPayloadOf`, `swimPayloadOf`, `weeklySessionsExplanation`,
      `shuffled`, `formatThousands`, `EMPTY_MACROS`.

Czyste: brak `console.log`, `TODO`, `@ts-ignore` i `any` w kodzie produkcyjnym;
konsola przeglądarki bez ostrzeżeń na wszystkich sześciu ekranach; `tsc --force`
i 588 testów bez błędów; build 4,5 s.

### Propozycje na dalej (nie zrobione)

1. **ESLint + `eslint-plugin-react-hooks`.** Projektu nie pilnuje żaden linter,
   a to jedyne narzędzie, które łapie klasę błędów naprawianą w tej sesji:
   brakującą zależność efektu (błąd z prefillem serii po podmianie ćwiczenia)
   i pływające promisy w handlerach (ciche błędy zapisu). Sam `tsc` ich nie widzi.
2. **Jedno miejsce na „akcję z błędem".** Po tej sesji cztery ekrany mają ten sam
   ręcznie powtórzony wzór `busy` + `error` + `Callout`. Mały hook (`useAction`)
   usunąłby powtórzenie i sprawiłby, że NOWY przycisk domyślnie pokazuje błąd,
   zamiast go gubić.
3. **Kopia zapasowa z przypomnieniem.** Eksport JSON istnieje, ale nikt o nim nie
   pamięta. Data ostatniej kopii w profilu i delikatne przypomnienie po np. 30
   dniach zamieniłyby zabezpieczenie z „jest w menu" na „działa".
4. **Test wydajności solvera.** Cały tydzień liczy się dziś ~1,5 s na maszynie
   deweloperskiej; na telefonie będzie kilka razy dłużej i nikt tego nie mierzy.
   Jeden test progowy (np. „tydzień < 5 s") wystarczy, by regresja nie przeszła.
5. **Aktualizacja aplikacji bez zgadywania.** Service worker działa w trybie
   `autoUpdate`, więc nowa wersja wchodzi po cichu przy kolejnym otwarciu.
   Komunikat „jest nowa wersja — odśwież" byłby uczciwszy niż zmiana ekranu
   w trakcie pracy.
6. **Zdjęcia posiłków albo skan kodu kreskowego** dla wpisów poza planem —
   najczęstszy powód porzucania dzienników jedzenia to koszt wpisywania.
7. **Historia zmian masy odniesienia.** Dziś profil trzyma jedną wartość, więc po
   jej zmianie nie da się odtworzyć, na jakim celu opierał się jadłospis z lutego.
8. **Uzupełnienie linków wideo materiałami trenera** — kolumna w arkuszu jest
   przygotowana, a jego materiały wygrywają z moimi (patrz zasada 21 w README).

---

## Zmiany 2026-07-30 (sesja czternasta) — usuwanie posiłku i wpis własny

- [x] **„Usuń" w każdej karcie posiłku** (`dietRepo.removeMeal`) — miękko, jak
      wszystkie dane użytkownika. Przycisk NIE pojawia się przy posiłku
      zjedzonym: log jest nienaruszalny i wlicza się do bilansu dnia, więc po
      skasowaniu planu kalorie nadal by się liczyły, tylko nie byłoby ich przy
      czym pokazać. Kolejność jest naturalna — najpierw „Cofnij", potem „Usuń" —
      i pilnuje jej też repozytorium, nie tylko interfejs.
- [x] **Lista zakupów aktualizuje się sama** (`shoppingRepo.rebuildIfExists`).
      Lista jest materializowana, bo odhaczenia muszą przeżyć zamknięcie
      aplikacji, więc ktoś musi ją przebudować — inaczej idziesz do sklepu po
      składniki dania, którego trzy dni temu nie ma już w planie. Przebudowa
      zachowuje odhaczone pozycje. „Tylko gdy istnieje" jest ważne: budowanie
      listy przy okazji edycji dnia tworzyłoby ją komuś, kto nigdy o nią nie
      poprosił. Tą samą drogą idzie teraz podmiana na zamiennik.
- [x] **Pusty slot ma kartę, nie dziurę** (`EmptySlotCard`) — z dwiema drogami:
      „Wpisz" (własny posiłek: nazwa, kalorie obowiązkowo, makra opcjonalnie)
      i „Wstaw z bazy przepisów" (ten sam arkusz zamienników, tylko wstawia
      zamiast podmieniać — `dietRepo.addMeal`). Bez tej drugiej usunięcie byłoby
      nieodwracalne inaczej niż przez wygenerowanie całego tygodnia od nowa, co
      zmieniłoby też pozostałe dni.
- [x] Wpisy własne przypisane do slotu pokazujemy **w tym slocie**, nie w „Poza
      planem" — wpis po usunięciu obiadu jest obiadem. W „Poza planem" zostaje
      to, co jest naprawdę poza planem (wpis do slotu, który mimo wszystko ma
      zaplanowany posiłek). Karta mówi wprost, że taki posiłek nie wchodzi na
      listę zakupów: aplikacja nie zna jego składników.
- [x] Karta „ułóż jadłospis" pojawia się już tylko wtedy, gdy tygodnia NIE MA.
      Dzień może być pusty także dlatego, że wszystko z niego usunięto — wtedy
      propozycja generowania tygodnia była odpowiedzią na pytanie, którego nikt
      nie zadał.
- [x] **Naprawiony losowy test** `resyncFromDate` („przelicza dni bez
      zalogowanych posiłków"). Sprawdzał, że zestaw przepisów zmienia się po
      zejściu z 2207 na 1800 kcal — a oba cele są powyżej sufitu bazy, więc ten
      sam dzień był poprawnym wynikiem; padał raz na kilka uruchomień, bo ziarno
      solvera zawiera losowy `profile.id`. Teraz sprawdza to, co jest
      gwarantowane: nowe wpisy zamiast starych i niższa suma kalorii przy
      wyraźnie niższym celu (1300 kcal).

Sprawdzone w przeglądarce, na świeżym profilu: usunięcie kolacji zdjęło z listy
zakupów szynkę (używaną tylko tam) i obniżyło mozzarellę z 65 na 35 g — **58 → 57
pozycji, 7740 → 7600 g, bez klikania „Przebuduj"**. Wpis własny („Kanapki
z awokado", 480 kcal) trafił do karty kolacji i do bilansu dnia. Wstawienie zupy
gulaszowej z bazy odbudowało listę do 8265 g, a wpis własny przeszedł do „Poza
planem" — nic nie zniknęło po cichu.

---

## Zmiany 2026-07-30 (sesja trzynasta) — lista zakupów

- [x] **Czosnek „do smaku" wypada z listy.** Czternaście przepisów podaje czosnek
      bez gramatury, a pozycja „Czosnek — do smaku" nie mówi nic, czego kupujący
      nie wie. Czosnek ZWAŻONY (arkusz podaje też „2 ząbki") zostaje, bo to
      konkretna sztuka. Reguła jest wąska świadomie: koper, szczypiorek, natka
      i sok z cytryny „do smaku" nadal są na liście — to pęczek albo butelka,
      których może w domu nie być.
- [x] **Warianty tej samej rzeczy sumują się w jedną pozycję**
      (`domain/shopping/canonical.ts`). „Oliwa" + „Oliwa z oliwek",
      „Ziemniak" + „Ziemniaki" + „Ziemniaki podgotowane", „Pierś z kurczaka"
      + „grillowana" + „gotowana", „Jajko" + „Jajka" + „Jajko ugotowane" — plus
      kilkadziesiąt par znalezionych przy przeglądaniu wszystkich 268 nazw
      z arkusza (passata i przecier, feta pod czterema nazwami, mielony indyk pod
      trzema, jogurt, mleko, bulion, borówki i jagody).
      **Tabela, nie reguła morfologiczna** — i to jest tu decyzja: obcięcie
      końcówek scaliłoby po cichu „Ryż ugotowany 150 g" z „Ryż basmati 60 g"
      (ugotowany waży prawie trzy razy tyle), „Łosoś wędzony" z „Łosoś świeży",
      „Ogórek kiszony" ze świeżym, „Pomidory suszone" z pomidorem. Te pary mają
      test, który pilnuje, że NIE są scalane.
      Osobny test sprawdza tabelę o arkusz: nazwa z literówką nic nie scala i nie
      rzuca wyjątku, więc jedyną obroną jest porównanie z danymi. Od razu złapał
      martwy wpis („Śmietanka" — w arkuszu jest tylko „Śmietanka 12%").
- [x] **Chleb liczony w kromkach**: `6,5 kromki (230 g)`, przy 35 g na kromkę
      (arkuszowe porcje 30, 40 i 70 g wychodzą wtedy na jedną, jedną i dwie).
      Pieczywo chrupkie, bułki i tortille wyłączone — ich „kromka" waży coś
      innego albo nie istnieje. Cała rodzina chlebów (chleb, razowy, żytni, żytni
      razowy) to teraz jedna pozycja: cztery wiersze po jednej–trzech kromkach
      dotyczyły jednego bochenka.
- [x] **Przy każdej pozycji „Z czego to jest"** — rozwijana lista przepisów
      z ilością i dniami, a po kliknięciu nazwy pełny przepis z arkusza
      (składniki, przyprawy, wykonanie). Lista zakupów podawała sumę i nic więcej,
      więc nie dawała odpowiedzi ani na „po co mi 240 g chleba", ani na „czego nie
      ugotuję, jak tego nie kupię". Pochodzenie jest zapisane w `ShoppingItem.sources`;
      listy zbudowane wcześniej go nie mają i po prostu nie pokazują rozwinięcia.
      Rozwinięcie ma `print:hidden` — wydruk listy zostaje czysty.
- [x] Reguła sumowania: pozycja „do smaku" **przestała kasować gramaturę**
      pozostałych. Wcześniej jeden przepis bez ilości zerował całą pozycję;
      po scaleniu nazw robiło to szkodę („Ogórek świeży 180 g" + „Ogórek do smaku"
      = „do smaku", czyli mniej, niż wiemy).
- [x] **Błąd znaleziony przy okazji: tożsamość pozycji to nazwa I JEDNOSTKA.**
      Czosnek stoi na liście w gramach i w ząbkach, a `key` w Reakcie
      i `toggleItem` stały na samej nazwie. Skutki były dwa: odhaczenie jednej
      pozycji odhaczało obie, a duplikat klucza zostawiał na ekranie ducha
      pozycji, której po przebudowie nie było już w bazie (widziałem to
      w przeglądarce — „Czosnek do smaku" bez rozwinięcia obok „Czosnek 2,5 szt").
      Jedno miejsce na tę tożsamość: `shoppingItemKey`.

Efekt na tygodniu z aplikacji: **71 → 62 pozycje** (i 29 → 26 na starszym
tygodniu), bez żadnej utraty informacji — nazwa z przepisu jest nadal w karcie
posiłku i w rozwinięciu przy pozycji.

---

## Poprawki 2026-07-30 (sesja dwunasta) — dwa zgłoszone błędy

- [x] **Jadłospis stał na jednym daniu** („teraz obiad za każdym razem jest taki
      sam"). W bazie użytkowniczki było jeszcze gorzej, niż mówiło zgłoszenie:
      czternaście dni to były DWA dni na przemian (l004/l017, a070/a099,
      d104/d125), a drugi tydzień był kopią pierwszego co do przepisu.
      Przyczyna nie miała nic wspólnego z gotowaniem na zapas — przy
      `lunchBatchDays: 1` wychodziło to samo. Solver co dzień rozwiązuje TO SAMO
      zadanie: te same cele, ta sama baza, więc znajduje to samo minimum.
      Jedynym mechanizmem różnorodności była miękka kara 0,4 w funkcji kosztu,
      a koszt makro to kilkadziesiąt jednostek — kara nie miała jak niczego
      przeważyć. Test tego nie łapał, bo porównywał tylko dni SĄSIEDNIE, a układ
      A-B-A-B takie porównanie przechodzi.
      Naprawa: twarde wykluczenia (`excludeRecipeIds`) + historia poprzedniego
      tygodnia (`recentRecipeIds`, podawana przez `dietRepo`) + drabinka pięciu
      prób na dzień, od „nic się nie powtarza" do „makra ponad wszystko".
      Bierzemy PIERWSZĄ próbę w tolerancji, bo bramką projektu są makra, nie
      różnorodność; gdy tolerancji nie osiąga żadna (cel powyżej sufitu bazy),
      zostaje próba najbardziej różnorodna. Kara `avoided` podniesiona z 0,4 do
      2,0 — teraz przeważa różnice W OBRĘBIE tolerancji, więc na niższych
      stopniach drabinki solver bierze tyle powtórzeń, ile trzeba, a nie tyle,
      ile może.
      Efekt na danych użytkowniczki (cel 1754 kcal, czyli ponad sufitem bazy):
      **7 różnych posiłków po pracy i 7 różnych kolacji w tygodniu, obiady
      4 różne w parach gotowania** — było 2 różne dni na 14.
      Cena: przy celu blisko sufitu bazy wybór w slocie się zawęża, więc
      trzymanie makr wymaga powtórek — i wtedy wygrywają makra.
- [x] **Po podmianie ćwiczenia nie było gdzie wpisać serii.** Prefill szkicu
      wisiał na `session.id`, a podmiana na wariant zmienia PLAN tej samej sesji
      — efekt się nie uruchamiał. Nowe ćwiczenie dostawało nagłówek tabeli
      i zero wierszy. Drugi, cichszy skutek tego samego błędu: szkic nadal
      trzymał serie ćwiczenia ZASTĄPIONEGO i to one poszłyby do logu, czyli
      progresja policzyłaby ciężar dla ruchu, którego nie było.
      Efekt zależy teraz od listy ćwiczeń, a nie od `id` sesji, i przenosi
      wpisane wartości dla ćwiczeń, które w sesji zostały — podmiana jednej
      pozycji nie ma prawa wyczyścić trzech serii wpisanych obok.
      Sprawdzone w przeglądarce dokładnie na przypadku ze zgłoszenia: Reverse
      Flyes dostaje `12 powt. / 2 kg` z arkusza od razu, bez odświeżania.
- [x] Komunikat o sufcie bazy przestał obiecywać, że wyższy cel „odbiera
      różnorodność" — po naprawie to już nie jest prawda. Zostało to, co jest:
      brakujące kalorie i dwa wyjścia.

**Oba testy regresyjne sprawdzone na starym kodzie** (przywrócenie poprawki →
test pada): dieta pokazuje `l017, l034, l017, l034…` i „świeżych: 0/21",
trening — „Unable to find an accessible element with the role spinbutton".

---

## Zmiany 2026-07-30 (sesja jedenasta)

- [x] **Instruktaż wideo przy każdym ćwiczeniu** — mały link „▶ Wideo" w karcie
      ćwiczenia i przy każdym wariancie na liście alternatyw (wybór wariantu bez
      obejrzenia ruchu jest wyborem w ciemno). Otwiera YouTube w nowej karcie.
      Linki żyją w `data/exerciseVideos.ts` — plik KURATOROWANY RĘCZNIE, świadomie
      poza `workouts.ts`, który jest generowany z arkusza. Dzięki temu ponowny
      import nie kasuje materiałów.
      Kolejność źródeł w `exerciseVideo`: kolumna „Wideo Instruktażowe" z arkusza
      (dziś pusta, ale gdy trener ją uzupełni, JEGO materiały wygrywają) → lista
      kuratorowana → wyszukiwanie w YouTube po nazwie ćwiczenia. Ostatni krok
      istnieje po to, żeby przycisk działał także wtedy, gdy konkretny film
      zostanie usunięty; podpis zmienia się wtedy na „Szukaj wideo", bo obiecywanie
      filmu tam, gdzie otworzy się lista wyników, byłoby kłamstwem interfejsu.
      **29 z 30 ćwiczeń ma konkretny materiał**, dobrany po tytule pod wariant
      z arkusza (ławka dokładnie 30°, deska bokiem Z UNOSZENIEM bioder, half
      kneeling landmine press). Y-Raise nie ma — nie znalazłem materiału o tym
      ruchu, a wznosy bokiem w tej samej pozycji to inne ćwiczenie; podłożenie ich
      wprowadzałoby w błąd przy ćwiczeniu, którego sens polega na kącie ramion.
- [x] **Cykliczne przypomnienie o pomiarach w kalendarzu telefonu**
      (`domain/calendar/ics.ts`): przycisk w karcie „Waga i pomiary" na ekranie
      Profil pobiera plik `.ics` z serią **12 sobót o 9:00–10:00**, nazwa
      „Podaj miary do aplikacji", z przypomnieniem w momencie wydarzenia.
      Dlaczego kalendarz, a nie powiadomienie w aplikacji: PWA bez serwera nie umie
      obudzić się o dziewiątej w sobotę (`Notification Triggers API` nie weszło do
      przeglądarek, Web Push wymaga serwera VAPID — decyzja z v1). Kalendarz robi
      to niezawodnie, także gdy aplikacja jest zamknięta.
      Trzy rzeczy zrobione świadomie: **jedno wydarzenie z `RRULE`**, nie dwanaście
      wpisów (jedna pozycja do skasowania zamiast dwunastu); **czas
      zmiennoprzecinkowy** bez `Z` i bez `TZID`, żeby „sobota 9:00" znaczyła
      dziewiątą lokalnie także po zmianie czasu i po wyjeździe; **`UID` zależny od
      daty startu**, więc ponowne pobranie tej samej serii ją nadpisuje, a nie
      dubluje.
      Escapowanie (`talia\, biodra`) i zawijanie linii do 75 **OKTETÓW** —
      polskie znaki zajmują w UTF-8 dwa bajty, a część kalendarzy odrzuca za długie
      linie bez komunikatu.

---

## Zmiany 2026-07-30 (sesja dziesiąta)

Trzy zmiany zgłoszone przez użytkowniczkę, wszystkie przeklikane w przeglądarce.

- [x] **PRZYPRAWY WYPADŁY Z LISTY ZAKUPÓW.** Kolumna „Pasujące przyprawy i zioła"
      z arkusza dawała ponad dwadzieścia pozycji „do smaku" (sól, pieprz, oregano,
      bazylia w trzech wariantach zapisu) — na liście tygodniowej były wyłącznie
      szumem między kilogramami mięsa i warzyw. Przyprawy nie zniknęły z aplikacji:
      zostają w karcie posiłku, obok instrukcji, czyli tam, gdzie są potrzebne.
      Lista spadła z 50 do 29 pozycji.
- [x] **Czosnek jest wyjątkiem i stoi w warzywach.** W przepisach jest składnikiem,
      nie doprawieniem — kupuje się go świeżego co tydzień. „Czosnek granulowany"
      i „czosnek w proszku" wypadają, bo to już przyprawy (`isSeasoning`).
- [x] **Sekcja „zapas i przyprawy" ZNIKNĘŁA** razem z polem `ShoppingList.pantryItems`.
      Składniki bez podanej gramatury (czosnek, sok z cytryny, erytrytol) stoją teraz
      w swoim dziale z adnotacją „do smaku": przy zakupach liczy się półka w sklepie,
      nie to, czy przepis podał gramaturę.
- [x] **OBIAD POWTARZA SIĘ PRZEZ DWA KOLEJNE DNI** — ugotowane raz, zjedzone dwa
      razy (`solveWeek({ lunchBatchDays })` + `pinnedMeals` w solverze). Pary liczą
      się od początku tygodnia aplikacji: sob–nd, pon–wt, śr–czw; piątek zostaje sam,
      bo tydzień ma siedem dni. Drugi dzień pary dostaje obiad jako slot USTALONY
      (ten sam przepis i ta sama porcja co do grama), a posiłek po pracy i kolacja
      dopasowują się do tego, co zostało z budżetu — powtarza się obiad, nie dzień.
      Wiązanie idzie przez `cooking.prepStyle`: „gotuję na zapas" → dwa dni,
      „gotuję codziennie" → każdy dzień inny. To pole po zmianie katalogu przepisów
      nie miało żadnego wpływu na aplikację; teraz ma dokładnie ten jeden.
- [x] **Karta obiadu mówi, KIEDY się gotuje** — „Ugotuj podwójną porcję: ten obiad
      jest też na jutro" albo „Z wczorajszego gotowania — odgrzej porcję". Bez tego
      powtórka wygląda jak pomyłka generatora, a nie jak plan.

### Dwa błędy z PODGLĄDU, nie z testów

Oba wyszły z oglądania wyniku — raz w konsoli, raz w przeglądarce:

1. **Adnotacja „odgrzej" pojawiała się w dniu gotowania.** Liczyłem ją z porównania
   przepisu z wczorajszym, a przy celu powyżej sufitu bazy solver wybiera to samo
   danie w DWÓCH kolejnych parach — środa mówiła więc „odgrzej", choć jest dniem
   gotowania. Teraz decyduje POZYCJA W TYGODNIU (parzysta/nieparzysta), a zgodność
   przepisu jest tylko drugim warunkiem.
2. **Filtr przypraw wyrzucał „Pesto zielone bazyliowe"** — fragment „bazyli" łapał
   przymiotnik w nazwie słoika. Dopasowanie idzie teraz po CAŁYCH SŁOWACH, a zwroty
   wielowyrazowe („papryka słodka", „ziele angielskie") zostały na liście fraz.
   Sprawdzone na wszystkich 267 nazwach składników z arkusza: wypada 7, wszystkie
   faktycznie są przyprawami.

### Uwaga na sufit bazy

Przy celu 1754 kcal (65 kg) jadłospis nie tylko schodzi ~160 kcal pod cel, ale też
POWTARZA dania — bo tylko najcięższe z nich zbliżają się do celu. Callout na ekranie
Diety mówi teraz o obu skutkach i podpowiada ręczny cel 1600 kcal, przy którym baza
trafia w cel i odzyskuje różnorodność (sprawdzone podglądem: różne obiady w każdej
parze dni, wszystkie dni w tolerancji).

---

## Zmiany 2026-07-30 (sesja dziewiąta) — DANE Z ARKUSZY TRENERA

Baza przepisów i plan treningowy pochodzą teraz z dwóch arkuszy Excela
użytkowniczki. Katalogi pisane wcześniej „na potrzeby aplikacji" zostały
USUNIĘTE — nie uzupełnione, nie zmigrowane, usunięte.

**Źródło prawdy:** `data-source/*.xlsx` w repozytorium.
**Import:** `python scripts/import/import_workbooks.py` → generuje
`src/data/recipes.ts` i `src/data/workouts.ts`. Oba pliki mają nagłówek
„PLIK GENEROWANY". Poprawka w arkuszu plus ponowny import to jedyna
przewidziana droga zmiany tych danych.

Importer jest ostentacyjnie surowy: nieznany zapis ilości („2 duże szt 150g"),
brak wzorca ruchowego dla ćwiczenia albo inna liczba przepisów niż 150 przerywa
import wyjątkiem. Cicha interpretacja dałaby jadłospis policzony z wartości,
których nikt nie zatwierdził.

### Dieta: 150 przepisów zamiast 15

- [x] **Makro pochodzi Z ARKUSZA** i jest wartością autorytatywną. Baza produktów
      (31 pozycji z wartościami na 100 g) została usunięta razem z liczeniem makra
      ze składników. Powód jest w danych: arkusz ma 267 różnych składników i podaje
      gotowe makro posiłku, ale nie wartości na 100 g. Zbudowanie z tego katalogu
      produktów wymagałoby wpisania 267 zestawów wartości z zewnętrznego źródła
      i przyjęcia, że zgadzają się z arkuszem. Nie zgadzałyby się — i jadłospis
      miałby dwie różne prawdy o tym samym obiedzie.
- [x] **Składnik to nazwa + ilość + jednostka** (`RecipeIngredient`), bez
      `productId`. Ilości bez podanej wartości („Czosnek", „Sok z cytryny")
      zostają bez ilości — potrojenie „czosnku" przy skalowaniu porcji byłoby
      wymyślaniem danych. Jednostki: g, ml, sztuki (także połówki jajka).
- [x] **Skalowanie ±20%** (`minScale` 0,8 / `maxScale` 1,2) — decyzja
      użytkowniczki. Makro mnoży się tym samym współczynnikiem co gramatury.
- [x] **Przyprawy jako osobna kolumna arkusza** — widoczne w karcie posiłku
      i w sekcji „zapas i przyprawy" listy zakupów, zawsze bez gramatur.
- [x] **Alergeny i styl diety WYLICZANE z nazw składników** (`domain/diet/derive.ts`),
      bo arkusz ich nie deklaruje. Dwie rzeczy trzeba o tym wiedzieć: to filtr
      wygody, nie gwarancja medyczna (interfejs mówi to wprost przy alergenach),
      a kierunek błędu jest wybrany — przepis jest wegański tylko wtedy, gdy ŻADEN
      składnik nie wygląda na zwierzęcy. Wątpliwy zostaje wszystkożerny.
- [x] **Lista zakupów sumuje po NAZWIE, nie po produkcie** (`domain/shopping/aisles.ts`
      + przepisana agregacja). Dział sklepu wyliczamy ze słów kluczowych,
      wybierając NAJDŁUŻSZE trafienie — inaczej „ser" łapałby „seler",
      a „mus" „musztardę". Nieznana nazwa idzie do „Inne" i nic nie znika po cichu.

### Trening: dwa gotowe treningi FBW zamiast generatora

- [x] **Trening A (wtorek) i Trening B (czwartek)** wstawiane wprost z arkusza:
      5 ćwiczeń, każde z **dwiema alternatywami**, serie, powtórzenia, tempo
      (np. 3011), przerwy, ciężary startowe, opis ruchu i uwagi fizjoterapeutyczne.
- [x] **Katalog 34 ćwiczeń i cały generator sesji USUNIĘTE**
      (`data/exercises.ts`, `domain/training/exercises.ts`, `domain/training/strength.ts`).
      Plan pisany przez trenera pod konkretną osobę zawiera dobór, kolejność, tempo
      i przerwy, których żaden generator nie odgadnie — a dwa źródła prawdy
      o „dzisiejszym treningu" to jedno źródło za dużo.
- [x] **Aplikacja zmienia w zapisie trenera DOKŁADNIE DWIE rzeczy**, obie tylko
      w tygodniu deloadu: zdejmuje jedną serię (nie mniej niż dwie) i obniża
      przeniesiony z logu ciężar o 10%. Powtórzeń, tempa ani przerw nie rusza.
- [x] **Rozgrzewka z arkusza w ekranie sesji** (zwinięta), plus legenda tempa ruchu.
- [x] **Podmiana na alternatywę idzie do PLANU** (`planRepo.swapExercise`), nie tylko
      do ekranu: log wskazuje na `exerciseId`, więc bez podmiany trening zrobiony
      na wariancie zapisałby się jako ćwiczenie, którego nie było. Wariant wchodzi
      z WŁASNYMI parametrami — Glute Bridge nie robi się na 30 kg, bo tyle
      wychodziło na Hip Thruście.
- [x] **Ciężar startowy `null` tam, gdzie liczba nie jest obciążeniem**: masa
      własnego ciała, „Gryf + …" (masa gryfu zależy od suwnicy) i asysta maszyny,
      gdzie WIĘKSZA liczba znaczy łatwiej. Etykieta ze źródła jest pokazywana zawsze.
- [x] **Migracja bazy do wersji 3** — plany, sesje, jadłospisy i listy zakupów są
      usuwane miękko, bo wskazują na identyfikatory, których już nie ma. Aplikacja
      pokazuje wtedy zwykłe „brak planu" / „brak jadłospisu". **Log treningowy
      i dziennik posiłków zostają nietknięte** — historia jest append-only.

### Świadome utraty zdolności

Dwie rzeczy aplikacja UMIAŁA, a teraz nie umie. Oba przypadki mają testy, żeby
nikt nie założył działania, którego nie ma:

- **Filtrowanie ćwiczeń po kontuzjach.** Trening jest z arkusza — aplikacja nie
  ma czego z niego wycinać. Kontuzje wpływają nadal na CARDIO (przy `pelvicFloor`
  nie ma interwałów biegowych).
- **Nacisk (`emphasis`) nie zmienia planu.** FBW obejmuje całe ciało; nacisk na
  taśmę tylną jest w treningach wpisany przez trenera (Hip Thrust, RDL, zakroki),
  tylko nie przez pole w profilu.
- **Docinanie sesji do budżetu czasowego** — zamiast ciąć ćwiczenia, plan
  ostrzega, że sesja jest dłuższa niż `sessionMinutes`.

### Sufit bazy przepisów — zmierzony i pokazany w aplikacji

Trzy posiłki z arkusza sumują się do **1080–1225 kcal**, a skalowanie do +20%
daje sufit **~1470 kcal na posiłki** (~1620 kcal dziennie z przekąską). Arkusz
jest planem na 1600 kcal — i dokładnie tyle daje.

Powyżej tego dzień wychodzi pod celem. Aplikacja mówi to wprost w dwóch
miejscach: po wygenerowaniu tygodnia (`belowTargetDays`) i przy jadłospisie dnia
(„Jadłospis daje 1584 z 1754 kcal. Brakuje 170 kcal…"). Zmierzone przy budżecie
45 min na gotowanie:

| Cel na posiłki | Tolerancja | Różnych przepisów w tygodniu |
|---|---|---|
| 1150–1400 kcal | ✅ | 12–13 na 21 posiłków |
| 1450 kcal | ✅ | 11 |
| 1500 kcal | ✅ | 8 |
| 1530 kcal | 4 z 7 dni | 5 |
| 1604 kcal (65 kg) | ❌ −10% kcal | 3 — ten sam dzień w kółko |

Im ciaśniej, tym mniej różnorodności: solver wraca do najcięższych pozycji, bo
tylko one zbliżają się do celu. To ograniczenie CELU, nie katalogu.
Wyjście dla użytkowniczki: ręczny cel kaloryczny 1600 w profilu.

**Ścieżka roślinna jest w tym arkuszu cienka:** 8 przepisów wegańskich (4 obiady,
3 posiłki po pracy, 1 kolacja) → białko ~40% pod celem; 81 wegetariańskich, ale
obiadów wśród nich 6 → ~17% pod celem. Arkusz był pisany pod dietę mięsno-rybną.

### Co wyszło z PODGLĄDU, nie z testów

`scripts/dietReport.ts` pokazał „24 ml mleka" i „7 g makaronu" tam, gdzie miało
być 240 ml i 70 g. `formatIngredientAmount` liczyło ilość przez `pl(value, 0)`,
a ta funkcja po `toFixed(0)` obcina końcowe zera. Testy tego nie widziały, bo
sprawdzały liczby w bazie, nie napis na ekranie. Jest test regresyjny.

---

## Zmiany 2026-07-29 (sesja ósma)

Sześć zmian zgłoszonych przez użytkowniczkę. Wszystkie przeklikane
w przeglądarce: ekran startowy → plan → dopisanie tygodni → tydzień deloadu →
jadłospis → lista zamienników.

- [x] **STAŁE DNI TRENINGOWE: pon bieg, wt siłownia, czw siłownia, sob basen**
      (`FIXED_WEEK_LAYOUT` w `domain/training/schedule.ts`). Dni są teraz PODANE,
      a nie wyliczane z aktywności i doświadczenia — bo o tym, kiedy da się
      trenować, decyduje grafik i godziny basenu, czego generator nie odgadnie.
      Układ jest **domyślnym argumentem** `weeklySchedule`, nie polem profilu:
      to samo rozróżnienie, co przy `BANNED_INGREDIENT_TERMS` — pole profilu
      dotyczyłoby tylko nowych profili i wymagało migracji, a reguła ma działać
      od zaraz dla profilu już zapisanego w przeglądarce. Domena zostaje
      generyczna: `weeklySchedule(profile, null)` wymusza dawny algorytm,
      który dalej żyje i jest testowany.
      Układ obowiązuje **tylko gdy profil go uniesie** (dni wśród dostępnych,
      sprzęt na każdą dyscyplinę) — inaczej rozkład wraca do wyliczania.
      Ostrzeżenia „zaplanowano 4 z 6 sesji" są przy stałym układzie wyciszone:
      to nie awaria, to realizacja wskazanych dni.
      `PRESET_PROFILE.availableDays` = `[1, 2, 4, 6]`.
- [x] **„Dopisz kolejne 2 tygodnie" DOPISUJE, nie generuje od nowa**
      (`planRepo.extendOrGenerate`). Każde kliknięcie dokłada dwa tygodnie,
      których jeszcze nie ma: 3–4, potem 5–6, i tak dalej. Ten sam `planId`,
      ta sama wersja, dotychczasowe tygodnie i logi nietknięte — bez archiwizacji.
      Dawne zachowanie (`generateAndSave`) zaczynało plan od dziś i archiwizowało
      poprzedni, więc drugie kliknięcie podmieniało te same dwa tygodnie zamiast
      dodać następne. Numeracja tygodni jest ciągła, dzięki czemu przełącznik
      tygodni i `applyWeekProgression` widzą CAŁY ciąg, a nie dwa osobne plany.
      Nowy plan powstaje tylko wtedy, gdy nie ma do czego dopisać: brak planu
      albo plan zakończony przed bieżącym tygodniem (dopisywanie w przeszłość
      dałoby sesje, których nikt nie zrobi, i dziurę w numeracji).
      Rytm bloków biegnie dalej — potwierdzone na żywo: deload w tygodniu 4.
- [x] **Słodka przekąska: 150 kcal, 2 g B, 15 g W, 9 g T** (było 100 / 0 / 18 / 3).
      Wartości podane przez użytkowniczkę i spójne wewnętrznie (z makro wychodzi
      149 kcal). Zasada „rezerwa nie zabiera białka" obowiązuje dalej w praktyce:
      2 g to mniej niż jeden krok zaokrąglenia porcji.
- [x] **Przycisk „usuń plan na tydzień" ZASTĄPIONY aktualizacją tygodnia
      z historii** (`refreshWeekFromHistory`). Powód zamiany jest w tym, jak się
      z aplikacji korzysta: usuwanie dotyczyło tygodnia, którego nie będzie —
      sytuacji rzadkiej. Codzienna jest odwrotna: tydzień JEST, ale jego liczby
      pochodzą z momentu generowania planu i nie wiedzą o treningach zapisanych
      od tamtej pory. Trzy źródła, od najbardziej konkretnego: progresja z logu
      tygodnia poprzedniego → ciężar roboczy z całej historii dla ćwiczeń, których
      tam nie było → dystans i tempo z odbytego cardio. Sesje z zapisanym
      treningiem są POMIJANE (`skipLoggedTargets`) — trening, który się odbył,
      jest faktem, a przepisanie planu pod nim zmieniłoby to, względem czego
      został oceniony. `planRepo.deleteWeek` zostaje w kodzie z testami, bez UI.
- [x] **Z kasz tylko PĘCZAK** (było: tylko gryczana). Trzy przepisy z kaszą
      gryczaną usunięte — baza schudła z 18 do 15 pozycji (decyzja świadoma,
      pęczaka nie dopisujemy). Zakaz jest teraz **odwrócony i domyślny**: produkt
      z tagiem `kasze` przechodzi tylko wtedy, gdy ma pęczak w nazwie. Lista nazw
      zawsze będzie niepełna (kasza owsiana, kukurydziana…), a tak nowa kasza jest
      zabroniona z automatu. Kalafior bez zmian — nadal wykluczony.
- [x] **Zamiana posiłku to PEŁNA lista, pogrupowana po kategorii dania**
      (`domain/diet/category.ts`). Było pięć pierwszych pozycji rankingu, a ranking
      odpowiada tylko na pytanie „co najlepiej trafia w makra" — o wyborze decyduje
      często coś innego: co jest w domu, na co jest ochota, czy dziś ma być mięso.
      Każda pozycja ma kalorie, makra i mnożnik porcji; najlepszy zamiennik jest
      podpisany. Kategoria (ryby / mięso i drób / jaja / roślinne / nabiał /
      zbożowe) wynika z TAGÓW PRODUKTÓW, nie z tagów przepisu — tagi przepisu
      mówią o porze dnia i właściwościach, więc nowy przepis dostaje kategorię
      bez dopisywania czegokolwiek.
- [x] **Odmiana po liczebniku w jednym miejscu** (`countLabel`) — „1 trening",
      „4 treningi", „12 sesji". Wyszło z podglądu w przeglądarce: karta pisała
      „Przeliczy 1 treningów".

### Koszt usunięcia przepisów z kaszą — zapisany, nie zamieciony

Trzy usunięte dania były jedynymi, które łączyły dużo węglowodanów z niskim
tłuszczem. Bramka diety (Faza 1.5) przestała przez to przechodzić dla **2600 kcal
(kondycja)** i **3000 kcal (masa)**: odchylenia makro wychodzą 10–12% wobec
limitu 10%. Ścieżka wegańska schodzi 5,1% pod cel kaloryczny wobec limitu 5%.

Te przypadki są w `solver.test.ts` w osobnym bloku `ZNANE OGRANICZENIE`,
z jawnym `expect(withinTolerance).toBe(false)` — gdy baza się rozrośnie, test
padnie i wymusi przeniesienie ich z powrotem do bramki. **Realnego profilu to nie
dotyczy** (redukcja, ~1750 kcal — sprawdzone podglądem, odchylenia < 1,5%).
Naprawa jest w bazie przepisów, nie w silniku.

**Zastane w drzewie roboczym:** `types.ts` miał niescommitowane pole
`weeklyTemplate?: WeeklyTemplate` bez definicji typu — projekt się nie
kompilował. Nic tego nie używało, więc hunk został wycofany; stałe dni
zrobione inaczej (patrz wyżej).

---

## Zmiany 2026-07-29 (sesja siódma)

Dwanaście zmian zgłoszonych przez użytkowniczkę. Wszystkie sprawdzone
w przeglądarce, cały obieg od ekranu startowego do zakupów.

- [x] **TRZY POSIŁKI zamiast czterech, w rytmie dnia:** obiad → posiłek po pracy
      → słodka przekąska → kolacja (`MealSlot`, `MealSplit`, `MEAL_SLOTS`).
      Śniadania NIE MA — nie było jedzone, a planowanie go produkowało jedną
      czwartą jadłospisu do wyrzucenia i zawyżało listę zakupów.
      Rozkład: 40 / 25 / 35% budżetu posiłków.
- [x] **Słodka przekąska jako stała pozycja budżetu** (`domain/diet/sweetSnack.ts`).
      Solver dostaje cel POMNIEJSZONY o 100 kcal i układa z niego trzy posiłki;
      przekąskę wpisuje się ręcznie z formularza wypełnionego już rezerwą.
      Powód: jadłospis rozpisany co do grama nie zostawiał miejsca na kostkę
      czekolady, a kostka czekolady i tak się zdarzała — dzień wychodził
      „przekroczony", choć plan był wykonany. Teraz przekąska jest częścią planu.
      Rezerwa **nie zabiera białka** (0 g) — to najtrudniejszy do trafienia
      składnik, więc odbieranie go zaplanowanym posiłkom byłoby najgorszym
      możliwym miejscem na oszczędność. Odejmowanie żyje w JEDNYM miejscu
      (`dietRepo.solverInput`), więc żaden ekran nie może o nim zapomnieć.
- [x] **Preferencje żywieniowe w KATALOGU, nie w profilu** (`BANNED_INGREDIENT_TERMS`
      w `lib/catalog.ts`). Rozróżnienie jest tu istotne: wykluczenia w profilu
      dotyczą tylko nowo zakładanych profili, a te reguły miały obowiązywać od
      zaraz — dla profilu już zapisanego w przeglądarce.
      - **bez kalafiora** (filtr po nazwie i tagach, łapie też „zupa kalafiorowa"),
      - **z kasz tylko gryczana** — pęczak, jaglana, jęczmienna, kuskus, bulgur
        odpadają. **Ryż i makaron są dozwolone**: zakaz dotyczy kasz.
        Przy okazji poprawka danych — ryż miał tag `kasze`, którym nie jest.
      - **ziemniaki chętnie i w dużych porcjach** — trzy pozycje ziemniaczane
        i porcje 400 g zamiast typowych 200–250 g.
- [x] **Waga i obwody pytane RAZ W TYGODNIU, w sobotę** (`WeeklyCheckInCard`).
      Jedna karta na obie rzeczy, bo to jedna czynność: staje się na wagę i bierze
      centymetr. Codzienne pytanie o wagę było zaproszeniem do mierzenia szumu —
      dobowe wahania nawodnienia to ±1,5 kg, więc siedem wpisów w tygodniu nie
      mówi więcej niż jeden, a każdy kusi do wniosków. Poza sobotą ekran „Dziś"
      o nic nie pyta; wpis z opóźnieniem robi się z ekranu Profil, bo inaczej
      jedno przeoczenie kosztowałoby tygodniową dziurę w historii.
- [x] **Karta „Zapotrzebowanie" usunięta z ekranu „Dziś".** BMI, BMR i TDEE nie
      zmieniają się z dnia na dzień — ich miejsce jest w Profilu, gdzie i tak były.
- [x] **Lista zakupów pokazuje ilość POTRZEBNĄ**, nie zaokrągloną do opakowań
      handlowych (`ShoppingItem.packs` i `packsNeeded` usunięte). „1,8 kg ryżu →
      2 × 1 kg" mieszało dwie różne informacje: ile potrzeba do jadłospisu i ile
      trzeba kupić przy danej gramaturze opakowania. Druga zależy od sklepu
      i zapasów w domu — tego aplikacja nie wie, a podpowiadała kupowanie rzeczy,
      których kupować nie trzeba.
- [x] **Statystyki: trzy sekcje** — realizacja planu, masa, obwody. Wykresy
      kalorii, dystansów i objętości treningowej usunięte. Agregacje
      (`weeklyVolume`, `weeklyDistance`, `dailyKcal`) zostają w domenie razem
      z testami: dane są dalej w bazie i w eksporcie CSV, więc przywrócenie
      wykresu to dodanie karty, nie odtwarzanie warstwy liczącej.
      Fragment wykresów zeszczuplał z 406 do 374 kB.
- [x] **„Wygeneruj plan na kolejne 2 tygodnie"** zamiast „od nowa". Dawna nazwa
      sugerowała start od zera, czyli dokładnie to, czego generator NIE robi.
      Przeniesienie dorobku było gotowe od poprzedniej sesji (`achievedLoads`,
      `achievedCardio`) — brakowało nazwy, która to mówi.
- [x] **Usuwanie planu na wybrany tydzień** (`planRepo.deleteWeek` + karta „Nie
      trenuję w tym tygodniu"). Tydzień wyjazdu albo choroby nie jest tygodniem
      treningu, a sesje, których nikt nie zrobi, psują statystykę realizacji —
      wyglądałyby na pominięte, choć nigdy nie miały się odbyć. Dwa kroki
      potwierdzenia; **sesje z logiem zostają** (`keptLogged`), bo trening, który
      się odbył, nie przestaje być faktem.
- [x] **Stałe dni i stałe ćwiczenia między planami.** Dni wynikały z profilu
      i były stabilne, ale ziarno losowania zawierało datę startu, więc każdy
      nowy dwutygodniowy plan tasował cały zestaw ćwiczeń — a wtedy nie ma jak
      ocenić, czy przysiad idzie w górę. Ziarno zależy teraz od profilu.
- [x] **Znaleziona przy okazji dziura w UI:** karta usuwania tygodnia znikała
      razem z sesjami, więc po kliknięciu „Usuń" nie było żadnego potwierdzenia,
      że cokolwiek się stało. Karta zostaje w drzewie i pokazuje wynik.

---

## Zmiany 2026-07-29 (sesja szósta)

- [x] **Punkt wyjścia w cardio jako WARUNEK, nie opcja** (`domain/training/planInputs.ts`).
      Ekran startowy pyta teraz o trzy rzeczy: wagę, maksymalny dystans biegu
      z tempem i maksymalną liczbę długości basenu. Bez nich `generateAndSave`
      rzuca `MissingPlanInputsError`, a ekrany pokazują kartę „Brakuje danych
      do planu" z linkiem do profilu — zamiast przycisku, który zawsze odmawia.
      Powód: preset dla „przeciętnej początkującej" dawał plan wyglądający
      wiarygodnie i policzony dla kogoś innego. Odmowa jest lepsza od takiego planu.
      Pytamy TYLKO o dyscypliny obecne w sprzęcie — trening w domu nie wymaga tempa biegu.
- [x] **Plan na DWA tygodnie** (`DEFAULT_PLAN_WEEKS` 12 → 2). Tygodnie od trzeciego
      w górę i tak wynikały z logu (`applyWeekProgression`), więc dziesięć dalszych
      było wydrukiem założeń: pokazywały liczby, o których aplikacja wiedziała,
      że je zmieni. Rytm bloków 3 + 1 przeżywa krótszy plan dzięki poprawce
      w `blockOffsetFor` — patrz niżej.
- [x] **REGRESJA: przy dwutygodniowych planach deload nie wypadał NIGDY.**
      `blockOffsetFor` czytał pozycję w poprzednim planie i zwracał zero, gdy ten
      już się skończył, więc każde odnowienie startowało od pierwszego tygodnia
      akumulacji. Teraz rytm liczy się z kalendarza: ile tygodni minęło od początku
      poprzedniego planu plus jego własne przesunięcie. Naprawia też gubienie rytmu
      po drugiej regeneracji w trakcie (stara wersja ignorowała `blockOffsetWeeks`
      poprzednika).
- [x] **Progresja cardio z odbytych sesji** (`achievedCardio`). Siła domykała pętlę
      log → ciężary od początku, cardio nie miało odpowiednika: kolejny plan
      powtarzał dystanse z profilu w nieskończoność. Teraz bierzemy najdłuższą
      **odbytą** sesję z ostatnich 28 dni. Trzy reguły wyszły z rozumowania o danych:
      - tylko `status === 'done'` — sesja pominięta nie jest dowodem formy,
      - **tempo nie może się cofnąć poniżej deklarowanego**: bieg spokojny jest
        z definicji o 30 s/km wolniejszy, więc przyjęcie go dokładałoby pół minuty
        przy każdym odnowieniu i po kilku cyklach zjechałoby do marszu,
      - pływanie odwraca `SWIM_SESSION_MULTIPLIER` (log zna sumę metrów z serii,
        baza to dystans ciągiem); przełożenie jest spójne po obu stronach, więc
        sesja wykonana zgodnie z planem daje bazę równą deklarowanej.
- [x] **Ważenie nie wpływa na wyliczenia** (`useTargets`). Cel liczy się z masy
      odniesienia z profilu; kolejne pomiary są historią. Wcześniej cel szedł za
      trendem i po 14 dniach podmieniał TDEE na policzony z danych — brzmiało
      precyzyjniej, niż działało: jadłospis i lista zakupów ruszały się po każdym
      wejściu na wagę (kupione produkty przestawały pasować do planu, który je
      zamówił), a dobowe ±1,5 kg udawało informację. Adaptacyjny TDEE jest nadal
      liczony i pokazywany — **informacyjnie**, z jawnym „cel zostaje bez zmian".
      Masa odniesienia jest teraz edytowalna w profilu: jedna świadoma zmiana
      w kontrolowanym momencie zamiast dryfu.
- [x] **Obwody ciała w centymetrach** (tabela `bodyMeasurements`, schemat v2).
      Talia, biodra, klatka, udo, ramię — wszystkie opcjonalne, ale pusty wpis jest
      odrzucany. Karta na ekranie „Dziś" rozwija formularz **w sobotę** z własną
      zachętą, a w pozostałe dni pokazuje ostatni pomiar i schowany formularz:
      kto w sobotę nie zdążył, musi mieć jak wpisać pomiar w niedzielę.
      Nadpisanie wpisu **czyści** miary pominięte w formularzu — inaczej omyłkowej
      wartości nie dałoby się skasować, tylko zmienić na inną.
      Obwody są wyłącznie historią: nie wchodzą do kalorii ani do planu.
- [x] **Obwody w historii statystyk** — `bodyMetricSeries` + wykres z przełącznikiem
      miar. **Jedna miara na raz**, bo zwalidowana paleta ma trzy sloty kategorialne,
      a miar jest pięć; poza tym talia i ramię różnią się o kilkadziesiąt centymetrów,
      więc na jednej osi zmiana w ramieniu byłaby niewidoczna. Wszystkie miary są
      w widoku tabelarycznym i w eksporcie CSV (`obwody-ciala.csv`).
      Dni bez pomiaru są pomijane, nie zerowane — ta sama zasada, co przy kaloriach.
- [x] **TYDZIEŃ ZACZYNA SIĘ W SOBOTĘ** (`WEEK_START_DAY`, `startOfWeek`,
      `weekOrderIndex`). Jeden podział dla planu, jadłospisu, listy zakupów
      i agregacji statystyk — „tydzień 2 planu" i „tydzień 2 zakupów" to ten sam
      odcinek kalendarza. `startOfIsoWeek` usunięty, żeby nie dało się użyć
      dwóch definicji tygodnia obok siebie.
- [x] **Zakres dat przy numerach tygodni w zakładce Plan** (`planWeekRange`).
      Przycisk pokazuje „Tydz. 2 / 1 sie – 7 sie", a pod przełącznikiem jest pełny
      zapis z dniami tygodnia. Numer bez daty nie mówi, o który odcinek kalendarza
      chodzi — a przy tygodniu sobotnio-piątkowym tym bardziej, bo to nie granica,
      której ktokolwiek się domyśli.
- [x] **REGRESJA wychwycona przez PODGLĄD, nie testy:** sesje w `PlanDraft.sessions`
      wychodziły w kolejności ISO (poniedziałek pierwszy), więc sobota — pierwszy
      dzień tygodnia — lądowała na końcu swojego tygodnia. Daty były poprawne,
      kolejność nie. `sessionsForWeek` sortuje teraz po `weekOrderIndex`, a generator
      iteruje rozkład w kolejności kalendarzowej. Dokładnie ten typ błędu, dla
      którego `scripts/planReport.ts` istnieje.
- [x] **Pierwsze uruchomienie UI w przeglądarce.** Przejście: ekran startowy →
      walidacja braków → profil → generowanie planu → zakładka Plan → pomiary ciała
      → Postępy → Dieta → Zakupy → Profil. Potwierdzone na żywo: tydzień sobotnio-
      piątkowy w trzech zakładkach, zakresy dat na przyciskach tygodni, bieg 4,0 km
      @ 6:30/km z podanego tempa 6:00, basen 750 m = 15×50 m z 14 długości.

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

## 🔜 Następny krok — telefon, potem baza danych

Kod nie ma otwartych dziur funkcjonalnych, a UI zostało w końcu **przeklikane
w przeglądarce na desktopie** (sesja szósta) — cały obieg od ekranu startowego
do zakupów działa. Zostaje to, czego desktop nie sprawdzi.

1. **Test na telefonie** — `npm run dev -- --host`, wejście po LAN. Do sprawdzenia
   przede wszystkim **przełącznik tygodni w zakładce Plan na 375 px**: przyciski
   mają teraz dwa wiersze (numer + zakres dat) i są szersze niż przed zmianą.
   Uwaga: przez HTTP service worker się nie zarejestruje, więc tryb offline
   i instalacja PWA wymagają HTTPS (tunel albo hosting).
2. **Rozbudowa bazy** — produkty 31 → 150–250, przepisy 18 → 60–80. Praca odtwórcza,
   ale to ona decyduje, czy aplikacja da się używać dłużej niż dwa tygodnie.
3. **Materiały wizualne do ćwiczeń** — wybór licencji: free-exercise-db (domena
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
- [x] **Baza: 150 przepisów z arkusza trenera** (sesja dziewiąta). Baza produktów
      usunięta — makro pochodzi z arkusza. Cel 60–80 przepisów przekroczony
      dwukrotnie; ograniczeniem jest teraz nie liczba pozycji, a ich kaloryczność
      (patrz „sufit bazy przepisów").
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
| 2026-07-29 | Tydzień od soboty, nie od poniedziałku | sobota to dzień pomiarów i zakupów; tydzień ISO rozcinałby listę zakupów na pół |
| 2026-07-29 | Plan na 2 tygodnie, nie 12 | dalsze tygodnie i tak wynikały z logu — były wydrukiem założeń, nie planem |
| 2026-07-29 | Rytm bloków liczony z kalendarza, nie z pozycji w poprzednim planie | przy 2-tygodniowych planach stara wersja nie dawała deloadu nigdy |
| 2026-07-29 | Brak punktu wyjścia w cardio = odmowa generowania | plan z presetu wygląda wiarygodnie i dotyczy kogoś innego |
| 2026-07-29 | Tempo biegu z logu nigdy poniżej deklarowanego | bieg spokojny jest o 30 s/km wolniejszy — inaczej baza dryfuje w dół co odnowienie |
| 2026-07-29 | Cel kaloryczny z masy odniesienia, nie z trendu | jadłospis i lista zakupów nie mogą się ruszać po każdym wejściu na wagę |
| 2026-07-29 | Adaptacyjny TDEE tylko informacyjnie | cenna informacja, ale nie wolno jej przestawiać celu za plecami użytkowniczki |
| 2026-07-29 | Obwody w osobnej tabeli, nie w `weightEntries` | waga codziennie, obwody raz w tygodniu; wspólna tabela to puste kolumny i zepsuty wykres masy |
| 2026-07-29 | Jedna miara obwodu na wykresie, wybierana zakładką | paleta ma 3 sloty przy 5 miarach, a talia i ramię nie mieszczą się na jednej osi |
| 2026-07-29 | Trzy posiłki, bez śniadania | śniadanie nie było jedzone — planowanie go dawało ¼ jadłospisu do wyrzucenia i zawyżoną listę zakupów |
| 2026-07-29 | Słodka przekąska jako rezerwa 100 kcal, nie propozycja z katalogu | solver nie ma jak zaproponować „czegoś słodkiego" z bazy obiadowej; wyszedłby jogurt w miejscu batonika |
| 2026-07-29 | Rezerwa przekąski nie zabiera białka | białko jest najtrudniejsze do trafienia i najważniejsze dla kompozycji ciała |
| 2026-07-29 | Preferencje żywieniowe w katalogu, nie w profilu | wykluczenia w profilu dotyczą tylko NOWYCH profili; te reguły miały działać od zaraz |
| 2026-07-29 | Lista zakupów bez zaokrąglania do opakowań | ile trzeba kupić zależy od sklepu i zapasów w domu — tego aplikacja nie wie |
| 2026-07-29 | Waga i obwody pytane tylko w sobotę | siedem ważeń w tygodniu nie mówi więcej niż jedno, a każde kusi do wniosków z szumu ±1,5 kg |
| 2026-07-29 | Ziarno losowania ćwiczeń z profilu, nie z daty startu | rotacja ćwiczeń co dwa tygodnie uniemożliwia ocenę postępu |
| 2026-07-29 | Usuwanie tygodnia nie rusza sesji z logiem | trening, który się odbył, nie przestaje być faktem, gdy reszta tygodnia wypada |
| 2026-07-29 | Agregacje usuniętych wykresów zostają w domenie | dane są w bazie i CSV; przywrócenie wykresu to dodanie karty, nie warstwy liczącej |
| 2026-07-29 | Stałe dni treningowe jako domyślny argument, nie pole profilu | pole profilu dotyczyłoby tylko nowych profili i wymagało migracji; reguła ma działać od zaraz, a domena zostaje generyczna |
| 2026-07-29 | Stały układ tygodnia obowiązuje tylko, gdy profil go uniesie | plan z basenem dla kogoś bez basenu byłby planem do wyrzucenia; algorytm z dostępnych dni zostaje dla reszty |
| 2026-07-29 | Kolejne tygodnie DOPISYWANE do planu, nie nowy plan | ciągła numeracja tygodni to warunek działania progresji i przełącznika tygodni; archiwizacja podmieniałaby te same dwa tygodnie |
| 2026-07-29 | Nowy plan tylko przy dziurze w kalendarzu | dopisanie tygodni w przeszłość dałoby sesje, których nikt nie zrobi, i rozjechałoby numerację z datami |
| 2026-07-29 | Aktualizacja tygodnia zamiast usuwania tygodnia | usuwanie dotyczyło sytuacji rzadkiej; częsta jest odwrotna — tydzień jest, ale jego liczby nie znają zapisanych treningów |
| 2026-07-29 | Aktualizacja pomija sesje z logiem | przepisanie planu pod zapisanym treningiem zmienia to, względem czego został oceniony |
| 2026-07-29 | Zakaz kasz odwrócony: dozwolony tylko pęczak po tagu | lista nazw zawsze będzie niepełna, a nowa kasza w bazie ma być zabroniona domyślnie |
| 2026-07-29 | Przepisy z gryczaną usunięte, bez zamienników z pęczakiem | decyzja użytkowniczki; koszt (bramka diety przy 2600–3000 kcal) zapisany w testach, nie zamieciony |
| 2026-07-29 | Zamienniki jako pełna lista z kategorią, nie top 5 | ranking mówi „co trafia w makra", a wybór posiłku wynika często z czegoś, o czym solver nie wie |
| 2026-07-29 | Kategoria dania z tagów PRODUKTÓW, nie przepisu | tagi przepisu opisują porę dnia i właściwości; nowy przepis ma dostać kategorię bez dopisywania danych |
| 2026-07-30 | Arkusze trenera jako źródło prawdy, pliki TS generowane | ręczna edycja wygenerowanego katalogu rozjechałaby się z arkuszem przy pierwszej poprawce |
| 2026-07-30 | Makro z arkusza, baza produktów usunięta | arkusz nie podaje wartości na 100 g; policzenie makra z zewnętrznych danych dałoby dwie różne prawdy o tym samym posiłku |
| 2026-07-30 | Importer przerywa pracę na nieznanym zapisie | cicha interpretacja „jakoś to będzie" zapisałaby do bazy liczby, których nikt nie zatwierdził |
| 2026-07-30 | Alergeny i styl diety wyliczane z nazw składników | arkusz ich nie deklaruje; kierunek błędu wybrany tak, by wątpliwy przepis został wszystkożerny |
| 2026-07-30 | Generator sesji siłowych usunięty | plan trenera zawiera dobór, kolejność, tempo i przerwy — dwa źródła prawdy o dzisiejszym treningu to jedno za dużo |
| 2026-07-30 | Deload zmienia tylko serie i ciężar | powtórzenia i tempo to zapis trenera, nie parametr do przeliczenia |
| 2026-07-30 | Podmiana wariantu zapisuje się w planie | log wskazuje na `exerciseId`; bez podmiany progresja liczyłaby ciężar dla ćwiczenia, którego nie było |
| 2026-07-30 | Dział sklepu po NAJDŁUŻSZYM trafieniu słowa | „ser" łapało „seler", a „mus" „musztardę" |
| 2026-07-30 | Sufit bazy pokazywany w UI, nie obchodzony | poszerzenie skalowania zmieniłoby porcje trenera, a milczenie dawało „plan wykonany" przy 170 kcal deficytu |
| 2026-07-30 | Przyprawy poza listą zakupów, czosnek zostaje | dwadzieścia parę pozycji „do smaku" było szumem; czosnek jest składnikiem, nie doprawieniem |
| 2026-07-30 | Sekcja „zapas" usunięta, brak gramatury nie chowa pozycji | przy zakupach liczy się półka w sklepie, nie to, czy przepis podał gramaturę |
| 2026-07-30 | Obiad na dwa dni wiązany przez `prepStyle` | pole po zmianie katalogu nie robiło nic; teraz znaczy dokładnie „gotuję raz na dwa dni" |
| 2026-07-30 | Dzień pary gotowania liczony z POZYCJI W TYGODNIU | porównanie przepisu z wczorajszym mówiło „odgrzej" w dniu gotowania, gdy solver powtórzył danie w dwóch parach |
| 2026-07-30 | Filtr przypraw po całych słowach | fragment „bazyli" wyrzucał „Pesto zielone bazyliowe" — słoik do kupienia |
| 2026-07-30 | Linki wideo w pliku kuratorowanym, nie w generowanym | ponowny import z arkusza skasowałby materiały wpisane ręcznie |
| 2026-07-30 | Przycisk wideo ma wyjście awaryjne (wyszukiwanie) | 30 zapisanych na stałe identyfikatorów YouTube zgnije; przycisk nie ma prawa prowadzić w pustkę |
| 2026-07-30 | Brak materiału → „Szukaj wideo", nie podstawienie podobnego | wznosy bokiem to nie Y-Raise, a przy tym ćwiczeniu liczy się kąt ramion |
| 2026-07-30 | Przypomnienia przez plik `.ics`, nie przez powiadomienia PWA | bez serwera aplikacja nie obudzi się w sobotę o 9:00; kalendarz telefonu robi to niezawodnie |
| 2026-07-30 | Jedno wydarzenie z `RRULE` zamiast 12 wpisów | jedna pozycja do skasowania w kalendarzu zamiast dwunastu |
| 2026-07-30 | Ekran awaryjny nie odsyła do ukrytej karty kopii | instrukcja prowadząca w miejsce, którego nie ma, jest gorsza niż brak instrukcji |
| 2026-07-30 | Eksport CSV mówi po polsku w każdej kolumnie | „Posiłek: other" w arkuszu to przeciek implementacji, a nie informacja |
| 2026-07-30 | Okno historii diety to ±4 tygodnie, nie jeden | tydzień 3 nie widział tygodnia 1: osiem obiadów na miesiąc, dwa tygodnie w kółko |
| 2026-07-30 | Ponowne generowanie wyklucza to, co w tygodniu już stoi | bez tego drugie kliknięcie dawało identyczny jadłospis, bo ziarno nie zmienia wyniku solvera |
| 2026-07-30 | Reguła obniżki deloadu w JEDNYM miejscu (`deloadWeight`) | żyła tylko w budowaniu sesji, więc progresja i aktualizacja z historii kasowały deload |
| 2026-07-30 | Obniżka deloadu zaokrągla W DÓŁ | do najbliższego kroku wracała na ciężar akumulacji: deload lżejszy o zero kilogramów |
| 2026-07-30 | W deloadzie nie dokładamy powtórzeń przy masie własnej | to ten sam błąd co dokładanie kilogramów, tylko w innej jednostce |
| 2026-07-30 | Wszystkie kolumny CSV po polsku | nagłówki były polskie, a wartości surowymi kluczami z kodu (`lunch`, `done`, `other`) |
| 2026-07-30 | `react-router-dom` → `react-router@8` | łatka podatności jest tylko w 8.x, a `react-router-dom` skończył się na 7.x |
| 2026-07-30 | Granica błędu na zewnątrz routera | biały ekran w aplikacji local-first wygląda jak utrata danych, nie jak błąd jednego ekranu |
| 2026-07-30 | Osobny slot `other` na wpisy poza planem | drugi wpis dnia był niewidoczny, choć odejmował kalorie — bilans bez pozycji do wytłumaczenia |
| 2026-07-30 | Każdy nieudany zapis mówi, że się nie udał | `try/finally` bez `catch` sprawiał, że nieudany zapis treningu wyglądał jak zapisany |
| 2026-07-30 | „Usuń" tylko przy posiłku niezjedzonym | log jest nienaruszalny: skasowany plan zostawiłby kalorie bez pozycji, przy której je widać |
| 2026-07-30 | Lista zakupów przebudowuje się sama, ale tylko gdy istnieje | ma odpowiadać jadłospisowi bez proszenia; tworzenie jej przy okazji edycji byłoby zrobieniem czegoś, o co nikt nie prosił |
| 2026-07-30 | Pusty slot dostaje kartę z „Wstaw z bazy" | bez drogi powrotnej usunięcie posiłku byłoby nieodwracalne inaczej niż przez regenerację całego tygodnia |
| 2026-07-30 | Wpis własny stoi w swoim slocie, nie w „Poza planem" | wpis po usunięciu obiadu jest obiadem i jego miejsce jest w miejscu obiadu |
| 2026-07-30 | Ujednolicanie nazw składników TABELĄ, nie regułą morfologiczną | „ryż ugotowany" waży trzy razy tyle co suchy, „łosoś wędzony" to inna półka — reguła scalałaby to po cichu |
| 2026-07-30 | Test porównuje tabelę synonimów z arkuszem | wariant z literówką nie rzuca wyjątku, tylko nic nie scala; złapał martwy wpis od razu |
| 2026-07-30 | Czosnek bez gramatury wypada, inne „do smaku" zostają | „Czosnek — do smaku" nie mówi nic nowego; pęczek kopru już tak |
| 2026-07-30 | Tożsamość pozycji zakupowej = nazwa + jednostka | czosnek stoi w gramach i w ząbkach: jeden klucz odhaczał obie i zostawiał ducha w DOM |
| 2026-07-30 | Różnorodność diety przez TWARDE wykluczenia, nie karę w koszcie | kara ginęła w koszcie makro: 14 dni jadłospisu to były 2 dni na przemian |
| 2026-07-30 | Drabinka pięciu prób na dzień, pierwsza w tolerancji wygrywa | bramką projektu są makra; powtórzony przepis to nuda, dzień poza makrami to błąd |
| 2026-07-30 | Kara `avoided` 0,4 → 2,0 | musi przeważać różnice wewnątrz tolerancji, inaczej nie robi nic |
| 2026-07-30 | Prefill serii zależy od LISTY ĆWICZEŃ, nie od `id` sesji | podmiana wariantu zmienia plan tej samej sesji: brak wierszy i log dla ćwiczenia, którego nie było |
| 2026-07-30 | Czas zmiennoprzecinkowy w `.ics`, bez strefy | „sobota 9:00" ma znaczyć dziewiątą lokalnie także po zmianie czasu i po wyjeździe |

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

- **Sufit kaloryczny bazy przepisów** — trzy posiłki z arkusza dają 1080–1225 kcal,
  a ze skalowaniem +20% najwyżej ~1470 kcal. Przy celu wyższym niż ~1620 kcal
  dziennie jadłospis wychodzi pod celem i traci różnorodność (patrz tabela w opisie
  sesji dziewiątej). Rozwiązanie jest w arkuszu — cięższe pozycje — albo w ręcznym
  celu kalorycznym.
- **Ścieżka roślinna w arkuszu jest cienka** — 8 przepisów wegańskich, z tego jedna
  kolacja. Dieta wegańska nie dobija do białka (~40% pod celem).
- **Alergeny są WYLICZANE z nazw składników**, nie kuratorowane. Filtr wygody,
  nie gwarancja medyczna — arkusz nie deklaruje alergenów.
- **Ścieżka wegańska z wykluczeniem glutenu i soi nie ma rozwiązania** — solver
  poprawnie zwraca `null` i UI to komunikuje.
- **UI nie było uruchomione na TELEFONIE.** Desktopowa przeglądarka jest już
  odhaczona (sesja szósta), a 74 testy renderowania montują prawdziwy `App`
  na podstawionym IndexedDB. To razem wyłapuje błędy hooków, brakujące propsy,
  wyjątki w renderze i treść ekranów — **nie wyłapuje** układu na 375 px,
  zachowania gestów, działania service workera ani tego, czy pobieranie plików
  faktycznie startuje (`downloadText` dotyka DOM i nie jest testowany).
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
- **Materiały wideo są dobrane po TYTULE, nie ocenione merytorycznie** — nikt nie
  przejrzał ich klatka po klatce, a filmy na YouTube można usunąć. Wyjście awaryjne
  (wyszukiwanie) jest wbudowane, ale wymiana na materiały trenera byłaby lepsza:
  wystarczy, że uzupełni kolumnę w arkuszu. Nigdy nie generować obrazków AI —
  błędna technika to ryzyko kontuzji.
- **Przypomnienie w kalendarzu to jednorazowy eksport, nie synchronizacja** —
  zmiana godziny albo liczby tygodni w aplikacji nie zmieni już zaimportowanej
  serii. Trzeba pobrać plik ponownie (nadpisze starą serię przez `UID`).
- **Brak historii wersji planu w UI** — archiwalne plany są w bazie, ale nie ma
  ekranu do ich przeglądania.
- **npm blokuje skrypty postinstall esbuilda** — działa przez `optionalDependencies`;
  gdyby przestało: `npm approve-scripts esbuild`.
