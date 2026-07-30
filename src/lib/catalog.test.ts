import { describe, expect, it } from 'vitest'
import type { Recipe, WorkoutExercise } from '@/domain/types'
import { MEAL_SLOTS } from '@/domain/diet/solver'
import { recipeAllergens, recipeDietStyles } from '@/domain/diet/derive'
import { dishCategory, DISH_CATEGORY_LABELS } from '@/domain/diet/category'
import { SWEET_SNACK, plannedMealTargets } from '@/domain/diet/sweetSnack'
import { EXERCISE_VIDEOS } from '@/data/exerciseVideos'
import {
  BANNED_INGREDIENT_TERMS,
  DIET_CATALOG,
  RECIPES,
  WARMUP,
  WORKOUTS,
  WORKOUT_EXERCISES_BY_ID,
  exercisePlacement,
  exerciseVideo,
  passesCatalogBan,
} from './catalog'

/**
 * Katalog pochodzi z arkuszy trenera (`data-source/`), więc testy pilnują dwóch
 * różnych rzeczy: (1) reguł gospodarstwa domowego, które da się złamać przy
 * dopisywaniu przepisu, i (2) tego, że import nie zgubił ani nie przekręcił
 * danych — bo generowanego pliku nikt nie czyta linia po linii.
 */

describe('filtr katalogu', () => {
  function recipe(patch: Partial<Recipe> = {}): Recipe {
    return {
      id: 'test',
      name: 'Danie testowe',
      slot: 'lunch',
      ingredients: [{ name: 'Pierś z kurczaka', amount: 150, unit: 'g' }],
      spices: ['sól'],
      steps: ['Zrób.'],
      prepMinutes: 10,
      macros: { kcal: 500, proteinG: 40, fatG: 15, carbsG: 45 },
      minScale: 0.8,
      maxScale: 1.2,
      ...patch,
    }
  }

  it('odrzuca kalafiora po nazwie dania i po nazwie składnika', () => {
    expect(passesCatalogBan(recipe({ name: 'Kalafior zapiekany' }))).toBe(false)
    expect(
      passesCatalogBan(recipe({ ingredients: [{ name: 'Kalafior', amount: 200, unit: 'g' }] })),
    ).toBe(false)
  })

  it('odrzuca kasze inne niż pęczak', () => {
    for (const name of ['Kasza gryczana', 'Kasza jaglana', 'Kasza jęczmienna', 'Kuskus', 'Bulgur']) {
      expect(
        passesCatalogBan(recipe({ ingredients: [{ name, amount: 60, unit: 'g' }] })),
        name,
      ).toBe(false)
    }
  })

  it('KRYTYCZNE: nieznana kasza jest zabroniona domyślnie', () => {
    // Reguła jest odwrócona: „kasza" w nazwie przechodzi tylko z pęczakiem.
    // Lista nazw zawsze będzie niepełna, a tak nowa kasza nie prześlizgnie się.
    expect(
      passesCatalogBan(recipe({ ingredients: [{ name: 'Kasza owsiana', amount: 60, unit: 'g' }] })),
    ).toBe(false)
    expect(
      passesCatalogBan(recipe({ ingredients: [{ name: 'Kasza pęczak', amount: 60, unit: 'g' }] })),
    ).toBe(true)
  })

  it('KRYTYCZNE: ryż i makaron są dozwolone — zakaz dotyczy kasz', () => {
    expect(passesCatalogBan(recipe({ name: 'Kurczak z ryżem' }))).toBe(true)
    expect(passesCatalogBan(recipe({ name: 'Makaron z indykiem' }))).toBe(true)
    expect(BANNED_INGREDIENT_TERMS).not.toContain('ryz')
  })

  it('cały katalog przechodzi własny filtr', () => {
    for (const r of DIET_CATALOG.recipes) {
      expect(passesCatalogBan(r), r.id).toBe(true)
    }
  })

  it('z arkusza nie odpadł żaden przepis — reguły zgadzają się u źródła', () => {
    // Gdyby trener dopisał danie z kalafiorem, ta asercja padnie i wymusi
    // decyzję: albo poprawka w arkuszu, albo świadome przyjęcie odsiewu.
    expect(DIET_CATALOG.recipes).toHaveLength(RECIPES.length)
  })
})

describe('baza przepisów z arkusza', () => {
  it('ma 150 przepisów: 50 na każdy posiłek', () => {
    expect(RECIPES).toHaveLength(150)
    for (const slot of MEAL_SLOTS) {
      expect(RECIPES.filter((r) => r.slot === slot), slot).toHaveLength(50)
    }
  })

  it('każdy przepis ma składniki, instrukcję i makro', () => {
    for (const r of RECIPES) {
      expect(r.ingredients.length, r.id).toBeGreaterThan(0)
      expect(r.steps.length, r.id).toBeGreaterThan(0)
      expect(r.macros.kcal, r.id).toBeGreaterThan(0)
      expect(r.prepMinutes, r.id).toBeGreaterThan(0)
    }
  })

  it('KRYTYCZNE: makro z arkusza zgadza się z kaloriami', () => {
    // 4/9/4 kcal na gram. Rozjazd większy niż 10% znaczyłby, że import
    // pomieszał kolumny albo arkusz ma literówkę — jedno i drugie zafałszowałoby
    // cały dzienny bilans.
    for (const r of RECIPES) {
      const fromMacros = r.macros.proteinG * 4 + r.macros.fatG * 9 + r.macros.carbsG * 4
      const drift = Math.abs(fromMacros - r.macros.kcal) / r.macros.kcal
      expect(drift, `${r.id}: ${r.macros.kcal} kcal vs ${Math.round(fromMacros)} z makro`).toBeLessThan(0.1)
    }
  })

  it('żaden przepis nie celuje w slot słodkiej przekąski', () => {
    // Ten slot wypełnia użytkowniczka ręcznie z odłożonego budżetu.
    for (const r of RECIPES) {
      expect(r.slot, r.id).not.toBe('snack')
    }
  })

  it('ilości składników mają jednostkę z arkusza, bez wymyślonych liczb', () => {
    for (const r of RECIPES) {
      for (const ing of r.ingredients) {
        expect(['g', 'ml', 'piece'], `${r.id}/${ing.name}`).toContain(ing.unit)
        if (ing.amount !== null) expect(ing.amount, `${r.id}/${ing.name}`).toBeGreaterThan(0)
      }
    }
  })

  it('porcje skalują się o najwyżej ±20%', () => {
    for (const r of RECIPES) {
      expect(r.minScale, r.id).toBe(0.8)
      expect(r.maxScale, r.id).toBe(1.2)
    }
  })
})

describe('wyliczanie alergenów i stylu diety', () => {
  function recipeWith(names: string[]): Recipe {
    return {
      id: 'x',
      name: 'Danie',
      slot: 'lunch',
      ingredients: names.map((name) => ({ name, amount: 100, unit: 'g' as const })),
      spices: [],
      steps: ['Zrób.'],
      prepMinutes: 10,
      macros: { kcal: 400, proteinG: 30, fatG: 10, carbsG: 40 },
      minScale: 0.8,
      maxScale: 1.2,
    }
  }

  it('rozpoznaje alergeny po nazwach składników', () => {
    expect(recipeAllergens(recipeWith(['Chleb razowy']))).toContain('gluten')
    expect(recipeAllergens(recipeWith(['Jogurt naturalny']))).toContain('lactose')
    expect(recipeAllergens(recipeWith(['Jajko']))).toContain('eggs')
    expect(recipeAllergens(recipeWith(['Dorsz filet']))).toContain('fish')
    expect(recipeAllergens(recipeWith(['Tofu naturalne']))).toContain('soy')
    expect(recipeAllergens(recipeWith(['Orzechy włoskie']))).toContain('nuts')
  })

  it('KRYTYCZNE: styl diety wymaga DOWODU roślinności', () => {
    // Kierunek błędu jest wybrany: danie wątpliwe zostaje wszystkożerne.
    // Wegetarianka zobaczy mniej opcji, ale nie zobaczy szynki w sałatce.
    expect(recipeDietStyles(recipeWith(['Pierś z kurczaka', 'Ryż basmati']))).toEqual(['omnivore'])
    expect(recipeDietStyles(recipeWith(['Dorsz filet', 'Ziemniaki']))).toEqual([
      'omnivore',
      'pescatarian',
    ])
    expect(recipeDietStyles(recipeWith(['Twaróg chudy', 'Chleb razowy']))).toEqual([
      'omnivore',
      'pescatarian',
      'vegetarian',
    ])
    expect(recipeDietStyles(recipeWith(['Tofu wędzone', 'Ryż brązowy']))).toContain('vegan')
  })

  it('wszystkożerca może zjeść każdy przepis z bazy', () => {
    for (const r of RECIPES) {
      expect(recipeDietStyles(r), r.id).toContain('omnivore')
    }
  })
})

describe('kategoria dania — do listy zamienników', () => {
  function categoryOf(recipeId: string) {
    const recipe = RECIPES.find((r) => r.id === recipeId)
    if (!recipe) throw new Error(`Brak przepisu ${recipeId}`)
    return dishCategory(recipe)
  }

  it('rozpoznaje główne źródło białka', () => {
    const byName = (fragment: string) =>
      RECIPES.find((r) => r.name.toLowerCase().includes(fragment.toLowerCase()))
    const chicken = byName('Pierś z kurczaka w sosie pomidorowo')
    const cod = byName('Pieczony dorsz')
    expect(chicken && categoryOf(chicken.id)).toBe('meat')
    expect(cod && categoryOf(cod.id)).toBe('fish')
  })

  it('każdy przepis w katalogu ma kategorię z etykietą', () => {
    for (const recipe of DIET_CATALOG.recipes) {
      expect(DISH_CATEGORY_LABELS[dishCategory(recipe)], recipe.id).toBeTruthy()
    }
  })

  it('kategorie faktycznie różnicują bazę — grupowanie ma sens', () => {
    const counts = new Set(DIET_CATALOG.recipes.map((r) => dishCategory(r)))
    expect(counts.size).toBeGreaterThanOrEqual(4)
  })
})

describe('treningi z arkusza', () => {
  it('są dwa, po pięć ćwiczeń z dwiema alternatywami', () => {
    expect(WORKOUTS.map((w) => w.id)).toEqual(['A', 'B'])
    for (const workout of WORKOUTS) {
      expect(workout.slots, workout.id).toHaveLength(5)
      for (const slot of workout.slots) {
        expect(slot.alternatives, `${workout.id}/${slot.index}`).toHaveLength(2)
        expect(slot.main.variant).toBe('main')
      }
    }
  })

  it('każde ćwiczenie ma parametry, których nie wolno zgadywać', () => {
    for (const exercise of WORKOUT_EXERCISES_BY_ID.values()) {
      expect(exercise.sets, exercise.id).toBeGreaterThan(0)
      expect(exercise.reps, exercise.id).toBeGreaterThan(0)
      expect(exercise.restSec, exercise.id).toBeGreaterThan(0)
      expect(exercise.tempo, exercise.id).toMatch(/^\d{4}$/)
      expect(exercise.cues.length, exercise.id).toBeGreaterThan(0)
      expect(exercise.startWeightLabel, exercise.id).toBeTruthy()
      expect(exercise.description, exercise.id).toBeTruthy()
    }
  })

  it('KRYTYCZNE: ciężar startowy jest null tam, gdzie liczba nie jest obciążeniem', () => {
    // Masa własnego ciała, „Gryf + …" i asysta maszyny: wpisanie ich jako
    // kilogramów odwróciłoby progresję albo kazało dokładać do gryfu,
    // którego masy nie znamy.
    const all = [...WORKOUT_EXERCISES_BY_ID.values()]
    const unliftable = all.filter((e) => {
      const label = e.startWeightLabel.toLowerCase()
      return label.startsWith('gryf') || label.includes('asysta') || /^masa /.test(label)
    })

    expect(unliftable.length).toBeGreaterThan(0)
    for (const exercise of unliftable) {
      expect(exercise.startWeightKg, `${exercise.id}: ${exercise.startWeightLabel}`).toBeNull()
    }

    // A tam, gdzie arkusz podaje kilogramy wprost, ciężar MA być liczbą —
    // także gdy w nawiasie stoi „Gryf + 2x5kg", bo suma jest podana.
    const hipThrust = WORKOUT_EXERCISES_BY_ID.get('a1-hip-thrust-ze-sztanga')
    expect(hipThrust?.startWeightLabel).toBe('30 kg (Gryf + 2x5kg)')
    expect(hipThrust?.startWeightKg).toBe(30)
  })

  it('identyfikatory ćwiczeń są unikalne i odnajdywalne', () => {
    const ids = [...WORKOUT_EXERCISES_BY_ID.keys()]
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toHaveLength(30)
    for (const id of ids) {
      const placement = exercisePlacement(id)
      expect(placement?.exercise.id, id).toBe(id)
    }
  })

  it('KRYTYCZNE: każde ćwiczenie ma link do instruktażu', () => {
    // Przycisk „Wideo" nie ma prawa prowadzić w pustkę: gdy nie ma konkretnego
    // materiału, otwiera wyszukiwanie po nazwie ćwiczenia.
    for (const exercise of WORKOUT_EXERCISES_BY_ID.values()) {
      const video = exerciseVideo(exercise.id)
      expect(video.href, exercise.id).toMatch(/^https:\/\/www\.youtube\.com\//)
      expect(['video', 'search'], exercise.id).toContain(video.kind)
    }
  })

  it('kuratorowane linki pokrywają wszystkie ćwiczenia poza jednym', () => {
    /**
     * Y-Raise nie ma wpisu świadomie — nie znalazłem materiału o tym konkretnym
     * ruchu, a podłożenie wznosów bokiem byłoby wprowadzaniem w błąd przy
     * ćwiczeniu, którego cały sens polega na kącie ramion.
     */
    const bySearch = [...WORKOUT_EXERCISES_BY_ID.values()].filter(
      (exercise) => exerciseVideo(exercise.id).kind === 'search',
    )
    expect(bySearch.map((e) => e.id)).toEqual(['b5-alt2-y-raise-na-lawce-skosnej-lez'])
  })

  it('kuratorowane identyfikatory pasują do ćwiczeń z arkusza', () => {
    // Literówka w kluczu dałaby ciche wyszukiwanie zamiast filmu — bez śladu.
    for (const id of Object.keys(EXERCISE_VIDEOS)) {
      expect(WORKOUT_EXERCISES_BY_ID.has(id), id).toBe(true)
    }
  })

  it('link z arkusza ma pierwszeństwo nad kuratorowanym', () => {
    // Gdy trener uzupełni kolumnę „Wideo Instruktażowe", jego materiał wygrywa.
    const first = [...WORKOUT_EXERCISES_BY_ID.values()][0] as WorkoutExercise
    expect(exerciseVideo(first.id).href).toBe(EXERCISE_VIDEOS[first.id])
    expect(first.videoUrl).toBeUndefined()
  })

  it('wyszukiwanie zawiera nazwę ćwiczenia, nie identyfikator', () => {
    const fallback = exerciseVideo('nie-ma-takiego-cwiczenia')
    expect(fallback.kind).toBe('search')
    expect(fallback.href).toContain('search_query=')

    const yRaise = exerciseVideo('b5-alt2-y-raise-na-lawce-skosnej-lez')
    expect(decodeURIComponent(yRaise.href)).toContain('Y-Raise na ławce skośnej')
  })

  it('rozgrzewka ma kroki z czasem i uzasadnieniem', () => {
    expect(WARMUP.length).toBeGreaterThanOrEqual(3)
    for (const step of WARMUP) {
      expect(step.name, `krok ${step.step}`).toBeTruthy()
      expect(step.duration, `krok ${step.step}`).toBeTruthy()
      expect(step.purpose, `krok ${step.step}`).toBeTruthy()
    }
  })
})

describe('rezerwa na słodką przekąskę', () => {
  const daily = { kcal: 1800, proteinG: 130, fatG: 60, carbsG: 180 }

  it('posiłki z planu dostają cel pomniejszony o rezerwę', () => {
    const planned = plannedMealTargets(daily)
    expect(planned.kcal).toBe(1800 - SWEET_SNACK.kcal)
    expect(planned.fatG).toBe(60 - SWEET_SNACK.fatG)
    expect(planned.carbsG).toBe(180 - SWEET_SNACK.carbsG)
  })

  it('rezerwa prawie nie zabiera białka', () => {
    expect(SWEET_SNACK.proteinG).toBeLessThanOrEqual(3)
    expect(plannedMealTargets(daily).proteinG).toBe(daily.proteinG - SWEET_SNACK.proteinG)
  })

  it('rezerwa to 150 kcal i zgadza się z rozkładem makro', () => {
    expect(SWEET_SNACK).toEqual({ kcal: 150, proteinG: 2, fatG: 9, carbsG: 15 })
    const fromMacros =
      SWEET_SNACK.proteinG * 4 + SWEET_SNACK.fatG * 9 + SWEET_SNACK.carbsG * 4
    expect(Math.abs(fromMacros - SWEET_SNACK.kcal)).toBeLessThanOrEqual(5)
  })

  it('nie schodzi poniżej zera przy skrajnie niskim celu', () => {
    const tiny = plannedMealTargets({ kcal: 50, proteinG: 1, fatG: 1, carbsG: 1 })
    expect(tiny.kcal).toBe(0)
    expect(tiny.fatG).toBe(0)
    expect(tiny.carbsG).toBe(0)
  })
})
