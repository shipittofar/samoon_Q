'use client'

/** Cards of the table QR print sheet. */
import { cn } from '@/utils'
import type { TableQrCode } from '@/types/floor-plan'
import { CARD_SIZES as SIZES, type CardSize } from '@/services/floor-plan-defaults.service'
import { QrImage } from './TableQr'

export type { CardSize }
export const CARD_SIZES: CardSize[] = [...SIZES]
// Columns on an A4 page; large is one card per page.
export const SHEET_GRID: Record<CardSize, string> = {
  small: 'grid-cols-3',
  medium: 'grid-cols-2',
  large: 'grid-cols-1',
}
const QR_WIDTH: Record<CardSize, string> = { small: 'w-[38mm]', medium: 'w-[60mm]', large: 'w-[110mm]' }
const CODE_TEXT: Record<CardSize, string> = { small: 'text-xl', medium: 'text-3xl', large: 'text-6xl' }

/** Which tables a ?floor= / ?tables= query asks for, in plan order. */
export function pickTables(rows: TableQrCode[], floor: string | null, tables: string | null): TableQrCode[] {
  if (tables) {
    const ids = new Set(tables.split(',').filter(Boolean))
    return rows.filter((r) => ids.has(r.table_id))
  }
  return !floor || floor === 'all' ? rows : rows.filter((r) => r.floor_id === floor)
}

export function QrCard({ row, size, branchName, hint, qrLabel, showBranch = true, showDetails = true }: {
  row: TableQrCode; size: CardSize; branchName: string; hint: string; qrLabel: string
  /** From the platform's card template. */
  showBranch?: boolean; showDetails?: boolean
}) {
  const detail = showDetails ? [row.name, row.area_name, row.floor_name].filter(Boolean).join(' · ') : ''
  return (
    <article data-testid="qr-card" className={cn(
      'flex break-inside-avoid flex-col items-center gap-2 rounded-xl border border-dashed border-neutral-400 bg-white p-4 text-center text-neutral-900',
      size === 'large' && 'min-h-[250mm] justify-center gap-5 [break-after:page]',
    )}>
      {showBranch && branchName && <p className="text-xs font-medium uppercase tracking-wide text-neutral-500">{branchName}</p>}
      <p className={cn('font-bold leading-none', CODE_TEXT[size])} dir="ltr">{row.code}</p>
      {detail && <p className="text-xs text-neutral-600">{detail}</p>}
      <QrImage url={row.qr.url} label={qrLabel} className={QR_WIDTH[size]} />
      <p className={cn('text-neutral-700', size === 'small' ? 'text-[10px]' : 'text-sm')}>{hint}</p>
    </article>
  )
}

