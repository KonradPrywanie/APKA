import type { Recipe } from '@/domain/types'

/**
 * Baza przepisów. Docelowo 60–80 pozycji.
 *
 * Przepis, a nie pojedynczy produkt, jest jednostką, którą operuje solver.
 * Dobór luzem po produktach daje wyniki typu „203 g kurczaka + 31 g kaszy",
 * czyli matematycznie zgodne i praktycznie bezużyteczne.
 *
 * Dobór celowo różnicuje profile makroskładnikowe — solver potrzebuje
 * i pozycji wysokobiałkowych o niskim tłuszczu (tuńczyk, twaróg), i tłustych
 * (jajecznica, łosoś), i węglowodanowych (soczewica, makaron). Bez tej
 * rozpiętości nie da się trafić w makra przy różnych celach kalorycznych.
 *
 * **Preferencje gospodarstwa domowego** — zgłoszone przez użytkowniczkę
 * i wpisane w KATALOG, nie w profil. To rozróżnienie jest istotne: wykluczenia
 * w profilu dotyczą tylko nowo zakładanych profili, a te reguły mają
 * obowiązywać od zaraz, dla profilu już zapisanego w przeglądarce.
 *  - **Bez kalafiora.** Nie ma go w bazie i nie ma jak wejść — pilnuje tego
 *    `BANNED_INGREDIENT_TERMS` w `lib/catalog.ts`, więc dopisanie produktu
 *    przez nieuwagę nie wpuści go do jadłospisu.
 *  - **Z kasz tylko gryczana.** Zakaz dotyczy KASZ — pęczak, jaglana,
 *    jęczmienna, kuskus, bulgur nie wchodzą. Ryż i makaron są dozwolone
 *    i zostają w przepisach; ograniczenie mówi tylko, że gdy w daniu jest
 *    kasza, to jest to kasza gryczana.
 *  - **Ziemniaki chętnie i w dużych porcjach** — stąd trzy pozycje
 *    ziemniaczane i porcje 400 g, wyraźnie powyżej typowych 200–250 g.
 *
 * Sloty: `lunch` (obiad), `afternoon` (posiłek po pracy), `dinner` (kolacja).
 * Slotu `snack` w przepisach NIE MA — słodka przekąska jest wpisywana ręcznie
 * z odłożonego budżetu (patrz `domain/diet/sweetSnack.ts`).
 *
 * `scalable: false` zostawiamy tylko dla przypraw. Produkty dyskretne
 * (jajka, kromki, banany) są skalowalne — ich `roundToG` równa się masie
 * jednej sztuki, więc zaokrąglanie samo pilnuje całych jednostek.
 *
 * `minScale`/`maxScale` ograniczają skalowanie porcji — bez tego solver
 * zaproponuje 2,5× owsiankę, żeby dobić do kalorii.
 */
export const RECIPES: Recipe[] = [
  // ── Posiłki po pracy (lekkie, szybkie) ──────────────────────────────
  {
    id: 'oatmeal-banana-pb',
    name: 'Owsianka z bananem i masłem orzechowym',
    slots: ['afternoon'],
    ingredients: [
      { productId: 'oats', baseGrams: 60, scalable: true },
      { productId: 'milk-2', baseGrams: 250, scalable: true },
      { productId: 'banana', baseGrams: 120, scalable: true },
      { productId: 'peanut-butter', baseGrams: 15, scalable: true },
    ],
    steps: [
      'Płatki zalej mlekiem i podgrzewaj 4–5 minut, mieszając.',
      'Zdejmij z ognia, wmieszaj masło orzechowe.',
      'Banana pokrój i dodaj na wierzch.',
    ],
    prepMinutes: 8,
    batchFriendly: false,
    tags: ['śniadanie', 'słodkie', 'szybkie'],
    dietStyles: ['omnivore', 'vegetarian', 'pescatarian'],
    minScale: 0.7,
    maxScale: 1.6,
  },
  {
    id: 'scrambled-eggs-cheese',
    name: 'Jajecznica z pomidorem i serem',
    slots: ['afternoon', 'dinner'],
    ingredients: [
      { productId: 'egg', baseGrams: 165, scalable: true }, // 3 szt., skok co 55 g
      { productId: 'tomato', baseGrams: 130, scalable: true },
      { productId: 'gouda', baseGrams: 30, scalable: true },
      { productId: 'olive-oil', baseGrams: 5, scalable: true },
      { productId: 'salt', baseGrams: 1, scalable: false },
      { productId: 'pepper', baseGrams: 1, scalable: false },
    ],
    steps: [
      'Pomidora pokrój, podsmaż na oliwie 2 minuty.',
      'Wbij jajka, mieszaj do ścięcia.',
      'Zdejmij z ognia, wmieszaj starty ser. Dopraw solą i pieprzem.',
    ],
    prepMinutes: 12,
    batchFriendly: false,
    tags: ['śniadanie', 'szybkie', 'wysokobiałkowe', 'niskowęglowodanowe'],
    dietStyles: ['omnivore', 'vegetarian', 'pescatarian'],
    minScale: 0.7,
    maxScale: 1.7,
  },
  {
    id: 'quark-bread-tomato',
    name: 'Twaróg z chlebem żytnim i pomidorem',
    slots: ['afternoon'],
    ingredients: [
      { productId: 'quark-semi', baseGrams: 200, scalable: true },
      { productId: 'rye-bread', baseGrams: 80, scalable: true }, // 2 kromki
      { productId: 'tomato', baseGrams: 130, scalable: true },
      { productId: 'olive-oil', baseGrams: 5, scalable: true },
      { productId: 'pepper', baseGrams: 1, scalable: false },
    ],
    steps: [
      'Twaróg rozetrzyj widelcem z oliwą i pieprzem.',
      'Pomidora pokrój w kostkę i wmieszaj.',
      'Podawaj z chlebem.',
    ],
    prepMinutes: 6,
    batchFriendly: false,
    tags: ['śniadanie', 'szybkie', 'wysokobiałkowe'],
    dietStyles: ['omnivore', 'vegetarian', 'pescatarian'],
    minScale: 0.6,
    maxScale: 1.6,
  },
  {
    id: 'yogurt-almonds-banana',
    name: 'Jogurt grecki z migdałami i bananem',
    slots: ['afternoon'],
    ingredients: [
      { productId: 'greek-yogurt', baseGrams: 250, scalable: true },
      { productId: 'almonds', baseGrams: 25, scalable: true },
      { productId: 'banana', baseGrams: 120, scalable: true },
    ],
    steps: ['Jogurt przełóż do miski.', 'Dodaj pokrojonego banana i posiekane migdały.'],
    prepMinutes: 4,
    batchFriendly: false,
    tags: ['śniadanie', 'przekąska', 'szybkie', 'bez gotowania'],
    dietStyles: ['omnivore', 'vegetarian', 'pescatarian'],
    minScale: 0.6,
    maxScale: 1.7,
  },
  {
    id: 'pb-bread-banana',
    name: 'Kanapki z masłem orzechowym i bananem',
    slots: ['afternoon'],
    ingredients: [
      { productId: 'rye-bread', baseGrams: 80, scalable: true },
      { productId: 'peanut-butter', baseGrams: 30, scalable: true },
      { productId: 'banana', baseGrams: 120, scalable: true },
    ],
    steps: ['Kromki posmaruj masłem orzechowym.', 'Ułóż na nich pokrojonego banana.'],
    prepMinutes: 3,
    batchFriendly: false,
    tags: ['przekąska', 'szybkie', 'bez gotowania', 'słodkie'],
    dietStyles: ['omnivore', 'vegetarian', 'vegan', 'pescatarian'],
    minScale: 0.5,
    maxScale: 1.6,
  },
  {
    id: 'tuna-rye-tomato',
    name: 'Tuńczyk na chlebie żytnim z pomidorem',
    slots: ['afternoon', 'dinner'],
    ingredients: [
      { productId: 'tuna-canned', baseGrams: 120, scalable: true },
      { productId: 'rye-bread', baseGrams: 80, scalable: true },
      { productId: 'tomato', baseGrams: 130, scalable: true },
      { productId: 'olive-oil', baseGrams: 5, scalable: true },
      { productId: 'pepper', baseGrams: 1, scalable: false },
    ],
    steps: [
      'Tuńczyka odsącz i rozdrobnij widelcem z oliwą.',
      'Nałóż na kromki, na wierzch pomidor. Dopraw pieprzem.',
    ],
    prepMinutes: 5,
    batchFriendly: false,
    tags: ['przekąska', 'szybkie', 'bez gotowania', 'wysokobiałkowe', 'niskotłuszczowe'],
    dietStyles: ['omnivore', 'pescatarian'],
    minScale: 0.6,
    maxScale: 1.8,
  },

  // ── Obiady i kolacje ────────────────────────────────────────────────
  {
    id: 'chicken-rice-pepper',
    name: 'Kurczak z ryżem i papryką',
    slots: ['lunch', 'dinner'],
    ingredients: [
      { productId: 'chicken-breast', baseGrams: 150, scalable: true },
      { productId: 'rice-white', baseGrams: 80, scalable: true },
      { productId: 'bell-pepper', baseGrams: 150, scalable: true },
      { productId: 'olive-oil', baseGrams: 10, scalable: true },
      { productId: 'salt', baseGrams: 2, scalable: false },
      { productId: 'pepper', baseGrams: 1, scalable: false },
    ],
    steps: [
      'Ryż ugotuj według opakowania.',
      'Kurczaka pokrój w kostkę, obsmaż na oliwie 6–8 minut.',
      'Dodaj paprykę, duś kolejne 5 minut. Dopraw.',
    ],
    prepMinutes: 25,
    batchFriendly: true,
    tags: ['obiad', 'wysokobiałkowe'],
    dietStyles: ['omnivore'],
    minScale: 0.6,
    maxScale: 1.8,
  },
  {
    id: 'salmon-potato-zucchini',
    name: 'Łosoś z ziemniakami i cukinią',
    slots: ['lunch', 'dinner'],
    ingredients: [
      { productId: 'salmon', baseGrams: 150, scalable: true },
      { productId: 'potato', baseGrams: 400, scalable: true },
      { productId: 'zucchini', baseGrams: 200, scalable: true },
      { productId: 'olive-oil', baseGrams: 10, scalable: true },
      { productId: 'salt', baseGrams: 2, scalable: false },
    ],
    steps: [
      'Ziemniaki ugotuj lub upiecz.',
      'Łososia i cukinię ułóż na blasze, skrop oliwą.',
      'Piecz 18 minut w 200 °C.',
    ],
    prepMinutes: 35,
    batchFriendly: true,
    tags: ['obiad', 'ryba', 'omega3'],
    dietStyles: ['omnivore', 'pescatarian'],
    minScale: 0.6,
    maxScale: 1.6,
  },
  {
    id: 'pasta-turkey-tomatoes',
    name: 'Makaron z indykiem i pomidorami',
    slots: ['lunch', 'dinner'],
    ingredients: [
      { productId: 'pasta-wholegrain', baseGrams: 90, scalable: true },
      { productId: 'turkey-breast', baseGrams: 150, scalable: true },
      { productId: 'tomatoes-canned', baseGrams: 200, scalable: true },
      { productId: 'olive-oil', baseGrams: 10, scalable: true },
      { productId: 'garlic', baseGrams: 10, scalable: false },
      { productId: 'salt', baseGrams: 2, scalable: false },
    ],
    steps: [
      'Makaron ugotuj al dente.',
      'Indyka pokrój, obsmaż na oliwie z czosnkiem.',
      'Dolej pomidory, duś 10 minut. Połącz z makaronem.',
    ],
    prepMinutes: 25,
    batchFriendly: true,
    tags: ['obiad', 'wysokobiałkowe'],
    dietStyles: ['omnivore'],
    minScale: 0.6,
    maxScale: 1.8,
  },
  {
    id: 'lentils-carrot-buckwheat',
    name: 'Soczewica z marchewką i kaszą gryczaną',
    slots: ['lunch', 'dinner'],
    ingredients: [
      { productId: 'red-lentils', baseGrams: 100, scalable: true },
      { productId: 'carrot', baseGrams: 150, scalable: true },
      { productId: 'buckwheat', baseGrams: 50, scalable: true },
      { productId: 'olive-oil', baseGrams: 10, scalable: true },
      { productId: 'garlic', baseGrams: 10, scalable: false },
      { productId: 'salt', baseGrams: 2, scalable: false },
    ],
    steps: [
      'Soczewicę i kaszę gryczaną ugotuj osobno.',
      'Marchewkę pokrój, podduś na oliwie z czosnkiem 8 minut.',
      'Wszystko połącz, dopraw.',
    ],
    prepMinutes: 30,
    batchFriendly: true,
    tags: ['obiad', 'roślinne', 'węglowodanowe'],
    dietStyles: ['omnivore', 'vegetarian', 'vegan', 'pescatarian'],
    minScale: 0.6,
    maxScale: 1.7,
  },
  {
    id: 'chickpea-spinach-buckwheat',
    name: 'Ciecierzyca ze szpinakiem i kaszą gryczaną',
    slots: ['lunch', 'dinner'],
    ingredients: [
      { productId: 'chickpeas-canned', baseGrams: 240, scalable: true },
      { productId: 'spinach', baseGrams: 150, scalable: true },
      { productId: 'buckwheat', baseGrams: 70, scalable: true },
      { productId: 'olive-oil', baseGrams: 10, scalable: true },
      { productId: 'garlic', baseGrams: 10, scalable: false },
      { productId: 'salt', baseGrams: 2, scalable: false },
    ],
    steps: [
      'Kaszę ugotuj według opakowania.',
      'Czosnek zeszklij na oliwie, dodaj ciecierzycę i szpinak.',
      'Duś 5 minut, połącz z kaszą.',
    ],
    prepMinutes: 25,
    batchFriendly: true,
    tags: ['obiad', 'roślinne'],
    dietStyles: ['omnivore', 'vegetarian', 'vegan', 'pescatarian'],
    minScale: 0.6,
    maxScale: 1.7,
  },
  {
    id: 'tofu-veg-rice',
    name: 'Tofu z warzywami i ryżem',
    slots: ['lunch', 'dinner'],
    ingredients: [
      { productId: 'tofu', baseGrams: 200, scalable: true },
      { productId: 'bell-pepper', baseGrams: 150, scalable: true },
      { productId: 'zucchini', baseGrams: 150, scalable: true },
      { productId: 'rice-white', baseGrams: 70, scalable: true },
      { productId: 'olive-oil', baseGrams: 10, scalable: true },
      { productId: 'garlic', baseGrams: 10, scalable: false },
      { productId: 'salt', baseGrams: 2, scalable: false },
    ],
    steps: [
      'Ryż ugotuj według opakowania.',
      'Tofu pokrój w kostkę, obsmaż na oliwie do zbrązowienia.',
      'Dodaj warzywa i czosnek, smaż 6 minut. Połącz z ryżem.',
    ],
    prepMinutes: 25,
    batchFriendly: true,
    tags: ['obiad', 'roślinne'],
    dietStyles: ['omnivore', 'vegetarian', 'vegan', 'pescatarian'],
    minScale: 0.6,
    maxScale: 1.7,
  },
  {
    id: 'tofu-scramble-spinach',
    name: 'Tofucznica ze szpinakiem',
    slots: ['afternoon', 'dinner'],
    ingredients: [
      { productId: 'tofu', baseGrams: 200, scalable: true },
      { productId: 'spinach', baseGrams: 100, scalable: true },
      { productId: 'rye-bread', baseGrams: 80, scalable: true },
      { productId: 'olive-oil', baseGrams: 10, scalable: true },
      { productId: 'garlic', baseGrams: 5, scalable: false },
      { productId: 'salt', baseGrams: 1, scalable: false },
    ],
    steps: [
      'Tofu rozkrusz widelcem, wrzuć na rozgrzaną oliwę.',
      'Smaż 5 minut, dodaj szpinak i czosnek.',
      'Podawaj z chlebem.',
    ],
    prepMinutes: 12,
    batchFriendly: false,
    tags: ['śniadanie', 'roślinne', 'szybkie'],
    dietStyles: ['omnivore', 'vegetarian', 'vegan', 'pescatarian'],
    minScale: 0.6,
    maxScale: 1.7,
  },
  // ── Pozycje chude i bardzo wysokobiałkowe ───────────────────────────
  // Bez nich solver nie potrafi obsłużyć ostrego deficytu: przy 95 kg
  // na redukcji cel to ~38% kalorii z białka, czego nie da się osiągnąć
  // przepisami ze skrobią w każdym posiłku.
  {
    id: 'chicken-veg-nostarch',
    name: 'Kurczak z warzywami',
    slots: ['lunch', 'dinner'],
    ingredients: [
      { productId: 'chicken-breast', baseGrams: 200, scalable: true },
      { productId: 'zucchini', baseGrams: 200, scalable: true },
      { productId: 'bell-pepper', baseGrams: 150, scalable: true },
      { productId: 'olive-oil', baseGrams: 5, scalable: true },
      { productId: 'garlic', baseGrams: 10, scalable: false },
      { productId: 'salt', baseGrams: 2, scalable: false },
      { productId: 'pepper', baseGrams: 1, scalable: false },
    ],
    steps: [
      'Kurczaka pokrój w kostkę, obsmaż na oliwie 7 minut.',
      'Dodaj cukinię, paprykę i czosnek, duś 6 minut.',
      'Dopraw solą i pieprzem.',
    ],
    prepMinutes: 20,
    batchFriendly: true,
    tags: ['obiad', 'wysokobiałkowe', 'niskowęglowodanowe'],
    dietStyles: ['omnivore'],
    minScale: 0.6,
    maxScale: 1.8,
  },
  {
    id: 'quark-yogurt-spinach',
    name: 'Twaróg z jogurtem i szpinakiem',
    slots: ['afternoon'],
    ingredients: [
      { productId: 'quark-semi', baseGrams: 250, scalable: true },
      { productId: 'greek-yogurt', baseGrams: 150, scalable: true },
      { productId: 'spinach', baseGrams: 100, scalable: true },
      { productId: 'pepper', baseGrams: 1, scalable: false },
    ],
    steps: [
      'Twaróg rozetrzyj z jogurtem.',
      'Szpinak posiekaj i wmieszaj. Dopraw pieprzem.',
    ],
    prepMinutes: 5,
    batchFriendly: false,
    tags: ['śniadanie', 'przekąska', 'wysokobiałkowe', 'niskowęglowodanowe', 'bez gotowania'],
    dietStyles: ['omnivore', 'vegetarian', 'pescatarian'],
    minScale: 0.6,
    maxScale: 1.8,
  },
  {
    id: 'turkey-buckwheat-spinach',
    name: 'Indyk z kaszą gryczaną i szpinakiem',
    slots: ['lunch', 'dinner'],
    ingredients: [
      { productId: 'turkey-breast', baseGrams: 180, scalable: true },
      { productId: 'buckwheat', baseGrams: 60, scalable: true },
      { productId: 'spinach', baseGrams: 150, scalable: true },
      { productId: 'olive-oil', baseGrams: 5, scalable: true },
      { productId: 'garlic', baseGrams: 10, scalable: false },
      { productId: 'salt', baseGrams: 2, scalable: false },
    ],
    steps: [
      'Kaszę gryczaną ugotuj według opakowania.',
      'Indyka pokrój, obsmaż na oliwie 8 minut.',
      'Dodaj szpinak i czosnek, duś 3 minuty. Połącz z kaszą.',
    ],
    prepMinutes: 22,
    batchFriendly: true,
    tags: ['obiad', 'wysokobiałkowe', 'niskotłuszczowe'],
    dietStyles: ['omnivore'],
    minScale: 0.6,
    maxScale: 1.8,
  },

  // ── Pozycje wegańskie o wysokiej gęstości białka ────────────────────
  // Białko roślinne jest z natury mniej gęste kalorycznie. Bez tych dwóch
  // pozycji ścieżka wegańska nie dobija do celu białkowego przy żadnej
  // kaloryczności — brakowało jej ~25%.
  {
    id: 'tofu-lentils-spinach',
    name: 'Tofu z soczewicą i szpinakiem',
    slots: ['lunch', 'dinner'],
    ingredients: [
      { productId: 'tofu', baseGrams: 200, scalable: true },
      { productId: 'red-lentils', baseGrams: 80, scalable: true },
      { productId: 'spinach', baseGrams: 150, scalable: true },
      { productId: 'olive-oil', baseGrams: 5, scalable: true },
      { productId: 'garlic', baseGrams: 10, scalable: false },
      { productId: 'salt', baseGrams: 2, scalable: false },
    ],
    steps: [
      'Soczewicę ugotuj do miękkości (12 minut).',
      'Tofu pokrój w kostkę, obsmaż na oliwie z czosnkiem.',
      'Dodaj szpinak i soczewicę, duś 4 minuty.',
    ],
    prepMinutes: 25,
    batchFriendly: true,
    tags: ['obiad', 'roślinne', 'wysokobiałkowe'],
    dietStyles: ['omnivore', 'vegetarian', 'vegan', 'pescatarian'],
    minScale: 0.6,
    maxScale: 1.8,
  },
  {
    id: 'tofu-pepper-snack',
    name: 'Tofu marynowane z papryką',
    slots: ['afternoon'],
    ingredients: [
      { productId: 'tofu', baseGrams: 200, scalable: true },
      { productId: 'bell-pepper', baseGrams: 100, scalable: true },
      { productId: 'olive-oil', baseGrams: 5, scalable: true },
      { productId: 'garlic', baseGrams: 5, scalable: false },
      { productId: 'pepper', baseGrams: 1, scalable: false },
    ],
    steps: [
      'Tofu pokrój w kostkę, zamarynuj w oliwie z czosnkiem i pieprzem.',
      'Podawaj z pokrojoną papryką.',
    ],
    prepMinutes: 6,
    batchFriendly: true,
    tags: ['przekąska', 'roślinne', 'wysokobiałkowe', 'bez gotowania'],
    dietStyles: ['omnivore', 'vegetarian', 'vegan', 'pescatarian'],
    minScale: 0.6,
    maxScale: 1.8,
  },

  // ── Ziemniaczane ────────────────────────────────────────────────────
  // Ziemniaki są tu ulubionym węglowodanem, więc porcje są duże (400 g
  // zamiast typowych 200–250 g) i mają własne trzy pozycje. To nie jest
  // ustępstwo dietetyczne: 400 g ziemniaków to ~310 kcal, czyli tyle samo
  // co 90 g suchej kaszy, tylko z większą objętością i lepszą sytością.
  {
    id: 'chicken-potato-carrot',
    name: 'Kurczak z ziemniakami i marchewką',
    slots: ['lunch', 'dinner'],
    ingredients: [
      { productId: 'chicken-breast', baseGrams: 160, scalable: true },
      { productId: 'potato', baseGrams: 400, scalable: true },
      { productId: 'carrot', baseGrams: 150, scalable: true },
      { productId: 'olive-oil', baseGrams: 10, scalable: true },
      { productId: 'garlic', baseGrams: 10, scalable: false },
      { productId: 'salt', baseGrams: 2, scalable: false },
      { productId: 'pepper', baseGrams: 1, scalable: false },
    ],
    steps: [
      'Ziemniaki pokrój na cząstki, ugotuj lub upiecz 25 minut.',
      'Kurczaka pokrój, obsmaż na oliwie z czosnkiem 8 minut.',
      'Marchewkę zetrzyj lub podduś. Dopraw solą i pieprzem.',
    ],
    prepMinutes: 35,
    batchFriendly: true,
    tags: ['obiad', 'wysokobiałkowe', 'ziemniaki'],
    dietStyles: ['omnivore'],
    minScale: 0.6,
    maxScale: 1.8,
  },
  {
    id: 'potato-quark-spinach',
    name: 'Ziemniaki z twarogiem i szpinakiem',
    slots: ['afternoon', 'dinner'],
    ingredients: [
      { productId: 'potato', baseGrams: 400, scalable: true },
      { productId: 'quark-semi', baseGrams: 200, scalable: true },
      { productId: 'spinach', baseGrams: 100, scalable: true },
      { productId: 'olive-oil', baseGrams: 5, scalable: true },
      { productId: 'salt', baseGrams: 2, scalable: false },
      { productId: 'pepper', baseGrams: 1, scalable: false },
    ],
    steps: [
      'Ziemniaki ugotuj w mundurkach.',
      'Twaróg rozetrzyj z oliwą, wmieszaj posiekany szpinak.',
      'Podawaj obok gorących ziemniaków. Dopraw.',
    ],
    prepMinutes: 30,
    batchFriendly: true,
    tags: ['kolacja', 'wysokobiałkowe', 'ziemniaki'],
    dietStyles: ['omnivore', 'vegetarian', 'pescatarian'],
    minScale: 0.6,
    maxScale: 1.7,
  },
  {
    id: 'turkey-potato-zucchini',
    name: 'Indyk z ziemniakami i cukinią',
    slots: ['lunch', 'dinner'],
    ingredients: [
      { productId: 'turkey-breast', baseGrams: 170, scalable: true },
      { productId: 'potato', baseGrams: 400, scalable: true },
      { productId: 'zucchini', baseGrams: 200, scalable: true },
      { productId: 'olive-oil', baseGrams: 10, scalable: true },
      { productId: 'salt', baseGrams: 2, scalable: false },
    ],
    steps: [
      'Ziemniaki i cukinię pokrój, ułóż na blasze, skrop oliwą.',
      'Piecz 25 minut w 200 °C.',
      'Indyka obsmaż na patelni 8 minut, dopraw solą.',
    ],
    prepMinutes: 35,
    batchFriendly: true,
    tags: ['obiad', 'wysokobiałkowe', 'niskotłuszczowe', 'ziemniaki'],
    dietStyles: ['omnivore'],
    minScale: 0.6,
    maxScale: 1.8,
  },
]

export const RECIPES_BY_ID: ReadonlyMap<string, Recipe> = new Map(RECIPES.map((r) => [r.id, r]))
