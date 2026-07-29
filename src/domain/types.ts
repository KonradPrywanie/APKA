/**
 * Model danych FitPlannera.
 *
 * Zasada nadrzędna: PLAN jest mutowalny, LOG jest append-only.
 * Historia, statystyki, progresja i adaptacja czytają wyłącznie z logu.
 * Regeneracja planu nigdy nie rusza logu.
 *
 * Każdy rekord ma UUID + updatedAt + opcjonalny deletedAt — pod przyszłą
 * synchronizację z Postgresem. Nie używamy autoincrement i nie usuwamy
 * twardo danych użytkownika.
 */

export type Uuid = string
/** Data kalendarzowa bez strefy, format `YYYY-MM-DD`. */
export type IsoDate = string
/** Znacznik czasu ISO 8601 z UTC. */
export type IsoTimestamp = string

export interface Syncable {
  id: Uuid
  updatedAt: IsoTimestamp
  deletedAt?: IsoTimestamp | null
}

// ─────────────────────────────────────────────────────────── Profil

export type Sex = 'male' | 'female'

export type Goal =
  | 'cut' // redukcja
  | 'maintain' // utrzymanie
  | 'bulk' // masa
  | 'conditioning' // poprawa kondycji
  | 'event' // przygotowanie do zawodów — wymaga eventDate

export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'high' | 'veryHigh'

export type Experience = 'beginner' | 'intermediate' | 'advanced'

export type Equipment = 'gym' | 'dumbbells' | 'running' | 'home' | 'pool'

/** ISO-8601: 1 = poniedziałek … 7 = niedziela. */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7

export type DietStyle = 'omnivore' | 'vegetarian' | 'vegan' | 'pescatarian'

/**
 * Alergeny jako zamknięta lista — są twardym filtrem w solverze diety,
 * nie tagiem opisowym. Dopisanie wartości wymaga uzupełnienia danych produktów.
 */
export type Allergen =
  | 'gluten'
  | 'lactose'
  | 'nuts'
  | 'peanuts'
  | 'eggs'
  | 'fish'
  | 'shellfish'
  | 'soy'
  | 'sesame'

/**
 * Ograniczenia ruchowe — twardy filtr katalogu ćwiczeń.
 * Musiały istnieć od v1: dopisanie później oznaczałoby przepisanie generatora.
 *
 * `pelvicFloor` nie jest kontuzją stawu, ale działa tak samo — wyklucza
 * ćwiczenia z mocnym parciem tłoczni brzusznej i sesje o wysokim wpływie
 * (interwały biegowe). To najczęstsze realne ograniczenie w tej grupie
 * użytkowniczek i pomijanie go dawałoby plany, których nie da się wykonać.
 */
export type Injury =
  | 'knee'
  | 'shoulder'
  | 'lowerBack'
  | 'wrist'
  | 'ankle'
  | 'hip'
  | 'neck'
  | 'pelvicFloor'

/**
 * Ukierunkowanie objętości treningowej.
 *
 * To PREFERENCJA, nie reguła biologiczna. Fizjologia nie zna „ćwiczeń dla
 * kobiet" — mięsień odpowiada na bodziec tak samo niezależnie od płci.
 * Różni się natomiast to, czego ludzie chcą od treningu i od czego startują:
 * nacisk na dolną część ciała i pośladki jest bardzo częstym celem, a górna
 * część zwykle wymaga więcej stopni pośrednich w progresji (podciąganie
 * z gumą, pompka na podwyższeniu). Tym sterujemy tutaj — doborem objętości
 * i głębokością katalogu, nie osobnymi „damskimi" ćwiczeniami.
 */
export type TrainingEmphasis = 'balanced' | 'lowerBody' | 'upperBody'

/**
 * Punkt wyjścia w bieganiu.
 *
 * Bez tego generator dobierał dystans i tempo wyłącznie z pola „doświadczenie",
 * czyli z trzech sztywnych presetów. Dwie osoby oznaczone jako
 * „średniozaawansowane" mogą różnić się o 2 minuty na kilometrze — plan liczony
 * z presetu będzie dla jednej za łatwy, dla drugiej niewykonalny.
 */
export interface RunBaseline {
  /** Dystans, jaki obecnie przebiega bez zatrzymywania się. */
  distanceM: number
  /** Tempo tego dystansu, w sekundach na kilometr. */
  paceSecPerKm: number
}

/** Punkt wyjścia w pływaniu. Analogicznie do `RunBaseline`. */
export interface SwimBaseline {
  /** Ile długości basenu przepływa bez przerwy. */
  laps: number
  /** Długość basenu — od niej zależy, ile metrów to jedna długość. */
  poolLengthM: 25 | 50
  stroke: SwimStroke
}

export type PrepStyle = 'daily' | 'batch'

/**
 * Rozkład kalorii na posiłki UKŁADANE PRZEZ SOLVER — trzy, nie cztery.
 *
 * Słodkiej przekąski tu nie ma i to jest celowe: ona nie jest planowana,
 * tylko wpisywana ręcznie, a jej budżet jest odłożony z góry
 * (patrz `SWEET_SNACK` w `domain/diet/sweetSnack.ts`).
 */
export interface MealSplit {
  /** Obiad. */
  lunch: number
  /** Posiłek po pracy. */
  afternoon: number
  /** Kolacja. */
  dinner: number
}

export interface DietRestrictions
  extends Readonly<{
    style: DietStyle
    allergens: Allergen[]
    /** Tagi produktów/przepisów, których użytkownik nie chce jeść. */
    dislikedTags: string[]
    excludedProductIds: string[]
  }> {}

export interface Profile extends Syncable {
  name: string
  birthYear: number
  sex: Sex
  heightCm: number
  /** Waga startowa. Bieżąca waga zawsze pochodzi z `weightEntries`. */
  startWeightKg: number
  /** Znany % tkanki tłuszczowej → przełącza BMR na Katch-McArdle. */
  bodyFatPct?: number

  goal: Goal
  /** Wymagane dla goal === 'event'; plan liczony wstecz od tej daty. */
  eventDate?: IsoDate
  activityLevel: ActivityLevel
  experience: Experience
  equipment: Equipment[]
  /**
   * Dni, w które użytkowniczka MOŻE trenować.
   *
   * Ile z nich faktycznie wykorzystamy, wylicza `derivedWeeklySessions()`
   * z poziomu aktywności i doświadczenia — profil nie przechowuje osobnej
   * liczby treningów, żeby nie mogła rozjechać się z resztą danych.
   */
  availableDays: Weekday[]
  /** Budżet czasowy jednej sesji — 45 vs 90 min to inny plan przy tych samych dniach. */
  sessionMinutes: number
  emphasis: TrainingEmphasis
  /** Pytane tylko wtedy, gdy wśród sprzętu jest bieganie. */
  runBaseline?: RunBaseline
  /** Pytane tylko wtedy, gdy wśród sprzętu jest basen. */
  swimBaseline?: SwimBaseline

  diet: DietRestrictions
  cooking: { weekdayMinutes: number; prepStyle: PrepStyle }
  injuries: Injury[]

  mealSplit: MealSplit
  /** Ręczne nadpisanie celu kalorycznego. Null = licz automatycznie. */
  kcalOverride?: number | null

  createdAt: IsoTimestamp
}

// ────────────────────────────────────────────────── Pomiary (log)

export interface WeightEntry extends Syncable {
  date: IsoDate
  weightKg: number
  createdAt: IsoTimestamp
}

/** Wynik wygładzania EWMA — surowa waga plus trend. */
export interface WeightTrendPoint {
  date: IsoDate
  weightKg: number
  trendKg: number
}

/**
 * Obwody ciała w centymetrach.
 *
 * Osobny rekord, nie pola w `WeightEntry`: wagę wpisuje się codziennie, obwody
 * raz w tygodniu (w sobotę — patrz `WEEK_START_DAY`). Wspólna tabela zmusiłaby
 * do trzymania pustych kolumn w większości dni i psułaby wykres masy.
 *
 * Wszystkie miary są opcjonalne, bo nikt nie mierzy wszystkiego za każdym
 * razem. Zapis wymaga przynajmniej jednej — pusty rekord nie jest pomiarem.
 * Obwody są tu WYŁĄCZNIE historią: nie wchodzą do żadnego wyliczenia
 * kalorycznego ani do planu treningowego.
 */
export interface BodyMeasurement extends Syncable {
  date: IsoDate
  waistCm?: number
  hipsCm?: number
  chestCm?: number
  thighCm?: number
  armCm?: number
  notes?: string
  createdAt: IsoTimestamp
}

/** Klucze obwodów — jedno źródło prawdy dla formularza, wykresu i eksportu. */
export type BodyMetric = 'waistCm' | 'hipsCm' | 'chestCm' | 'thighCm' | 'armCm'

// ─────────────────────────────────────────── Trening — katalog

export type MovementPattern =
  | 'squat'
  | 'hinge'
  | 'horizontalPush'
  | 'verticalPush'
  | 'horizontalPull'
  | 'verticalPull'
  | 'core'
  | 'carry'
  | 'isolation'

export type MuscleGroup =
  | 'quads'
  | 'hamstrings'
  | 'glutes'
  | 'chest'
  | 'back'
  | 'shoulders'
  | 'biceps'
  | 'triceps'
  | 'calves'
  | 'abs'

export interface Exercise {
  id: string
  name: string
  pattern: MovementPattern
  primary: MuscleGroup[]
  secondary?: MuscleGroup[]
  /** Ćwiczenie dostępne, jeśli użytkownik ma KTÓRYKOLWIEK z tych sprzętów. */
  equipment: Equipment[]
  /** Ćwiczenie wykluczone, jeśli użytkownik ma KTÓRĄKOLWIEK z tych kontuzji. */
  contraindications: Injury[]
  minExperience: Experience
  cues: string[]
  /**
   * Materiał wizualny z licencji dopuszczającej redystrybucję
   * (free-exercise-db / public domain). Nigdy nie generujemy obrazków AI —
   * błędna technika w materiale instruktażowym to realne ryzyko kontuzji.
   */
  imageUrl?: string
}

// ─────────────────────────────────────────── Trening — plan

/**
 * `walk` (spacer) występuje WYŁĄCZNIE w logu, nigdy w planie — dlatego nie ma
 * odpowiadającego mu wariantu w `SessionPayload`. Generator nie planuje spacerów,
 * ale spacer z psem to realna aktywność, która powinna liczyć się do dystansów.
 * Wrzucenie go do biegania fałszowałoby statystyki biegowe.
 */
export type SessionType = 'strength' | 'run' | 'swim' | 'walk' | 'rest'

/** 3 tygodnie akumulacji + 1 deload. Progresja liniowa przez 12 tyg. nie działa. */
export type MesocyclePhase = 'accumulation' | 'deload' | 'taper'

export interface PlannedSet {
  reps: number
  /** Null dla ćwiczeń z masą własną lub gdy ciężar jeszcze nieznany. */
  weightKg: number | null
  /** Docelowe RPE — wejście do reguły progresji. */
  targetRpe: number
}

export interface PlannedExercise {
  exerciseId: string
  sets: PlannedSet[]
  restSec: number
  note?: string
}

/**
 * Ukierunkowanie sesji siłowej. Wpływa na dobór wzorców ruchowych i — co
 * ważniejsze — na reguły kolizji: po dniu nóg nie stawiamy mocnego biegu.
 */
export type SessionFocus = 'full' | 'upper' | 'lower' | 'push' | 'pull' | 'legs' | 'glutes'

export interface StrengthPayload {
  kind: 'strength'
  focus: SessionFocus
  exercises: PlannedExercise[]
  estimatedMinutes: number
}

export type HeartRateZone = 1 | 2 | 3 | 4 | 5

export interface RunPayload {
  kind: 'run'
  distanceM: number
  targetPaceSecPerKm: number
  durationSec: number
  zone: HeartRateZone
  /** np. „6×400 m / 90 s przerwy" — null dla biegu ciągłego. */
  intervals?: string | null
}

export type SwimStroke = 'freestyle' | 'breaststroke' | 'backstroke' | 'butterfly' | 'any'

export interface SwimPayload {
  kind: 'swim'
  distanceM: number
  stroke: SwimStroke
  sets: number
  restSec: number
}

export interface RestPayload {
  kind: 'rest'
  note?: string
}

export type SessionPayload = StrengthPayload | RunPayload | SwimPayload | RestPayload

export interface TrainingPlan extends Syncable {
  startDate: IsoDate
  weeks: number
  /** Kopia profilu z momentu generowania — plan musi być odtwarzalny. */
  profileSnapshot: Profile
  /** Rośnie przy każdej regeneracji; poprzednie wersje zostają (soft delete). */
  version: number
  status: 'active' | 'archived'
  /**
   * Przesunięcie rytmu bloków użyte przy generowaniu.
   *
   * Musi być zapisane, żeby ponowne dopasowanie planu po zmianie profilu
   * odtworzyło te same fazy. Bez tego korekta ustawień przestawiałaby deload
   * na inny tydzień. Brak pola w starszych rekordach znaczy zero.
   */
  blockOffsetWeeks?: number
  createdAt: IsoTimestamp
}

export interface PlannedSession extends Syncable {
  planId: Uuid
  /** 0-indeksowany. */
  weekIndex: number
  dayOfWeek: Weekday
  date: IsoDate
  type: SessionType
  phase: MesocyclePhase
  payload: SessionPayload
}

// ─────────────────────────────────────── Trening — log (append-only)

export type SessionStatus = 'done' | 'partial' | 'skipped'

export interface SessionLog extends Syncable {
  /** Null dla treningu poza planem. */
  plannedSessionId: Uuid | null
  date: IsoDate
  type: SessionType
  status: SessionStatus
  sessionRpe?: number
  durationMin?: number
  notes?: string
  createdAt: IsoTimestamp
}

/**
 * Log PER SERIA, nie per ćwiczenie.
 * Bez tej granularności nie ma progresji ani objętości treningowej.
 */
export interface SetLog extends Syncable {
  sessionLogId: Uuid
  exerciseId: string
  setIndex: number
  reps: number
  weightKg: number | null
  rpe?: number
  createdAt: IsoTimestamp
}

export interface CardioLog extends Syncable {
  sessionLogId: Uuid
  distanceM: number
  durationSec: number
  avgHr?: number
  createdAt: IsoTimestamp
}

// ─────────────────────────────────────────────── Dieta — katalog

/**
 * Jednostki. `piece` wymaga `gramsPerPiece`; `ml` wymaga `densityGPerMl`
 * do agregacji na liście zakupów.
 */
export type Unit = 'g' | 'ml' | 'piece' | 'tbsp' | 'tsp'

export interface Product {
  id: string
  name: string
  /** Jednostka, w której użytkownik myśli o produkcie (do listy zakupów). */
  displayUnit: Unit
  kcalPer100g: number
  proteinPer100g: number
  fatPer100g: number
  carbsPer100g: number
  gramsPerPiece?: number
  densityGPerMl?: number
  /**
   * Składnik dyskretny nie podlega dowolnemu skalowaniu — jajko to 1 szt.,
   * nigdy 0,7. To rozróżnienie decyduje o tym, czy jadłospis wygląda
   * jak jedzenie, czy jak wynik solvera.
   */
  discrete: boolean
  /** Krok zaokrąglania gramatury w gramach (mięso/kasze 10, tłuszcze/przyprawy 5). */
  roundToG: number
  /** Typowe opakowanie handlowe — nie kupisz 1,8 kg ryżu, kupisz 2 × 1 kg. */
  packSizeG?: number
  /** Produkt trafia do sekcji „zapas", nie na główną listę zakupów. */
  pantryStaple: boolean
  tags: string[]
  allergens: Allergen[]
  /** Style diety, w których produkt jest dopuszczalny. */
  dietStyles: DietStyle[]
  /** Kategoria na liście zakupów (nabiał, mięso, warzywa…). */
  shoppingCategory: string
}

/**
 * Pory posiłków w kolejności dnia.
 *
 * Realny rytm to trzy posiłki plus przekąska: obiad, posiłek po pracy,
 * słodka przekąska i kolacja. Śniadania NIE MA i to nie jest przeoczenie —
 * planowanie posiłku, którego nikt nie je, produkowało jedną czwartą
 * jadłospisu do wyrzucenia i zawyżało listę zakupów.
 *
 * `snack` (słodka przekąska) jest slotem SZCZEGÓLNYM: solver go nie układa,
 * bo nie da się z góry powiedzieć, co konkretnie wpadnie. Zamiast udawać, że
 * wiemy, odkładamy na niego stały budżet kaloryczny (`SWEET_SNACK`), a treść
 * wpisuje użytkowniczka. To ta sama zasada, co przy logowaniu odstępstw:
 * lepiej zaplanować miejsce na coś, co i tak się zdarzy, niż potem tłumaczyć
 * przekroczony bilans.
 */
export type MealSlot = 'lunch' | 'afternoon' | 'snack' | 'dinner'

export interface RecipeIngredient {
  productId: string
  baseGrams: number
  /**
   * Czy gramatura skaluje się z porcją. Ryż/kurczak/oliwa: tak.
   * Jajko/banan/kromka: nie — skalują się skokowo lub wcale.
   */
  scalable: boolean
}

export interface Recipe {
  id: string
  name: string
  /** Sloty, w których przepis ma sens. */
  slots: MealSlot[]
  ingredients: RecipeIngredient[]
  steps: string[]
  prepMinutes: number
  /** Nadaje się do gotowania na zapas (prepStyle === 'batch'). */
  batchFriendly: boolean
  tags: string[]
  dietStyles: DietStyle[]
  /** Dopuszczalny zakres mnożnika porcji przy skalowaniu przez solver. */
  minScale: number
  maxScale: number
}

// ───────────────────────────────────────────────── Dieta — plan

export interface MealIngredient {
  productId: string
  grams: number
  /** Liczba sztuk dla produktów dyskretnych (jajka, kromki, banany). */
  pieces?: number
}

export interface PlannedMeal extends Syncable {
  date: IsoDate
  slot: MealSlot
  recipeId: string
  /** Mnożnik porcji wyliczony przez solver. */
  scale: number
  /**
   * Gramatury zamrożone w momencie generowania — plan jest migawką, tak samo
   * jak `profileSnapshot` w planie treningowym. Odtwarzanie ich z `recipeId`
   * i `scale` rozjechałoby się z listą zakupów po każdej korekcie w katalogu
   * produktów, a użytkownik kupił już to, co plan pokazał.
   */
  ingredients: MealIngredient[]
  /** Zamrożone makro po zaokrągleniu gramatur — nie przeliczamy w UI. */
  computed: Macros
}

// ────────────────────────────────────── Dieta — log (append-only)

export interface Macros {
  kcal: number
  proteinG: number
  fatG: number
  carbsG: number
}

/**
 * `source: 'manual'` to obywatel pierwszej kategorii, nie wyjątek.
 * Bez logowania odstępstw kalorie na dashboardzie kłamią,
 * a adaptacyjny TDEE nie ma na czym się oprzeć.
 */
export interface MealLog extends Syncable {
  date: IsoDate
  slot: MealSlot
  plannedMealId: Uuid | null
  source: 'plan' | 'manual'
  /** Wymagane dla source === 'manual'. */
  label?: string
  macros: Macros
  createdAt: IsoTimestamp
}

// ──────────────────────────────────────────────── Lista zakupów

/**
 * Pozycja listy zakupów.
 *
 * Pokazujemy ilość FAKTYCZNIE POTRZEBNĄ, nie zaokrągloną do opakowań
 * handlowych. Zaokrąglanie w górę („1,8 kg ryżu → 2 × 1 kg") brzmiało wygodnie,
 * a w praktyce mieszało dwie różne informacje: ile potrzeba do jadłospisu i ile
 * trzeba kupić przy danej gramaturze opakowania. Druga zależy od sklepu, półki
 * i promocji — tego aplikacja nie wie, a przy zapasach w domu podpowiadała
 * kupowanie rzeczy, których kupować nie trzeba.
 */
export interface ShoppingItem {
  productId: string
  /** Sumaryczna potrzebna ilość w gramach (po konwersji jednostek). */
  totalG: number
  /** Ilość do wyświetlenia w jednostce produktu. */
  displayQty: number
  displayUnit: Unit
  category: string
  checked: boolean
}

export interface ShoppingList extends Syncable {
  weekStart: IsoDate
  items: ShoppingItem[]
  /** Przyprawy i produkty zapasowe — osobna sekcja. */
  pantryItems: ShoppingItem[]
  createdAt: IsoTimestamp
}

// ────────────────────────────────────────── Wyniki kalkulatorów

export interface CalcWarning {
  code:
    | 'kcalFloorApplied'
    | 'belowBmr'
    | 'underweightNoDeficit'
    | 'deficitCapped'
    | 'lowCarbs'
    | 'insufficientData'
  message: string
}

export interface NutritionTargets {
  bmi: number
  bmiCategory: 'underweight' | 'normal' | 'overweight' | 'obese'
  bmr: number
  bmrFormula: 'mifflin' | 'katch'
  tdee: number
  kcal: number
  macros: Macros
  warnings: CalcWarning[]
}
