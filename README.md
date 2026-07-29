# FitPlanner

Osobisty trener i dietetyk jako PWA. Działa offline, dane trzyma lokalnie w IndexedDB.

- **Plan implementacji:** [PLAN.md](PLAN.md)
- **Stan realizacji:** [PROGRESS.md](PROGRESS.md)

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
│   ├── dates.ts
│   └── types.ts
├── db/         # Dexie: schemat, migracje, repozytoria
├── data/       # produkty, przepisy, ćwiczenia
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
9. **Dzień to trzy posiłki plus przekąska:** obiad, posiłek po pracy, słodka
   przekąska, kolacja. Solver układa TRZY (`MEAL_SLOTS`), a przekąska ma odłożoną
   rezerwę 100 kcal (`domain/diet/sweetSnack.ts`) i jest wpisywana ręcznie.
   Rezerwę odejmuje `dietRepo`, w jednym miejscu — ekrany podają pełny cel dzienny.
10. **Preferencje żywieniowe (kalafior, kasze, ziemniaki) żyją w `lib/catalog.ts`,
    nie w profilu.** Wykluczenia w profilu dotyczą tylko nowo zakładanych profili;
    reguły katalogu obowiązują natychmiast, także dla profilu już zapisanego.

## Świadome ograniczenia PWA

- **Powiadomienia z harmonogramem są niewykonalne bez serwera.** `Notification Triggers API`
  nie weszło do przeglądarek, a Web Push wymaga serwera z kluczami VAPID. Dlatego etap
  powiadomień wypadł z v1.
- **Local-first = zgubiony telefon to utrata historii.** Eksport/import bazy do JSON
  (Faza 7) jest jedynym realnym zabezpieczeniem, nie funkcją opcjonalną.
- **Brak Apple Health / Google Fit** — to API tylko dla aplikacji natywnych.
