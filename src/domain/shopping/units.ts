import type { Product, Unit } from '../types'

/**
 * Konwersje jednostek.
 *
 * Sumowanie listy zakupów wygląda trywialnie, dopóki nie zderzy się z tym,
 * że mleko liczymy w mililitrach, jajka w sztukach, a kurczaka w gramach.
 * Wewnętrznie wszystko trzymamy w GRAMACH — to jedyna jednostka, w której
 * da się sumować cokolwiek z czymkolwiek. Konwersja na jednostkę czytelną
 * dla użytkownika następuje raz, na samym końcu.
 */

/** Przybliżenia objętości sztućców — wystarczające dla przypraw i tłuszczów. */
const TBSP_ML = 15
const TSP_ML = 5

export function toGrams(quantity: number, unit: Unit, product: Product): number {
  switch (unit) {
    case 'g':
      return quantity
    case 'ml':
      return quantity * (product.densityGPerMl ?? 1)
    case 'piece': {
      if (!product.gramsPerPiece) {
        throw new RangeError(`Produkt ${product.id} nie ma zdefiniowanej masy sztuki`)
      }
      return quantity * product.gramsPerPiece
    }
    case 'tbsp':
      return quantity * TBSP_ML * (product.densityGPerMl ?? 1)
    case 'tsp':
      return quantity * TSP_ML * (product.densityGPerMl ?? 1)
  }
}

export interface DisplayAmount {
  quantity: number
  unit: Unit
}

/**
 * Gramy → jednostka, w której użytkownik myśli o produkcie.
 *
 * Dla produktów dyskretnych zaokrąglamy w GÓRĘ: nie kupi się 1,4 jajka.
 * W praktyce sumy są już wielokrotnościami masy sztuki (solver to gwarantuje),
 * ale zaokrąglenie w górę zabezpiecza przed danymi z importu.
 */
export function fromGrams(grams: number, product: Product): DisplayAmount {
  switch (product.displayUnit) {
    case 'piece': {
      const perPiece = product.gramsPerPiece
      if (!perPiece) return { quantity: Math.round(grams), unit: 'g' }
      return { quantity: Math.ceil(grams / perPiece - 1e-9), unit: 'piece' }
    }
    case 'ml':
      return { quantity: Math.round(grams / (product.densityGPerMl ?? 1)), unit: 'ml' }
    default:
      return { quantity: Math.round(grams), unit: 'g' }
  }
}

/**
 * Tekst do wyświetlenia — z przeskokiem na kilogramy i litry.
 *
 * `Unit` celowo nie zawiera 'kg' ani 'l': to jednostki prezentacji, a nie
 * jednostki danych. Trzymanie ich w modelu oznaczałoby, że każde miejsce
 * liczące makro musiałoby wiedzieć o mnożniku 1000.
 */
export function formatAmount(grams: number, product: Product): string {
  const { quantity, unit } = fromGrams(grams, product)

  if (unit === 'piece') return `${quantity} szt.`
  if (unit === 'ml') {
    return quantity >= 1000 ? `${formatNumber(quantity / 1000)} l` : `${quantity} ml`
  }
  return quantity >= 1000 ? `${formatNumber(quantity / 1000)} kg` : `${quantity} g`
}

/*
 * Nie ma tu funkcji liczącej opakowania handlowe i to jest decyzja, nie
 * przeoczenie: lista zakupów pokazuje ilość POTRZEBNĄ. Zaokrąglanie w górę do
 * gramatury opakowania mieszało dwie różne informacje i kazało kupować rzeczy,
 * których kupować nie trzeba — patrz `ShoppingItem` w `domain/types.ts`.
 */

/** Liczba z przecinkiem dziesiętnym, bez zbędnych zer. */
export function formatNumber(value: number): string {
  const rounded = Math.round(value * 100) / 100
  return rounded.toFixed(2).replace(/\.?0+$/, '').replace('.', ',')
}
