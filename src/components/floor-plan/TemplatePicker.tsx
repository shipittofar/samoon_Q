'use client'

/**
 * Choose a ready-made layout: each card shows the floor drawn small, its
 * tables and seats. On an empty plan it becomes the ground floor; otherwise
 * it is added as another floor. Either way it can be undone or changed.
 */
import { useMemo } from 'react'
import { useTranslations } from 'next-intl'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import type { PlanFloor } from '@/types/floor-plan'
import { buildTemplate, templateCounts, TEMPLATE_IDS, type TemplateId, type TemplateNames } from '@/lib/floor-plan/templates'
import { contentBox } from './LiveFloorCanvas'
import { AreaShape, FixtureShape, TableShape } from './PlanShapes'

function Preview({ floor }: { floor: PlanFloor }) {
  const box = contentBox(floor)
  return (
    <svg viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`} className="block h-32 w-full" aria-hidden="true">
      <rect width={floor.width_cm} height={floor.height_cm} fill="var(--bg)" stroke="var(--border-strong)" strokeWidth={6} />
      {floor.areas.map((a) => <AreaShape key={a.id} area={a} />)}
      {floor.fixtures.map((f) => <FixtureShape key={f.id} fixture={f} label="" />)}
      {floor.tables.map((t) => <TableShape key={t.id} table={t} />)}
    </svg>
  )
}

export function TemplatePicker({ open, onClose, floors, canAdd, onPick }: {
  open: boolean
  onClose: () => void
  floors: PlanFloor[]
  /** Another floor still fits within the plan's limits. */
  canAdd: boolean
  onPick: (floor: PlanFloor) => void
}) {
  const t = useTranslations('console.floorPlan.templates')
  const tPlan = useTranslations('console.floorPlan')
  const names: TemplateNames = useMemo(() => ({
    floor: floors.length ? tPlan('floorN', { n: floors.length + 1 }) : tPlan('groundFloor'),
    hall: t('areas.hall'), terrace: t('areas.terrace'), vip: t('areas.vip'),
  }), [floors.length, t, tPlan])
  // Previews only; the floor used is built afresh when picked (new ids, next codes).
  const previews = useMemo(
    () => (open ? TEMPLATE_IDS.map((id) => ({ id, floor: buildTemplate(id, names) })) : []),
    [open, names],
  )
  const pick = (id: TemplateId) => {
    onPick(buildTemplate(id, names, floors))
    onClose()
  }

  return (
    <Modal open={open} onClose={onClose} title={t('title')} description={floors.length ? t('addsFloor') : t('subtitle')} size="xl">
      {!canAdd ? (
        <p className="text-sm text-[var(--fg-muted)]">{t('full')}</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="template-list">
          {previews.map(({ id, floor }) => {
            const counts = templateCounts(id)
            return (
              <li key={id} className="flex flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)]">
                <div className="bg-[var(--surface-sunken)] p-2"><Preview floor={floor} /></div>
                <div className="flex flex-1 flex-col gap-2 p-3">
                  <h3 className="font-semibold text-[var(--fg)]">{t(`items.${id}.name`)}</h3>
                  <p className="flex-1 text-sm text-[var(--fg-muted)]">{t(`items.${id}.description`)}</p>
                  <p className="text-xs text-[var(--fg-secondary)]">{t('counts', counts)}</p>
                  <Button size="sm" onClick={() => pick(id)} data-testid={`template-${id}`}>{t('use')}</Button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </Modal>
  )
}
