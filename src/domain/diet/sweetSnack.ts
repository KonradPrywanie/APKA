import type { Macros } from '../types'

/**
 * Słodka przekąska jako stała pozycja budżetu.
 *
 * Dlaczego to istnieje: jadłospis rozpisany dokładnie na cel kaloryczny nie
 * zostawia miejsca na kostkę czekolady, a kostka czekolady i tak się zdarzy.
 * Efekt był zawsze ten sam — dzień „przekroczony", mimo że plan był wykonany
 * co do grama. Odłożenie budżetu z góry odwraca sytuację: przekąska jest
 * częścią planu, a nie jego złamaniem.
 *
 * Solver dostaje więc cel POMNIEJSZONY o tę rezerwę i układa z niego trzy
 * posiłki. Rezerwa nie jest planowana na konkretny produkt, bo nie da się
 * z góry powiedzieć, co to będzie — treść wpisuje użytkowniczka ręcznie.
 *
 * Rozkład makro rezerwy odpowiada typowej słodkiej przekąsce (czekolada,
 * ciastko): dużo tłuszczu, przewaga węglowodanów, białko śladowe.
 * Wartości podane przez użytkowniczkę — 150 kcal, 2 g białka, 15 g węglowodanów
 * i 9 g tłuszczu — czyli realna kostka czekolady, nie symboliczne 100 kcal.
 * Suma z makroskładników (2 × 4 + 9 × 9 + 15 × 4 = 149 kcal) zgadza się
 * z podaną kalorycznością, więc rezerwa nie kłamie w żadną stronę.
 *
 * Te 2 g białka są jedynym miejscem, w którym rezerwa dotyka białka. Wcześniej
 * było tam zero, bo białko jest najtrudniejsze do trafienia — przy 2 g różnica
 * jest w granicach zaokrąglenia porcji, więc zasada („nie odbieramy białka
 * zaplanowanym posiłkom") w praktyce dalej obowiązuje.
 */
export const SWEET_SNACK: Macros = {
  kcal: 150,
  proteinG: 2,
  fatG: 9,
  carbsG: 15,
}

export const SWEET_SNACK_LABEL = 'Słodka przekąska'

/**
 * Cel dla posiłków układanych przez solver: dzienny cel minus rezerwa.
 *
 * Nigdy nie schodzi poniżej zera — przy skrajnie niskim celu kalorycznym
 * lepiej mieć rezerwę zjadającą cały budżet niż ujemne makra, na których
 * funkcja kosztu solvera przestaje mieć sens.
 */
export function plannedMealTargets(dailyTargets: Macros): Macros {
  return {
    kcal: Math.max(0, dailyTargets.kcal - SWEET_SNACK.kcal),
    proteinG: Math.max(0, round1(dailyTargets.proteinG - SWEET_SNACK.proteinG)),
    fatG: Math.max(0, round1(dailyTargets.fatG - SWEET_SNACK.fatG)),
    carbsG: Math.max(0, round1(dailyTargets.carbsG - SWEET_SNACK.carbsG)),
  }
}

function round1(n: number): number {
  return Math.round(n * 10) / 10
}
