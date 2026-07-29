# -*- coding: utf-8 -*-
"""Import bazy przepisów i planu treningowego z arkuszy do plików TypeScript.

    python scripts/import/import_workbooks.py

Źródłem prawdy są arkusze w `data-source/` — pliki `src/data/recipes.ts`
i `src/data/workouts.ts` są GENEROWANE i nie należy ich edytować ręcznie.
Poprawka w arkuszu plus ponowne uruchomienie tego skryptu jest jedyną
przewidzianą drogą zmiany tych danych.

Skrypt jest ostentacyjnie surowy: każdy nieznany zapis ilości, brakujący
wzorzec ruchowy albo pusta komórka przerywa import wyjątkiem. Cicha
interpretacja „jakoś to będzie" dałaby jadłospis albo trening policzony
z wartości, których nikt nie zatwierdził.

Wymaga `openpyxl` (pip install openpyxl).
"""
from __future__ import annotations

import re
import sys
import unicodedata
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / 'data-source'
RECIPES_XLSX = SOURCE / 'Przepisy_Dieta_1600_kcal_V3.xlsx'
TRAINING_XLSX = SOURCE / 'Plan_Treningowy_FBW_Holistyczny_v5.xlsx'
RECIPES_TS = ROOT / 'src' / 'data' / 'recipes.ts'
WORKOUTS_TS = ROOT / 'src' / 'data' / 'workouts.ts'

# ─────────────────────────────────────────────────────────── narzędzia


class ImportError_(Exception):
    pass


def slug(text: str, limit: int = 40) -> str:
    ascii_text = unicodedata.normalize('NFKD', text.replace('ł', 'l').replace('Ł', 'L'))
    ascii_text = ascii_text.encode('ascii', 'ignore').decode('ascii').lower()
    out = re.sub(r'[^a-z0-9]+', '-', ascii_text).strip('-')
    return out[:limit].rstrip('-')


def ts(value) -> str:
    """Wartość jako literał TypeScriptu."""
    if value is None:
        return 'null'
    if isinstance(value, bool):
        return 'true' if value else 'false'
    if isinstance(value, (int, float)):
        return repr(round(value, 3) if isinstance(value, float) else value)
    text = str(value)
    escaped = text.replace('\\', '\\\\').replace("'", "\\'").replace('\n', '\\n')
    return "'" + escaped + "'"


def ts_list(values) -> str:
    return '[' + ', '.join(ts(v) for v in values) + ']'


def cells(sheet):
    return [
        ['' if c is None else str(c).strip() for c in row]
        for row in sheet.iter_rows(values_only=True)
    ]


def header_index(rows, first_column: str = 'Lp.') -> int:
    """Wiersz nagłówków szukany po treści, nie po numerze.

    Arkusze mają nad tabelą tytuł, podtytuł i pusty wiersz odstępu — sztywny
    indeks przestałby działać po dodaniu jednej linijki w nagłówku.
    """
    for index, row in enumerate(rows):
        if row and row[0] == first_column:
            return index
    raise ImportError_(f'Nie znalazłem wiersza nagłówków (kolumna A = {first_column!r})')


# ──────────────────────────────────────────────────────────── przepisy

SLOT_BY_CATEGORY = {
    'Obiad': 'lunch',
    'Posiłek po pracy': 'afternoon',
    'Kolacja': 'dinner',
}

AMOUNT_PATTERNS = [
    # „150g", „30 g" — gramy wygrywają zawsze, także gdy stoją za sztukami
    # („2 duże szt 150g" to 150 g, nie dwie sztuki po 150 g).
    (re.compile(r'(?:^|\s)(\d+(?:[.,]\d+)?)\s*g\.?$'), 'g'),
    (re.compile(r'^(\d+(?:[.,]\d+)?)\s*ml\.?$'), 'ml'),
    (re.compile(r'^1/2\s*szt\.?$'), 'half'),
    (re.compile(r'^(\d+(?:[.,]\d+)?)\s*szt\.?$'), 'piece'),
    (re.compile(r'^(\d+(?:[.,]\d+)?)\s*(?:ząbki|ząbek|ząbka)$'), 'piece'),
]


def parse_amount(quantity: str):
    """„150g" → (150, 'g'). Zwraca (amount, unit) albo rzuca wyjątkiem."""
    q = quantity.strip()
    for pattern, kind in AMOUNT_PATTERNS:
        match = pattern.search(q)
        if not match:
            continue
        if kind == 'half':
            return 0.5, 'piece'
        value = float(match.group(1).replace(',', '.'))
        return (int(value) if value.is_integer() else value), ('g' if kind == 'g' else kind)
    raise ImportError_(f'Nieznany zapis ilości: {quantity!r}')


INGREDIENT = re.compile(r'^(.*?)\s*\(([^()]*)\)\s*$')


def parse_ingredients(text: str):
    out = []
    for part in [p.strip() for p in text.split(',') if p.strip()]:
        match = INGREDIENT.match(part)
        if not match:
            # Składnik bez ilości — czosnek, erytrytol, sok z cytryny.
            out.append({'name': part, 'amount': None, 'unit': 'g', 'label': ''})
            continue
        name = match.group(1).strip()
        amount, unit = parse_amount(match.group(2))
        out.append({'name': name, 'amount': amount, 'unit': unit, 'label': match.group(2).strip()})
    if not out:
        raise ImportError_(f'Przepis bez składników: {text!r}')
    return out


STEP_PREFIX = re.compile(r'^\d+\.\s*')
PREP = re.compile(r'^(\d+)\s*min\.?\s*(?:\((.+)\))?$')


def parse_prep(text: str):
    match = PREP.match(text.strip())
    if not match:
        raise ImportError_(f'Nieznany zapis czasu: {text!r}')
    return int(match.group(1)), (match.group(2) or None)


def number(text: str, label: str) -> float:
    try:
        return float(str(text).replace(',', '.'))
    except ValueError as cause:
        raise ImportError_(f'{label}: {text!r} nie jest liczbą') from cause


def read_recipes():
    sheet = openpyxl.load_workbook(RECIPES_XLSX, data_only=True)['Wszystkie Przepisy']
    rows = cells(sheet)
    head = header_index(rows)
    expected = ['Lp.', 'Kategoria', 'Nazwa Przepisu', 'Składniki i Gramatura']
    if rows[head][:4] != expected:
        raise ImportError_(f'Nieoczekiwane nagłówki: {rows[head][:4]}')

    recipes = []
    seen_ids = set()
    for row in rows[head + 1 :]:
        if not row[0].strip():
            continue
        lp = int(number(row[0], 'Lp.'))
        category = row[1]
        if category not in SLOT_BY_CATEGORY:
            raise ImportError_(f'#{lp}: nieznana kategoria {category!r}')

        name = row[2]
        prep_minutes, prep_note = parse_prep(row[5])
        steps = [STEP_PREFIX.sub('', s.strip()) for s in row[6].split('\n') if s.strip()]
        if not steps:
            raise ImportError_(f'#{lp}: brak instrukcji')

        recipe_id = f'{SLOT_BY_CATEGORY[category][0]}{lp:03d}-{slug(name)}'
        if recipe_id in seen_ids:
            raise ImportError_(f'Zduplikowany identyfikator {recipe_id}')
        seen_ids.add(recipe_id)

        recipes.append(
            {
                'id': recipe_id,
                'name': name,
                'slot': SLOT_BY_CATEGORY[category],
                'ingredients': parse_ingredients(row[3]),
                'spices': [s.strip() for s in row[4].split(',') if s.strip()],
                'steps': steps,
                'prepMinutes': prep_minutes,
                'prepNote': prep_note,
                'macros': {
                    'kcal': int(number(row[7], f'#{lp} kcal')),
                    'proteinG': number(row[8], f'#{lp} białko'),
                    'fatG': number(row[9], f'#{lp} tłuszcz'),
                    'carbsG': number(row[10], f'#{lp} węglowodany'),
                },
            }
        )

    if len(recipes) != 150:
        raise ImportError_(f'Oczekiwano 150 przepisów, jest {len(recipes)}')
    return recipes


def write_recipes(recipes):
    lines = [
        "import type { Recipe } from '@/domain/types'",
        '',
        '/**',
        ' * PLIK GENEROWANY — nie edytuj ręcznie.',
        ' *',
        f' * Źródło: `data-source/{RECIPES_XLSX.name}`',
        ' * Generator: `scripts/import/import_workbooks.py`',
        ' *',
        ' * Baza 150 przepisów z arkusza użytkowniczki: 50 obiadów, 50 posiłków',
        ' * po pracy i 50 kolacji. Makro pochodzi Z ARKUSZA i jest wartością',
        ' * autorytatywną — nie liczymy go z bazy produktów, bo arkusz podaje',
        ' * gotowe wartości dla podanych gramatur, a druga metoda liczenia dałaby',
        ' * dwie różne prawdy o tym samym posiłku.',
        ' *',
        ' * `minScale`/`maxScale` (0,8–1,2) to jedyna swoboda solvera: skaluje',
        ' * porcje o najwyżej ±20%, żeby dzień trafiał w cel kaloryczny.',
        ' */',
        'export const RECIPES: Recipe[] = [',
    ]

    for r in recipes:
        lines.append('  {')
        lines.append(f"    id: {ts(r['id'])},")
        lines.append(f"    name: {ts(r['name'])},")
        lines.append(f"    slot: {ts(r['slot'])},")
        lines.append('    ingredients: [')
        for ing in r['ingredients']:
            parts = [
                f"name: {ts(ing['name'])}",
                f"amount: {ts(ing['amount'])}",
                f"unit: {ts(ing['unit'])}",
            ]
            if ing['label']:
                parts.append(f"label: {ts(ing['label'])}")
            lines.append('      { ' + ', '.join(parts) + ' },')
        lines.append('    ],')
        lines.append(f"    spices: {ts_list(r['spices'])},")
        lines.append('    steps: [')
        for step in r['steps']:
            lines.append(f'      {ts(step)},')
        lines.append('    ],')
        lines.append(f"    prepMinutes: {r['prepMinutes']},")
        if r['prepNote']:
            lines.append(f"    prepNote: {ts(r['prepNote'])},")
        m = r['macros']
        lines.append(
            '    macros: { '
            f"kcal: {m['kcal']}, proteinG: {m['proteinG']:g}, "
            f"fatG: {m['fatG']:g}, carbsG: {m['carbsG']:g} }},"
        )
        lines.append('    minScale: 0.8,')
        lines.append('    maxScale: 1.2,')
        lines.append('  },')

    lines += [
        ']',
        '',
        'export const RECIPES_BY_ID: ReadonlyMap<string, Recipe> = new Map(',
        '  RECIPES.map((r) => [r.id, r]),',
        ')',
        '',
    ]
    RECIPES_TS.write_text('\n'.join(lines), encoding='utf-8')
    return len(recipes)


# ──────────────────────────────────────────────────────────── trening

# Wzorzec ruchowy per ćwiczenie — jedyne dane, których arkusz nie zawiera,
# a które są potrzebne regułom progresji (`evaluateProgression`). Tabela jest
# jawna i pełna: brak wpisu przerywa import, żeby nowe ćwiczenie w arkuszu nie
# dostało po cichu wzorca domyślnego.
PATTERNS = {
    'Hip Thrust ze sztangą': 'hinge',
    'Glute Bridge z hantlem na ziemi': 'hinge',
    'Cable Pull-Through (Przyciąganie liny wyciągu zza nóg)': 'hinge',
    'Goblet Squat (Przysiad z hantlem)': 'squat',
    'Przysiad na suwnicy Smitha': 'squat',
    'Leg Press (Wypychanie ciężaru na suwnicy)': 'squat',
    'Ściąganie drążka wyciągu do klatki': 'verticalPull',
    'Podciąganie na maszynie z asystą (Gravitron)': 'verticalPull',
    'Ściąganie uchwytu neutralnego (V-Bar) do klatki': 'verticalPull',
    'Wyciskanie hantli na ławce skośnej (30°)': 'horizontalPush',
    'Pompki klasyczne z dłońmi na podwyższeniu': 'horizontalPush',
    'Wyciskanie na maszynie siedząc (Chest Press)': 'horizontalPush',
    'Pallof Press z gumą lub wyciągiem': 'core',
    'Side Plank (Deska bokiem) z unoszeniem bioder': 'core',
    'Deadbug (Martwy robak) z pauzą': 'core',
    'RDL – Rumuński Martwy Ciąg ze sztangą': 'hinge',
    'Martwy Ciąg Sumo z Kettlebell / Hantlem': 'hinge',
    'Uginanie nóg leżąc na maszynie (Leg Curl)': 'isolation',
    'Zakroki z hantlami w miejscu': 'squat',
    'Przysiad bułgarski (Bulgarian Split Squat)': 'squat',
    'Wejścia na skrzynię/step z hantlami (Step-Up)': 'squat',
    'Wiosłowanie hantlem jednorącz o ławkę': 'horizontalPull',
    'Wiosłowanie na wyciągu dolnym siedząc': 'horizontalPull',
    'Wiosłowanie na maszynie z oparciem o klatkę': 'horizontalPull',
    'Wyciskanie hantli nad głowę (OHP) w siadzie': 'verticalPush',
    'Landmine Press jednorącz w klęku jednonóż': 'verticalPush',
    'Unoszenie hantli bokiem (Lateral Raise)': 'isolation',
    'Face Pull z liną wyciągu górnego': 'isolation',
    'Reverse Flyes (Unoszenie hantli w opadzie tułowia)': 'isolation',
    'Y-Raise na ławce skośnej leżąc przodem': 'isolation',
}

SETS_REPS = re.compile(
    r'^(\d+)\s*(?:-\s*(\d+))?\s*x\s*(\d+)\s*(?:-\s*(\d+))?\s*(?:/\s*(stronę|nogę))?$'
)
REST = re.compile(r'^(\d+)(?:\s*-\s*(\d+))?\s*sek\.?$')
WEIGHT_RANGE = re.compile(r'(\d+(?:[.,]\d+)?)\s*-\s*(\d+(?:[.,]\d+)?)\s*kg')
WEIGHT_SINGLE = re.compile(r'(\d+(?:[.,]\d+)?)\s*kg')
BODYWEIGHT = re.compile(r'masa (?:ciała|własnego ciała|rąk)', re.IGNORECASE)


def parse_sets_reps(text: str):
    compact = re.sub(r'\s+', ' ', text.strip())
    match = SETS_REPS.match(compact)
    if not match:
        raise ImportError_(f'Nieznany zapis serii: {text!r}')
    sets = int(match.group(1))
    sets_max = int(match.group(2)) if match.group(2) else sets
    reps = int(match.group(3))
    reps_max = int(match.group(4)) if match.group(4) else reps
    return sets, sets_max, reps, reps_max, bool(match.group(5))


def parse_rest(text: str) -> int:
    match = REST.match(re.sub(r'\s+', ' ', text.strip()))
    if not match:
        raise ImportError_(f'Nieznany zapis odpoczynku: {text!r}')
    return int(match.group(1))


def parse_weight(text: str):
    """Ciężar startowy w kg albo None, gdy arkusz nie podaje liczby wprost.

    None dostają: masa własnego ciała, „Gryf + …" (nie znamy masy gryfu
    konkretnej suwnicy) oraz asysta maszyny — tam większa liczba znaczy
    ŁATWIEJ, więc wpisanie jej jako obciążenia odwróciłoby progresję.
    """
    raw = re.sub(r'\s+', ' ', text.strip())

    # „Gryf + 5-10 kg" i „Asysta ok. 30-35 kg" MAJĄ liczbę, ale nie jest ona
    # obciążeniem: masa gryfu zależy od suwnicy, a asysta odejmuje ciężar
    # (więcej = łatwiej), więc progresja liczona z niej działałaby wstecz.
    if raw.lower().startswith('gryf') or 'asysta' in raw.lower():
        return None

    # Liczba wygrywa nad „lub masa rąk": jeśli arkusz podaje kilogramy, to jest
    # ciężar startowy, a wariant bez obciążenia zostaje w etykiecie.
    match = WEIGHT_RANGE.search(raw) or WEIGHT_SINGLE.search(raw)
    if match:
        return float(match.group(1).replace(',', '.'))

    if BODYWEIGHT.search(raw):
        return None
    return None


def parse_tempo(text: str):
    parts = [p.strip() for p in text.split('\n') if p.strip()]
    if not parts:
        raise ImportError_('Puste tempo')
    code = parts[0]
    if not re.match(r'^\d{4}$', code):
        raise ImportError_(f'Nieznany zapis tempa: {text!r}')
    note = parts[1].strip('()') if len(parts) > 1 else None
    return code, note


def bullets(text: str):
    return [re.sub(r'^[•\-\s]+', '', line).strip() for line in text.split('\n') if line.strip()]


def read_workout(sheet, letter: str):
    rows = cells(sheet)
    # „PLAN TRENINGOWY: TRENING A (FBW A)" → „Trening A (FBW A)". Tytuł arkusza
    # jest nagłówkiem dokumentu, a w aplikacji stoi w nazwie sesji na liście dnia.
    title = re.sub(r'^PLAN TRENINGOWY:\s*', '', rows[0][0]).strip()
    title = re.sub(r'^TRENING ([AB])\b', lambda m: f'Trening {m.group(1)}', title)
    focus = rows[1][0]
    head = header_index(rows)
    if rows[head][2] != 'Nazwa Ćwiczenia':
        raise ImportError_(f'{letter}: nieoczekiwane nagłówki {rows[head][:3]}')

    slots = []
    for row in rows[head + 1 :]:
        variant_label = row[1].strip()
        if variant_label not in ('GŁÓWNE', 'ALTERNATYWA 1', 'ALTERNATYWA 2'):
            continue

        name = row[2]
        if name not in PATTERNS:
            raise ImportError_(f'{letter}: brak wzorca ruchowego dla {name!r} — dopisz do PATTERNS')

        sets, sets_max, reps, reps_max, per_side = parse_sets_reps(row[8])
        tempo_code, tempo_note = parse_tempo(row[6])
        variant = {'GŁÓWNE': 'main', 'ALTERNATYWA 1': 'alt1', 'ALTERNATYWA 2': 'alt2'}[variant_label]

        if variant == 'main':
            slots.append({'index': len(slots) + 1, 'main': None, 'alternatives': []})
        if not slots:
            raise ImportError_(f'{letter}: alternatywa przed ćwiczeniem głównym')

        exercise = {
            'id': f'{letter.lower()}{slots[-1]["index"]}'
            + ('' if variant == 'main' else f'-{variant}')
            + f'-{slug(name, 28)}',
            'name': name,
            'pattern': PATTERNS[name],
            'variant': variant,
            'muscles': row[3],
            'description': row[4],
            'cues': bullets(row[5]),
            'tempo': tempo_code,
            'tempoNote': tempo_note,
            'restSec': parse_rest(row[7]),
            'restLabel': re.sub(r'\s+', ' ', row[7].strip()),
            'sets': sets,
            'setsMax': sets_max,
            'reps': reps,
            'repsMax': reps_max,
            'perSide': per_side,
            'startWeightKg': parse_weight(row[9]),
            'startWeightLabel': re.sub(r'\s+', ' ', row[9].strip()),
        }

        if variant == 'main':
            slots[-1]['main'] = exercise
        else:
            slots[-1]['alternatives'].append(exercise)

    if len(slots) != 5:
        raise ImportError_(f'{letter}: oczekiwano 5 ćwiczeń głównych, jest {len(slots)}')
    for s in slots:
        if len(s['alternatives']) != 2:
            raise ImportError_(f'{letter}: ćwiczenie {s["index"]} ma {len(s["alternatives"])} alternatyw')

    return {'id': letter, 'name': title, 'focus': focus, 'slots': slots}


def read_warmup(sheet):
    rows = cells(sheet)
    start = next(i for i, r in enumerate(rows) if r[0].strip() == 'Krok') + 1
    steps = []
    for row in rows[start:]:
        if not re.match(r'^\d+$', row[0].strip()):
            break
        steps.append(
            {
                'step': int(row[0]),
                'element': row[1],
                'name': row[2],
                'description': row[3],
                'duration': re.sub(r'\s*\n\s*', ' ', row[4]).strip(),
                'purpose': row[5],
            }
        )
    if not steps:
        raise ImportError_('Nie znalazłem kroków rozgrzewki')

    legend = []
    for row in rows:
        match = re.match(r'^(\d)\.\s*Cyfra', row[0].strip())
        if match:
            legend.append({'digit': int(match.group(1)), 'meaning': row[1]})
    if len(legend) != 4:
        raise ImportError_(f'Legenda tempa ma {len(legend)} pozycji, oczekiwano 4')

    return steps, legend


def exercise_ts(ex, indent: str, prefix: str = ''):
    lines = [indent + prefix + '{']
    inner = indent + '  '
    lines.append(f"{inner}id: {ts(ex['id'])},")
    lines.append(f"{inner}name: {ts(ex['name'])},")
    lines.append(f"{inner}pattern: {ts(ex['pattern'])},")
    lines.append(f"{inner}variant: {ts(ex['variant'])},")
    lines.append(f"{inner}muscles: {ts(ex['muscles'])},")
    lines.append(f"{inner}description: {ts(ex['description'])},")
    lines.append(f'{inner}cues: [')
    for cue in ex['cues']:
        lines.append(f'{inner}  {ts(cue)},')
    lines.append(f'{inner}],')
    lines.append(f"{inner}tempo: {ts(ex['tempo'])},")
    if ex['tempoNote']:
        lines.append(f"{inner}tempoNote: {ts(ex['tempoNote'])},")
    lines.append(f"{inner}restSec: {ex['restSec']},")
    lines.append(f"{inner}restLabel: {ts(ex['restLabel'])},")
    lines.append(f"{inner}sets: {ex['sets']},")
    lines.append(f"{inner}setsMax: {ex['setsMax']},")
    lines.append(f"{inner}reps: {ex['reps']},")
    lines.append(f"{inner}repsMax: {ex['repsMax']},")
    lines.append(f"{inner}perSide: {ts(ex['perSide'])},")
    lines.append(f"{inner}startWeightKg: {ts(ex['startWeightKg'])},")
    lines.append(f"{inner}startWeightLabel: {ts(ex['startWeightLabel'])},")
    lines.append(indent + '},')
    return lines


def write_workouts(workouts, warmup, legend):
    lines = [
        "import type { WarmupStep, Workout, WorkoutExercise, TempoDigit } from '@/domain/types'",
        '',
        '/**',
        ' * PLIK GENEROWANY — nie edytuj ręcznie.',
        ' *',
        f' * Źródło: `data-source/{TRAINING_XLSX.name}`',
        ' * Generator: `scripts/import/import_workbooks.py`',
        ' *',
        ' * Dwa treningi FBW (A i B) po pięć ćwiczeń, każde z dwiema alternatywami',
        ' * „na wypadek zajętej ławki", plus rozgrzewka i legenda tempa ruchu.',
        ' * Serie, powtórzenia, tempo, przerwy i ciężary startowe są WPROST',
        ' * z arkusza — aplikacja ich nie wymyśla i nie dobiera ćwiczeń sama.',
        ' */',
    ]

    for workout in workouts:
        const = f"WORKOUT_{workout['id']}"
        lines.append('')
        lines.append(f'export const {const}: Workout = {{')
        lines.append(f"  id: {ts(workout['id'])},")
        lines.append(f"  name: {ts(workout['name'])},")
        lines.append(f"  focus: {ts(workout['focus'])},")
        lines.append('  slots: [')
        for s in workout['slots']:
            lines.append('    {')
            lines.append(f"      index: {s['index']},")
            lines += exercise_ts(s['main'], '      ', 'main: ')
            lines.append('      alternatives: [')
            for alt in s['alternatives']:
                lines += exercise_ts(alt, '        ')
            lines.append('      ],')
            lines.append('    },')
        lines.append('  ],')
        lines.append('}')

    lines += [
        '',
        'export const WORKOUTS: readonly Workout[] = [WORKOUT_A, WORKOUT_B]',
        '',
        '/** Wszystkie ćwiczenia — główne i alternatywy — po identyfikatorze. */',
        'export const WORKOUT_EXERCISES_BY_ID: ReadonlyMap<string, WorkoutExercise> = new Map(',
        '  WORKOUTS.flatMap((workout) =>',
        '    workout.slots.flatMap((slot) => [slot.main, ...slot.alternatives]),',
        '  ).map((exercise) => [exercise.id, exercise]),',
        ')',
        '',
        '/** Rozgrzewka ogólna — ta sama przed treningiem A i B. */',
        'export const WARMUP: readonly WarmupStep[] = [',
    ]
    for step in warmup:
        lines.append('  {')
        lines.append(f"    step: {step['step']},")
        lines.append(f"    element: {ts(step['element'])},")
        lines.append(f"    name: {ts(step['name'])},")
        lines.append(f"    description: {ts(step['description'])},")
        lines.append(f"    duration: {ts(step['duration'])},")
        lines.append(f"    purpose: {ts(step['purpose'])},")
        lines.append('  },')
    lines += [
        ']',
        '',
        '/** Co znaczy każda cyfra w zapisie tempa (np. 3010). */',
        'export const TEMPO_LEGEND: readonly TempoDigit[] = [',
    ]
    for item in legend:
        lines.append(f"  {{ digit: {item['digit']}, meaning: {ts(item['meaning'])} }},")
    lines += [']', '']

    WORKOUTS_TS.write_text('\n'.join(lines), encoding='utf-8')


def main() -> int:
    for path in (RECIPES_XLSX, TRAINING_XLSX):
        if not path.exists():
            print(f'Brak pliku źródłowego: {path}', file=sys.stderr)
            return 1

    recipes = read_recipes()
    count = write_recipes(recipes)
    print(f'{RECIPES_TS.relative_to(ROOT)}: {count} przepisów')

    book = openpyxl.load_workbook(TRAINING_XLSX, data_only=True)
    workouts = [
        read_workout(book['Trening A (FBW A)'], 'A'),
        read_workout(book['Trening B (FBW B)'], 'B'),
    ]
    warmup, legend = read_warmup(book['Podsumowanie i Wytyczne'])
    write_workouts(workouts, warmup, legend)
    exercises = sum(1 + len(s['alternatives']) for w in workouts for s in w['slots'])
    print(
        f'{WORKOUTS_TS.relative_to(ROOT)}: {len(workouts)} treningi, {exercises} ćwiczeń, '
        f'{len(warmup)} kroki rozgrzewki'
    )
    return 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except ImportError_ as error:
        print(f'IMPORT PRZERWANY: {error}', file=sys.stderr)
        sys.exit(2)
