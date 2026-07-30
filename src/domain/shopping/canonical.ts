import { normalize } from '../text'

/**
 * Ujednolicanie nazw składników na liście zakupów.
 *
 * Arkusz przepisów pisało kilku ludzi i przez sto pięćdziesiąt pozycji ta sama
 * rzecz nazywa się różnie: „Oliwa" i „Oliwa z oliwek", „Ziemniak"
 * i „Ziemniaki", „Jajko" i „Jajko ugotowane", „Pierś z kurczaka" i „Pierś
 * z kurczaka grillowana". Na liście zakupów robiły z tego dwie osobne pozycje,
 * każda z połową tygodniowej ilości — czyli dokładnie to, czego lista zakupów
 * ma nie robić.
 *
 * DLACZEGO TABELA, A NIE REGUŁA
 *
 * Kuszące jest obcięcie końcówek („ugotowany", „pieczony", „mrożony") i zwinięcie
 * liczby mnogiej. Tylko że część takich określeń zmienia PRODUKT, nie stan:
 *
 *  - „Ryż ugotowany 150 g" a „Ryż basmati 60 g" — ta sama rzecz w innej fazie,
 *    ale ugotowany waży prawie trzy razy tyle. Zsumowane dałyby ilość, której
 *    nikt nie kupi. To samo z ciecierzycą.
 *  - „Łosoś wędzony" a „Łosoś świeży filet", „Kurczak wędzony" a „Pierś
 *    z kurczaka" — inne półki, inna cena, inne danie.
 *  - „Ogórek kiszony", „Ogórek konserwowy", „Ogórek świeży" — trzy różne słoiki
 *    i jedno warzywo.
 *  - „Pomidory suszone" i „Pomidory krojone" (puszka) to nie „Pomidor".
 *  - „Szpinak mrożony" a „Szpinak świeży" — kostka a torebka.
 *
 * Reguła morfologiczna scaliłaby to wszystko po cichu. Dlatego grupy są
 * WYPISANE i przejrzane pod wszystkie 268 nazw składników z arkusza; nazwa,
 * której tu nie ma, zostaje sobą.
 */

interface CanonicalGroup {
  /** Nazwa pokazywana na liście — jedna z wariantów, ta najbardziej konkretna. */
  canonical: string
  /** Warianty scalane do niej. Kanoniczną też można tu wpisać, nie zaszkodzi. */
  variants: readonly string[]
}

const GROUPS: readonly CanonicalGroup[] = [
  // ── Prośby użytkowniczki, wprost z nazwy
  { canonical: 'Oliwa z oliwek', variants: ['Oliwa'] },
  { canonical: 'Ziemniaki', variants: ['Ziemniak', 'Ziemniaki podgotowane'] },
  { canonical: 'Jajko', variants: ['Jajka', 'Jajko ugotowane'] },
  {
    canonical: 'Pierś z kurczaka',
    variants: ['Pierś z kurczaka grillowana', 'Pierś z kurczaka gotowana', 'Grillowany kurczak'],
    // „Pierś z kurczaka wędzona" i „Kurczak wędzony" NIE wchodzą: wędzone mięso
    // jest z innej półki i do innego dania.
  },

  // ── Mięso i ryby
  { canonical: 'Pierś z indyka', variants: ['Pierś z indyka pieczona'] },
  {
    canonical: 'Mielony indyk',
    variants: ['Mielona pierś z indyka', 'Mielone mięso z indyka'],
  },
  {
    canonical: 'Mielona wołowina chuda',
    variants: ['Mięso mielone wołowe chude'],
  },
  { canonical: 'Łosoś świeży filet', variants: ['Łosoś świeży'] },
  { canonical: 'Krewetki', variants: ['Krewetki królewskie'] },
  { canonical: 'Schab chudy', variants: ['Schab chudy bez kości'] },

  // ── Warzywa i owoce
  { canonical: 'Ogórek świeży', variants: ['Ogórek'] },
  { canonical: 'Pomidorki koktajlowe', variants: ['Pomidorki'] },
  {
    canonical: 'Papryka',
    variants: ['Papryka czerwona', 'Papryka żółta', 'Papryka czerwona/zielona'],
    // Kolor papryki nie zmienia zakupu; „papryka słodka/wędzona/ostra"
    // wypada wcześniej, jako przyprawa (`isSeasoning`).
  },
  { canonical: 'Cukinia', variants: ['Cukinia duża'] },
  { canonical: 'Brokuł', variants: ['Brokuł ugotowany'] },
  { canonical: 'Burak', variants: ['Burak gotowany', 'Buraczki gotowane'] },
  { canonical: 'Szpinak świeży', variants: ['Szpinak'] },
  { canonical: 'Groszek zielony', variants: ['Groszek'] },
  { canonical: 'Fasola czerwona', variants: ['Czerwona fasola'] },
  { canonical: 'Koper świeży', variants: ['Koper'] },
  { canonical: 'Jabłko', variants: ['Jabłko duże', 'Jabłko pieczone'] },
  { canonical: 'Banan', variants: ['Banan dojrzały', 'Banan mrożony'] },
  { canonical: 'Maliny', variants: ['Maliny świeże/mrożone'] },
  {
    canonical: 'Borówki',
    variants: ['Borówki świeże', 'Jagody', 'Jagody / Borówki'],
    // Sam arkusz pisze „Jagody / Borówki", więc traktuje je jak jedno.
  },

  // ── Nabiał
  { canonical: 'Mleko 1.5%', variants: ['Mleko'] },
  { canonical: 'Maślanka naturalna', variants: ['Maślanka'] },
  { canonical: 'Kefir 2%', variants: ['Kefir 2% tłuszczu'] },
  { canonical: 'Jogurt naturalny', variants: ['Jogurt'] },
  { canonical: 'Feta lekka', variants: ['Feta', 'Ser feta', 'Ser feta lekka'] },
  {
    canonical: 'Mozzarella light',
    variants: ['Mozzarella', 'Ser mozzarella', 'Mozzarella wiórki'],
  },
  { canonical: 'Ser żółty lekki', variants: ['Ser lekki'] },
  { canonical: 'Serek lekki do smarowania', variants: ['Serek do smarowania lekki'] },

  // ── Pieczywo
  {
    canonical: 'Chleb razowy',
    variants: ['Chleb', 'Chleb żytni', 'Chleb żytni razowy'],
    /**
     * Cztery zapisy tego samego bochenka. Na liście stały jako cztery pozycje
     * po jednej–trzech kromkach, a kupuje się jeden chleb na tydzień. Nazwa
     * z przepisu nie ginie — widać ją w karcie posiłku i w rozwinięciu „z czego
     * to jest" przy pozycji.
     */
  },
  {
    canonical: 'Pieczywo chrupkie',
    variants: ['Chleb chrupki', 'Chleb chrupki razowy', 'Chleb chrupki żytni'],
    // Osobno od chleba i pod nazwą bez słowa „chleb": to inny produkt, innej
    // wagi, i nie chcemy przy nim przeliczenia na kromki (`breadSlices`).
  },

  // ── Sypkie, konserwy, dodatki
  { canonical: 'Passata pomidorowa', variants: ['Passata', 'Przecier pomidorowy'] },
  { canonical: 'Bulion warzywny', variants: ['Bulion'] },
  { canonical: 'Mleczko kokosowe lekkie', variants: ['Mleczko kokosowe'] },
  { canonical: 'Pesto zielone bazyliowe', variants: ['Pesto zielone'] },
  { canonical: 'Płatki owsiane', variants: ['Płatki owsiane zmielone'] },
  { canonical: 'Płatki migdałów', variants: ['Płatki migdałowe'] },
  { canonical: 'Słonecznik łuskany', variants: ['Słonecznik'] },
  { canonical: 'Kakao ciemne', variants: ['Kakao'] },
  { canonical: 'Ryż dziki', variants: ['Ryż dziki lub basmati'] },
  {
    canonical: 'Odżywka białkowa',
    variants: ['Odżywka białkowa WPC', 'Odżywka białkowa lub mąka'],
  },
  {
    canonical: 'Ciecierzyca gotowana',
    variants: ['Ciecierzyca ugotowana'],
    // Sucha „Ciecierzyca" zostaje osobno — po ugotowaniu waży dwa i pół raza tyle.
  },
]

/**
 * Wszystkie nazwy wymienione w tabeli — kanoniczne i warianty.
 *
 * Eksportowane dla testu, który sprawdza je o arkusz: wariant z literówką nie
 * rzuca wyjątku, tylko po cichu nic nie scala, więc jedyną obroną jest
 * porównanie z danymi.
 */
export const CANONICAL_NAMES: readonly string[] = GROUPS.flatMap((group) => [
  group.canonical,
  ...group.variants,
])

/** Wariant (znormalizowany) → nazwa kanoniczna. */
const CANONICAL_BY_VARIANT: ReadonlyMap<string, string> = new Map(
  GROUPS.flatMap((group) =>
    [group.canonical, ...group.variants].map(
      (variant) => [normalize(variant), group.canonical] as const,
    ),
  ),
)

/**
 * Nazwa pod jaką składnik trafia na listę zakupów.
 *
 * Nazwy spoza tabeli wracają bez zmian — łączenie „po podobieństwie" sumowałoby
 * rzeczy, których nikt nie kazał łączyć.
 */
export function canonicalIngredientName(name: string): string {
  return CANONICAL_BY_VARIANT.get(normalize(name)) ?? name
}

/**
 * Czy składnik ma wypaść z listy zakupów.
 *
 * Czosnek bez gramatury („do smaku", w czternastu przepisach) — prośba
 * użytkowniczki i widać, skąd się wzięła: pozycja „Czosnek — do smaku" nie mówi
 * nic, czego kupujący nie wie. Czosnek ZWAŻONY (arkusz podaje też „2 ząbki")
 * zostaje, bo to konkretna sztuka do kupienia.
 *
 * Reguła jest wąska świadomie: dotyczy czosnku, nie wszystkich pozycji bez
 * gramatury. Koper, szczypiorek, natka czy sałata „do smaku" to nadal pęczek,
 * którego może w domu nie być.
 */
export function dropFromShoppingList(ingredient: { name: string; amount: number | null }): boolean {
  if (ingredient.amount !== null) return false
  const text = normalize(ingredient.name)
  return text === 'czosnek' || text.startsWith('czosnek ')
}

/**
 * Średnia waga kromki chleba.
 *
 * Arkusz podaje chleb w gramach (30–80 g na porcję), a w sklepie i na desce
 * liczy się kromkami. 35 g to kromka chleba żytniego/razowego z krojonego
 * bochenka — arkuszowe porcje 30, 40 i 70 g wychodzą wtedy na jedną, jedną
 * i dwie kromki, czyli tak, jak te przepisy są napisane.
 */
export const BREAD_SLICE_G = 35

/**
 * Ile kromek to podana ilość chleba — albo `null`, gdy przeliczenie nie ma sensu.
 *
 * Pieczywo chrupkie jest wyłączone: jego „kromka" waży około dziesięciu gramów,
 * więc ta sama liczba wprowadzałaby w błąd. Bułki i tortille też nie są krojone
 * na kromki. Zaokrąglamy do połówek, bo pół kromki to realna porcja, a 1,7
 * kromki nie jest.
 */
export function breadSlices(item: { name: string; amount: number | null; unit: string }): number | null {
  if (item.amount === null || item.unit !== 'g') return null

  const words = normalize(item.name).split(/[\s,()/]+/).filter(Boolean)
  if (!words.includes('chleb')) return null
  if (words.includes('chrupki') || words.includes('chrupkie')) return null

  const slices = Math.round((item.amount / BREAD_SLICE_G) * 2) / 2
  return slices > 0 ? slices : null
}
