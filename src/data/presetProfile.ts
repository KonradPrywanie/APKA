import type { Profile } from '@/domain/types'

/**
 * Gotowy profil dla tej wersji aplikacji.
 *
 * Kreator pytał o siedem ekranów danych, które w tej wersji są znane z góry.
 * Zamiast przechodzić go za każdym razem, startujemy z presetu i pytamy tylko
 * o wagę — jedyną rzecz, której nie da się ustalić bez użytkowniczki.
 *
 * Poza presetem są ŚWIADOMIE trzy rzeczy — waga, punkt wyjścia w bieganiu
 * i w pływaniu. Wszystkie trzy sterują liczbami, które użytkowniczka ma potem
 * wykonać: waga kaloriami i jadłospisem, tempo i dystanse treningiem. Wartość
 * domyślna dałaby plan policzony dla nieistniejącej osoby, a wygląda tak samo
 * wiarygodnie jak prawdziwy — dlatego pyta o nie ekran startowy, a plan bez
 * nich nie powstaje (patrz `missingPlanInputs`).
 *
 * Pełny kreator pozostaje dostępny — patrz link na ekranie startowym.
 */
export type PresetProfileInput = Omit<
  Profile,
  | 'id'
  | 'createdAt'
  | 'updatedAt'
  | 'deletedAt'
  | 'startWeightKg'
  | 'runBaseline'
  | 'swimBaseline'
>

export const PRESET_PROFILE: PresetProfileInput = {
  name: 'Ewelina',
  sex: 'female',
  birthYear: 2000,
  heightCm: 169,

  /**
   * Cel: redukcja.
   *
   * Zgłoszone były dwa — „redukcja i poprawa kondycji" — ale cel steruje
   * kalorycznością i te dwa dałyby sprzeczne liczby: redukcja to deficyt,
   * kondycja to utrzymanie. Wybrana redukcja, bo o kalorie tu chodzi.
   * Część „kondycja" realizuje struktura tygodnia: najwyżej dwie sesje
   * siłowe, a bieganie i basen w każdym tygodniu.
   */
  goal: 'cut',

  // Średnia aktywność + początkująca → 4 sesje w tygodniu (`derivedWeeklySessions`).
  activityLevel: 'moderate',
  experience: 'beginner',

  equipment: ['gym', 'pool', 'running'],
  availableDays: [1, 2, 3, 4, 5, 6, 7],
  emphasis: 'lowerBody',
  sessionMinutes: 60,
  injuries: [],

  diet: {
    style: 'omnivore',
    allergens: [],
    dislikedTags: [],
    excludedProductIds: [],
  },
  // Gotowanie na zapas, bez limitu czasu — obiady na dwa dni.
  cooking: { prepStyle: 'batch', weekdayMinutes: 90 },

  /**
   * Trzy posiłki: obiad, posiłek po pracy, kolacja.
   *
   * Śniadania nie ma, bo nie jest jedzone — planowanie go produkowało jedną
   * czwartą jadłospisu do wyrzucenia i zawyżało listę zakupów. Obiad dostaje
   * największy udział, kolacja drugi, posiłek po pracy jest najlżejszy.
   * Słodka przekąska ma odłożony stały budżet POZA tym rozkładem
   * (patrz `SWEET_SNACK`), dlatego udziały sumują się do 1,0.
   */
  mealSplit: { lunch: 0.4, afternoon: 0.25, dinner: 0.35 },
  kcalOverride: null,
}
