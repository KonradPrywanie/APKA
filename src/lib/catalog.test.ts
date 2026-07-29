import { describe, expect, it } from 'vitest'
import type { Recipe } from '@/domain/types'
import { MEAL_SLOTS } from '@/domain/diet/solver'
import { SWEET_SNACK, plannedMealTargets } from '@/domain/diet/sweetSnack'
import { BANNED_INGREDIENT_TERMS, DIET_CATALOG, PRODUCTS_BY_ID, RECIPES, passesCatalogBan } from './catalog'

/**
 * Reguły żywieniowe gospodarstwa domowego jako testy, nie jako komentarz.
 *
 * Wszystkie trzy zostały zgłoszone przez użytkowniczkę i wszystkie da się
 * złamać przez nieuwagę przy dopisywaniu przepisu — a wtedy nikt tego nie
 * zauważy do momentu, w którym kalafior wyląduje na liście zakupów.
 */

describe('filtr katalogu', () => {
  function recipe(patch: Partial<Recipe> = {}): Recipe {
    return {
      id: 'test',
      name: 'Danie testowe',
      slots: ['lunch'],
      ingredients: [{ productId: 'chicken-breast', baseGrams: 150, scalable: true }],
      steps: ['Zrób.'],
      prepMinutes: 10,
      batchFriendly: true,
      tags: [],
      dietStyles: ['omnivore'],
      minScale: 0.8,
      maxScale: 1.2,
      ...patch,
    }
  }

  it('odrzuca przepis z kalafiorem po nazwie, tagu i produkcie', () => {
    expect(passesCatalogBan(recipe({ name: 'Kalafior zapiekany' }), PRODUCTS_BY_ID)).toBe(false)
    expect(passesCatalogBan(recipe({ tags: ['kalafiorowa'] }), PRODUCTS_BY_ID)).toBe(false)
    // Także wtedy, gdy produkt dopisze ktoś inny — filtr patrzy na nazwy produktów.
    const withProduct = new Map(PRODUCTS_BY_ID)
    withProduct.set('cauliflower', {
      ...(PRODUCTS_BY_ID.get('zucchini') as NonNullable<ReturnType<typeof PRODUCTS_BY_ID.get>>),
      id: 'cauliflower',
      name: 'Kalafior',
    })
    expect(
      passesCatalogBan(
        recipe({ ingredients: [{ productId: 'cauliflower', baseGrams: 200, scalable: true }] }),
        withProduct,
      ),
    ).toBe(false)
  })

  it('odrzuca kasze inne niż gryczana', () => {
    for (const term of ['pęczak', 'kasza jaglana', 'kasza jęczmienna', 'kuskus', 'bulgur']) {
      expect(passesCatalogBan(recipe({ name: `Danie z ${term}` }), PRODUCTS_BY_ID), term).toBe(
        false,
      )
    }
  })

  it('KRYTYCZNE: ryż i makaron są dozwolone — zakaz dotyczy kasz', () => {
    expect(passesCatalogBan(recipe({ name: 'Kurczak z ryżem' }), PRODUCTS_BY_ID)).toBe(true)
    expect(passesCatalogBan(recipe({ name: 'Makaron z indykiem' }), PRODUCTS_BY_ID)).toBe(true)
    expect(BANNED_INGREDIENT_TERMS).not.toContain('ryz')
  })

  it('kasza gryczana przechodzi', () => {
    expect(passesCatalogBan(recipe({ name: 'Kasza gryczana z warzywami' }), PRODUCTS_BY_ID)).toBe(
      true,
    )
  })

  it('cały katalog przechodzi własny filtr', () => {
    for (const r of DIET_CATALOG.recipes) {
      expect(passesCatalogBan(r, PRODUCTS_BY_ID), r.id).toBe(true)
    }
    // Nic nie zostało odfiltrowane — baza jest zgodna z regułami u źródła,
    // a filtr jest zabezpieczeniem na przyszłość, nie protezą.
    expect(DIET_CATALOG.recipes).toHaveLength(RECIPES.length)
  })
})

describe('baza przepisów pod trzy posiłki', () => {
  it('każdy slot solvera ma z czego wybierać', () => {
    for (const slot of MEAL_SLOTS) {
      const count = DIET_CATALOG.recipes.filter((r) => r.slots.includes(slot)).length
      expect(count, slot).toBeGreaterThanOrEqual(3)
    }
  })

  it('żaden przepis nie celuje w slot słodkiej przekąski', () => {
    // Ten slot wypełnia użytkowniczka ręcznie z odłożonego budżetu; przepis
    // przypisany do niego byłby propozycją, której nikt nie pokaże.
    for (const r of DIET_CATALOG.recipes) {
      expect(r.slots, r.id).not.toContain('snack')
    }
  })

  it('ziemniaki są w kilku pozycjach i w dużych porcjach', () => {
    const potatoRecipes = DIET_CATALOG.recipes.filter((r) =>
      r.ingredients.some((ing) => ing.productId === 'potato'),
    )
    expect(potatoRecipes.length).toBeGreaterThanOrEqual(3)

    for (const r of potatoRecipes) {
      const potato = r.ingredients.find((ing) => ing.productId === 'potato')
      expect(potato?.baseGrams, r.id).toBeGreaterThanOrEqual(400)
    }
  })

  it('z kasz w przepisach występuje wyłącznie gryczana', () => {
    const groats = new Set<string>()
    for (const r of DIET_CATALOG.recipes) {
      for (const ing of r.ingredients) {
        const product = PRODUCTS_BY_ID.get(ing.productId)
        if (product?.tags.includes('kasze')) groats.add(product.id)
      }
    }
    expect([...groats]).toEqual(['buckwheat'])
  })

  it('ryż zostaje w bazie produktów — starsze jadłospisy muszą się renderować', () => {
    expect(PRODUCTS_BY_ID.get('rice-white')?.name).toBe('Ryż biały (sucha masa)')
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

  it('KRYTYCZNE: rezerwa nie zabiera białka', () => {
    // Białko jest najtrudniejsze do trafienia i najważniejsze dla kompozycji
    // ciała — słodka przekąska nie może go odbierać zaplanowanym posiłkom.
    expect(SWEET_SNACK.proteinG).toBe(0)
    expect(plannedMealTargets(daily).proteinG).toBe(daily.proteinG)
  })

  it('rezerwa to około 100 kcal i zgadza się z rozkładem makro', () => {
    expect(SWEET_SNACK.kcal).toBe(100)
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
