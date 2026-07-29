import type { IsoDate, ShoppingList, Uuid } from '@/domain/types'
import {
  buildShoppingList,
  type DaySource,
  type IngredientSource,
} from '@/domain/shopping/aggregate'
import { startOfWeek } from '@/domain/dates'
import { RECIPES_BY_ID } from '@/lib/catalog'
import { alive, db, newId, stamp } from './db'
import { dietRepo } from './dietRepo'

/**
 * Repozytorium listy zakupów.
 *
 * Lista jest materializowana, nie liczona na żądanie: użytkownik odhacza
 * pozycje w sklepie, a te odhaczenia muszą przeżyć zamknięcie aplikacji.
 * Przebudowa listy zachowuje stan odhaczeń dla produktów, które w niej zostały.
 */
export const shoppingRepo = {
  async forWeek(weekStart: IsoDate): Promise<ShoppingList | undefined> {
    const start = startOfWeek(weekStart)
    return alive(await db.shoppingLists.where('weekStart').equals(start).toArray())[0]
  },

  async build(weekStart: IsoDate): Promise<ShoppingList> {
    const start = startOfWeek(weekStart)
    const meals = await dietRepo.mealsForWeek(start)

    const byDate = new Map<IsoDate, IngredientSource[]>()
    for (const meal of meals) {
      /**
       * Przyprawy dokładamy Z KATALOGU po `recipeId`, a nie z zapisanego posiłku.
       *
       * Zapisany posiłek jest migawką gramatur — tego, co trzeba odmierzyć.
       * Przyprawy nie mają gramatur, więc nie ma czego zamrażać: „oregano"
       * z arkusza jest tym samym oregano co tydzień. Gdy przepis zniknie
       * z katalogu, pozycja po prostu nie wnosi przypraw.
       */
      const source: IngredientSource = {
        ingredients: meal.ingredients,
        spices: RECIPES_BY_ID.get(meal.recipeId)?.spices ?? [],
      }
      const existing = byDate.get(meal.date)
      if (existing) existing.push(source)
      else byDate.set(meal.date, [source])
    }

    const days: DaySource[] = [...byDate.entries()]
      .map(([date, mealSources]) => ({ date, meals: mealSources }))
      .sort((a, b) => a.date.localeCompare(b.date))

    const draft = buildShoppingList({ weekStart: start, days })

    const previous = await shoppingRepo.forWeek(start)
    const checkedBefore = new Set(
      [...(previous?.items ?? []), ...(previous?.pantryItems ?? [])]
        .filter((item) => item.checked)
        .map((item) => item.name),
    )
    const restoreChecked = <T extends { name: string; checked: boolean }>(item: T): T => ({
      ...item,
      checked: checkedBefore.has(item.name),
    })

    const now = stamp()
    const list: ShoppingList = {
      id: previous?.id ?? newId(),
      weekStart: start,
      items: draft.items.map(restoreChecked),
      pantryItems: draft.pantryItems.map(restoreChecked),
      createdAt: previous?.createdAt ?? now,
      updatedAt: now,
      deletedAt: null,
    }

    await db.shoppingLists.put(list)
    return list
  },

  /** Buduje listę tylko wtedy, gdy jeszcze jej nie ma. */
  async ensure(weekStart: IsoDate): Promise<ShoppingList | undefined> {
    const existing = await shoppingRepo.forWeek(weekStart)
    if (existing) return existing
    if (!(await dietRepo.hasWeek(weekStart))) return undefined
    return shoppingRepo.build(weekStart)
  },

  async toggleItem(listId: Uuid, itemName: string, checked: boolean): Promise<void> {
    const list = await db.shoppingLists.get(listId)
    if (!list || list.deletedAt) return

    const update = <T extends { name: string; checked: boolean }>(item: T): T =>
      item.name === itemName ? { ...item, checked } : item

    await db.shoppingLists.put({
      ...list,
      items: list.items.map(update),
      pantryItems: list.pantryItems.map(update),
      updatedAt: stamp(),
    })
  },

  async clearChecks(listId: Uuid): Promise<void> {
    const list = await db.shoppingLists.get(listId)
    if (!list || list.deletedAt) return
    const uncheck = <T extends { checked: boolean }>(item: T): T => ({ ...item, checked: false })
    await db.shoppingLists.put({
      ...list,
      items: list.items.map(uncheck),
      pantryItems: list.pantryItems.map(uncheck),
      updatedAt: stamp(),
    })
  },
}
