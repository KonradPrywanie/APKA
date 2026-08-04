# FitPlanner

Osobisty trener i dietetyk jako PWA. Działa offline, dane trzyma lokalnie w IndexedDB.

- **Plan implementacji:** [PLAN.md](PLAN.md)
- **Stan realizacji:** [PROGRESS.md](PROGRESS.md)

## Dane: przepisy i treningi pochodzą z arkuszy

Źródłem prawdy są dwa pliki w `data-source/`:

| Plik | Co zawiera |
|---|---|
| `Przepisy_Dieta_1600_kcal_V3.xlsx` | 150 przepisów (50 obiadów, 50 posiłków po pracy, 50 kolacji) ze składnikami, przyprawami, instrukcją i makrem |
| `Plan_Treningowy_FBW_Holistyczny_v5.xlsx` | Trening A i B (po 5 ćwiczeń z dwiema alternatywami), rozgrzewka, legenda tempa |

```bash
python scripts/import/import_workbooks.py
```

Generuje `src/data/recipes.ts` i `src/data/workouts.ts` — **plików generowanych
nie edytuje się ręcznie**. Zmiana danych = poprawka w arkuszu i ponowny import.
Importer przerywa pracę na nieznanym zapisie ilości, braku wzorca ruchowego albo
innej liczbie przepisów niż 150; wymaga `openpyxl`.

## Wymagania

Node.js 20+ (LTS). Sprawdź: `node --version`.

## Uruchomienie

```bash
npm install
npm run dev
```

## Testy

Testowana jest wyłącznie warstwa `src/domain/` — czysty TypeScript bez React i bez Dexie.
To jedyne miejsce, gdzie błąd byłby cichy: kalkulacja kalorii i makro nie rzuci wyjątku,
tylko po cichu poda złą liczbę.

```bash
npm test
```

## Struktura

```
src/
├── domain/     # czysty TS — zero importów React i Dexie, w pełni testowalny
│   ├── calc/   # BMI, BMR, TDEE, adaptacyjny TDEE, trend masy, makro
│   ├── diet/   # solver, skalowanie porcji, wykluczenia, wyliczanie alergenów
│   ├── dates.ts
│   └── types.ts
├── db/         # Dexie: schemat, migracje, repozytoria
├── data/       # GENEROWANE z arkuszy: przepisy, treningi + preset profilu
├── features/   # UI per funkcja
├── components/ # primitives UI
├── app/        # shell i routing
└── lib/        # etykiety, utils
```

## Zasady, które trzymają projekt w kupie

1. **`domain/` nie importuje niczego z `db/`, `features/` ani `react`.**
   Naruszenie tej zasady kończy testowalność silników.
2. **Plan jest mutowalny, log jest append-only.**
   Historia, statystyki i progresja czytają wyłącznie z logu. Regeneracja planu
   nigdy nie rusza logu.
3. **Dane użytkownika usuwamy tylko miękko** (`deletedAt`), klucze główne to UUID.
   Bez tego późniejsza synchronizacja jest przepisaniem warstwy danych.
4. **Granice bezpieczeństwa żyją w `domain/calc`, nie w UI.**
   Podłogi kaloryczne i limit deficytu obowiązują też przy ręcznym nadpisaniu.
5. **Zmiana schematu bazy = nowy blok `.version(n).stores(...)`.**
   Nigdy nie edytujemy wersji już wydanej — użytkownicy mają ją w przeglądarce.
6. **Tydzień zaczyna się w SOBOTĘ** (`WEEK_START_DAY` w `domain/dates.ts`).
   Ten sam podział ma plan treningowy, jadłospis, lista zakupów i agregacje
   statystyk — dwie definicje tygodnia obok siebie rozjechałyby zakupy z planem.
   Do liczenia służą `startOfWeek` i `weekOrderIndex`, nigdy `dayOfWeek - 1`.
7. **Wyliczenia stoją na masie odniesienia z profilu, nie na ostatnim ważeniu.**
   Codzienne pomiary zasilają trend i wykresy. Gdyby zmieniały cel kaloryczny,
   jadłospis i lista zakupów ruszałyby się po każdym wejściu na wagę.
8. **Plan powstaje na dwa tygodnie i tylko z danych, które istnieją.** Bez punktu
   wyjścia w cardio (dystans i tempo biegu, długości basenu) plan się NIE tworzy —
   liczby z presetu wyglądają wiarygodnie i dotyczą kogoś innego.
9. **Lista zakupów nie zawiera przypraw** — te są w karcie posiłku, przy instrukcji
   (`isSeasoning` w `domain/shopping/aggregate.ts`). Składniki bez gramatury
   zostają na liście z adnotacją „do smaku" — osobnej sekcji „zapas" nie ma.
   Wyjątek w drugą stronę: **czosnek „do smaku" wypada** (czternaście przepisów,
   pozycja bez treści), a czosnek zważony w ząbkach zostaje, w warzywach.
10. **Nazwy składników ujednolica TABELA, nie reguła** (`domain/shopping/canonical.ts`).
    „Oliwa" i „Oliwa z oliwek", „Ziemniak" i „Ziemniaki", „Jajko" i „Jajko
    ugotowane" to jedna pozycja. Obcięcie końcówek scaliłoby po cichu rzeczy,
    które są różne: ryż suchy z ugotowanym (waga ×2,5), łososia świeżego
    z wędzonym, ogórka świeżego z kiszonym. Nazwa spoza tabeli zostaje sobą,
    a test porównuje tabelę z arkuszem — wariant z literówką nic nie scala
    i nie krzyczy.
11. **Tożsamość pozycji zakupowej to nazwa I JEDNOSTKA** (`shoppingItemKey`).
    Ten sam składnik potrafi stać na liście dwa razy w różnych jednostkach;
    klucz z samej nazwy odhaczał obie pozycje naraz.
12. **Zmiana jadłospisu przebudowuje listę zakupów SAMA**
    (`shoppingRepo.rebuildIfExists`, wołane po usunięciu, podmianie i wstawieniu
    posiłku). Lista jest materializowana, bo odhaczenia muszą przeżyć zamknięcie
    aplikacji — więc ktoś musi ją odświeżyć. Tylko gdy już istnieje: budowanie
    jej przy okazji edycji dnia byłoby zrobieniem czegoś, o co nikt nie prosił.
13. **Posiłku ZJEDZONEGO nie da się usunąć z planu** (`dietRepo.removeMeal`).
    Log jest nienaruszalny i wlicza się do bilansu dnia, więc skasowanie planu
    zostawiłoby kalorie bez pozycji, przy której je widać. Najpierw „Cofnij",
    potem „Usuń" — pilnuje tego repozytorium, nie tylko interfejs.
14. **Żaden przepis nie wraca przez MIESIĄC** — twardo, przez wykluczenie
    z listy opcji (`excludeRecipeIds`) w obrębie tygodnia, a `dietRepo` dokłada
    okno ±`DIET_HISTORY_WEEKS` w OBIE strony (`recentRecipeIds`) plus to, co
    w generowanym tygodniu już stoi. Samo „nie w tym tygodniu" nie wystarczyło:
    tydzień 3 nie widział tygodnia 1 i wracał do jego optimum, więc miesiąc
    wychodził jako dwa tygodnie na przemian — osiem obiadów na 28 dni. Bez
    wykluczenia bieżącej zawartości ponowne kliknięcie „wygeneruj" zwracało
    z kolei ten sam jadłospis. Miękka kara w funkcji kosztu tego
    NIE załatwia: solver co dzień rozwiązuje to samo zadanie, więc bez zakazu
    wybiera to samo minimum — czternaście dni wychodziło jako dwa dni na
    przemian. Każdy dzień ma drabinkę pięciu prób, od „nic się nie powtarza" do
    „makra ponad wszystko", i wygrywa PIERWSZA w tolerancji: bramką są makra,
    nie różnorodność.
15. **Obiad powtarza się przez dwa kolejne dni** przy `cooking.prepStyle: 'batch'`
    (`solveWeek({ lunchBatchDays })`): ugotowane raz, zjedzone dwa razy. Pary liczą
    się od początku tygodnia (sob–nd, pon–wt, śr–czw), a powtarza się OBIAD, nie dzień —
    posiłek po pracy i kolacja dopasowują się do reszty budżetu.
16. **Dzień to trzy posiłki plus przekąska:** obiad, posiłek po pracy, słodka
   przekąska, kolacja. Solver układa TRZY (`MEAL_SLOTS`), a przekąska ma odłożoną
   rezerwę 150 kcal (`domain/diet/sweetSnack.ts`) i jest wpisywana ręcznie.
   Rezerwę odejmuje `dietRepo`, w jednym miejscu — ekrany podają pełny cel dzienny.
   **Makro posiłku pochodzi z arkusza**, nie z sumowania składników: przepis podaje
   gotowe wartości dla podanych gramatur, a druga metoda liczenia dałaby dwie różne
   prawdy o tym samym obiedzie. Skalowanie porcji mnoży makro i gramatury tym samym
   współczynnikiem, najwyżej ±20%.
17. **Preferencje żywieniowe (kalafior, kasze, ziemniaki) żyją w `lib/catalog.ts`,
    nie w profilu.** Wykluczenia w profilu dotyczą tylko nowo zakładanych profili;
    reguły katalogu obowiązują natychmiast, także dla profilu już zapisanego.
    Z kasz dozwolony jest wyłącznie **pęczak** — i to zakaz odwrócony: składnik
    ze słowem „kasza" w nazwie przechodzi tylko wtedy, gdy jest pęczakiem.
18. **Dni treningowe są PODANE, nie wyliczone** (`FIXED_WEEK_LAYOUT` w
    `domain/training/schedule.ts`): poniedziałek bieg, wtorek i czwartek siłownia,
    sobota basen. Układ jest domyślnym argumentem `weeklySchedule` — tym samym
    tytułem, co reguły katalogu diety — i obowiązuje tylko, gdy profil go uniesie.
    `weeklySchedule(profile, null)` wraca do rozstawiania sesji z dostępnych dni.
19. **„Dopisz kolejne 2 tygodnie" dopisuje do planu, nie tworzy nowego**
    (`planRepo.extendOrGenerate`). Numeracja tygodni musi być ciągła — na niej
    stoi progresja z logu i przełącznik tygodni.
20. **Dni siłowe to GOTOWE treningi z arkusza** (Trening A we wtorek, B w czwartek).
    Aplikacja nie dobiera ćwiczeń — odpowiada za kalendarz, ciężary z logu
    i podmianę na alternatywę. W zapisie trenera zmienia dokładnie dwie rzeczy,
    obie tylko w deloadzie: jedną serię mniej i 10% mniej ciężaru.
21. **Obniżkę deloadu liczy JEDNA funkcja** (`deloadWeight` w
    `domain/training/progression.ts`) i przechodzą przez nią wszystkie trzy drogi
    ustawiania obciążenia: budowanie sesji z arkusza, progresja z logu
    i aktualizacja tygodnia z historii. Gdy reguła żyła tylko w pierwszej z nich,
    dwie pozostałe wpisywały do deloadu pełny (a po progresji nawet wyższy)
    ciężar — „tydzień lżejszy" wychodził cięższy od poprzedniego. Obniżka
    zaokrągla W DÓŁ, bo do najbliższego kroku wracała na ciężar akumulacji.
22. **Instruktaże wideo są w `data/exerciseVideos.ts`** — pliku kuratorowanym
    ręcznie, poza generowanym `workouts.ts`, żeby ponowny import nie skasował
    linków. `exerciseVideo` bierze najpierw materiał z arkusza (gdy trener
    uzupełni kolumnę), potem kuratorowany, a na końcu ZAWSZE ma wyjście awaryjne:
    wyszukiwanie w YouTube po nazwie ćwiczenia. Przycisk nie ma prawa prowadzić
    w pustkę, także gdy konkretny film zniknie.
23. **Przypomnienia idą przez kalendarz telefonu, nie przez powiadomienia**
    (`domain/calendar/ics.ts`): PWA bez serwera nie obudzi się w sobotę o 9:00.
    Aplikacja generuje plik `.ics` — jedno wydarzenie z `RRULE` na 12 tygodni,
    czas zmiennoprzecinkowy (bez strefy), `UID` zależny od daty startu, żeby
    ponowny import nadpisywał serię, a nie dublował.
24. **Alergeny i styl diety są WYLICZANE z nazw składników** (`domain/diet/derive.ts`),
    bo arkusz ich nie deklaruje. To filtr wygody, nie gwarancja medyczna — i tak
    jest opisany w interfejsie. Przy stylu diety wymagamy dowodu roślinności:
    wątpliwy przepis zostaje wszystkożerny.

25. **Każdy nieudany zapis musi to POWIEDZIEĆ.** `try/finally` bez `catch`
    zamienia awarię w ciszę, a cisza w tej aplikacji wygląda jak sukces —
    użytkowniczka wychodzi z siłowni przekonana, że trening jest w historii.
    Wzór: lokalny `error` w stanie + `Callout tone="warn"` przy przycisku.
26. **Granica błędu (`app/ErrorBoundary.tsx`) jest częścią umowy z użytkownikiem.**
    Dane są tylko w przeglądarce, więc biały ekran czyta się jak ich utrata.
    Ekran awaryjny mówi wprost, że dane są całe, pokazuje treść błędu i daje
    wyjście.

## Świadome ograniczenia PWA

- **Powiadomienia z harmonogramem są niewykonalne bez serwera.** `Notification Triggers API`
  nie weszło do przeglądarek, a Web Push wymaga serwera z kluczami VAPID. Dlatego etap
  powiadomień wypadł z v1.
- **Local-first = zgubiony telefon to utrata historii.** Eksport/import bazy do JSON
  (Faza 7) jest jedynym realnym zabezpieczeniem, nie funkcją opcjonalną.
- **Brak Apple Health / Google Fit** — to API tylko dla aplikacji natywnych.
