import type { Profile } from '@/domain/types'

/**
 * Gotowy profil dla tej wersji aplikacji.
 *
 * Kreator pytał o siedem ekranów danych, które w tej wersji są znane z góry.
 * Zamiast przechodzić go za każdym razem, startujemy z presetu i pytamy tylko
 * o wagę — jedyną rzecz, której nie da się ustalić bez użytkowniczki.
 *
 * Waga jest ŚWIADOMIE poza presetem: od niej zależą BMI, BMR, TDEE i cały
 * jadłospis, więc zaszycie jakiejkolwiek wartości domyślnej dałoby plan
 * policzony dla nieistniejącej osoby.
 *
 * Pełny kreator pozostaje dostępny — patrz link na ekranie startowym.
 */
export type PresetProfileInput = Omit<
  Profile,
  'id' | 'createdAt' | 'updatedAt' | 'deletedAt' | 'startWeightKg'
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

  mealSplit: { breakfast: 0.25, lunch: 0.35, snack: 0.15, dinner: 0.25 },
  kcalOverride: null,

  /**
   * Punkt wyjścia w bieganiu i pływaniu nie był podany, więc zostaje pusty —
   * generator użyje wtedy presetów dla poziomu początkującego (3 km w tempie
   * 7:00/km, 12 długości basenu). Można to uzupełnić w edycji profilu, co od
   * razu przeliczy dystanse i tempo w niewykonanych sesjach.
   */
}
