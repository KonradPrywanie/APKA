import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import type { ShoppingItem } from '@/domain/types'
import { groupByCategory } from '@/domain/shopping/aggregate'
import { formatAmount } from '@/domain/shopping/units'
import { addDays, startOfWeek, todayIso } from '@/domain/dates'
import { dietRepo } from '@/db/dietRepo'
import { shoppingRepo } from '@/db/shoppingRepo'
import { PRODUCTS_BY_ID } from '@/lib/catalog'
import { formatDayMonth } from '@/lib/format'
import { Badge, Button, Callout, Card, Checkbox, SectionTitle, Spinner } from '@/components/ui'
import { Screen, ScreenHeader } from '@/app/AppShell'

export function ShoppingScreen() {
  const [weekOffset, setWeekOffset] = useState(0)
  const weekStart = startOfWeek(addDays(todayIso(), weekOffset * 7))

  const data = useLiveQuery(async () => {
    const [list, hasMeals] = await Promise.all([
      shoppingRepo.forWeek(weekStart),
      dietRepo.hasWeek(weekStart),
    ])
    return { list, hasMeals }
  }, [weekStart])

  if (!data) return <Spinner />

  /**
   * Tydzień zakupowy liczy się od SOBOTY do piątku — tak samo jak tydzień
   * planu i jadłospisu. Nazwy dni są w etykiecie obok dat, bo sama para
   * „1 sie – 7 sie" nie mówi, że lista otwiera się w weekend, a to decyduje
   * o tym, kiedy trzeba pójść do sklepu.
   */
  const weekLabel = `sob ${formatDayMonth(weekStart)} – pt ${formatDayMonth(addDays(weekStart, 6))}`

  return (
    <Screen>
      <ScreenHeader
        title="Lista zakupów"
        subtitle={weekLabel}
        action={
          <div className="flex gap-1 print:hidden">
            <Button variant="ghost" onClick={() => setWeekOffset((v) => v - 1)}>
              ‹
            </Button>
            <Button variant="ghost" onClick={() => setWeekOffset((v) => v + 1)}>
              ›
            </Button>
          </div>
        }
      />

      {!data.hasMeals ? (
        <Callout tone="warn" title="Brak jadłospisu na ten tydzień">
          Lista zakupów wynika z jadłospisu. Wygeneruj go najpierw w zakładce Dieta.
        </Callout>
      ) : !data.list ? (
        <Card>
          <SectionTitle hint="Ilości są sumowane z całego tygodnia i zaokrąglane w górę do pełnych opakowań handlowych.">
            Lista nie została jeszcze zbudowana
          </SectionTitle>
          <BuildButton weekStart={weekStart} label="Zbuduj listę zakupów" />
        </Card>
      ) : (
        <>
          <ListProgress items={[...data.list.items, ...data.list.pantryItems]} />

          {groupByCategory(data.list.items).map((group) => (
            <Card key={group.category}>
              <SectionTitle>{group.category}</SectionTitle>
              <div className="grid">
                {group.items.map((item) => (
                  <ItemRow key={item.productId} listId={data.list!.id} item={item} />
                ))}
              </div>
            </Card>
          ))}

          {data.list.pantryItems.length > 0 && (
            <Card>
              <SectionTitle hint="Rzeczy, które zwykle są w domu. Sprawdź, czy nie kończą się zapasy.">
                Zapas i przyprawy
              </SectionTitle>
              <div className="grid">
                {data.list.pantryItems.map((item) => (
                  <ItemRow key={item.productId} listId={data.list!.id} item={item} />
                ))}
              </div>
            </Card>
          )}

          <div className="grid gap-2 print:hidden">
            <Button variant="ghost" onClick={() => window.print()}>
              Wydrukuj lub zapisz jako PDF
            </Button>
            <BuildButton weekStart={weekStart} label="Przebuduj z jadłospisu" ghost />
            <Button variant="ghost" onClick={() => shoppingRepo.clearChecks(data.list!.id)}>
              Odznacz wszystko
            </Button>
          </div>
        </>
      )}
    </Screen>
  )
}

function ItemRow({ listId, item }: { listId: string; item: ShoppingItem }) {
  const product = PRODUCTS_BY_ID.get(item.productId)
  const amount = product ? formatAmount(item.totalG, product) : `${item.totalG} g`
  const packs =
    item.packs !== undefined && product?.packSizeG
      ? `${item.packs} × ${formatAmount(product.packSizeG, product)}`
      : undefined

  return (
    <Checkbox
      checked={item.checked}
      onChange={(checked) => shoppingRepo.toggleItem(listId, item.productId, checked)}
      label={
        <span className="flex items-baseline justify-between gap-3">
          <span>{product?.name ?? item.productId}</span>
          <span className="shrink-0 text-sm text-[var(--color-text-dim)]">{amount}</span>
        </span>
      }
      hint={packs ? `do kupienia: ${packs}` : undefined}
    />
  )
}

function ListProgress({ items }: { items: readonly ShoppingItem[] }) {
  const done = items.filter((i) => i.checked).length
  return (
    <div className="flex items-center justify-between">
      <p className="text-sm text-[var(--color-text-dim)]">
        {done} z {items.length} pozycji
      </p>
      {done === items.length && items.length > 0 && <Badge tone="ok">wszystko kupione</Badge>}
    </div>
  )
}

function BuildButton({
  weekStart,
  label,
  ghost = false,
}: {
  weekStart: string
  label: string
  ghost?: boolean
}) {
  const [busy, setBusy] = useState(false)
  return (
    <Button
      variant={ghost ? 'ghost' : 'primary'}
      className="w-full"
      disabled={busy}
      onClick={async () => {
        setBusy(true)
        try {
          await shoppingRepo.build(weekStart)
        } finally {
          setBusy(false)
        }
      }}
    >
      {busy ? 'Budowanie…' : label}
    </Button>
  )
}
