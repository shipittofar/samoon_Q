'use client'

/** Reservations booked by floor plan table: free tables, changing one's own reservation, staff seating. */
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useConsoleTenantId } from '@/hooks/console-workspace'
import { reservationTablesService, type ReservationChanges } from '@/services/reservation-tables.service'

const KEY = 'reservation-tables'

/** Free tables guests may choose at a chosen time; empty when the branch is not booked by table. */
export function useFreeTables(branchId: string, date: string, time: string, guests: number) {
  return useQuery({
    queryKey: [KEY, 'free', branchId, date, time, guests],
    queryFn: () => reservationTablesService.freeTables(branchId, date, time, guests),
    enabled: !!branchId && !!date && !!time && guests > 0,
    staleTime: 15_000,
  })
}

/** Every time of a day for the customer's own reservation, which does not block itself. */
export function useChangeSlots(id: string | undefined, date: string, guests: number) {
  return useQuery({
    queryKey: [KEY, 'change-slots', id, date, guests],
    queryFn: () => reservationTablesService.changeSlots(id!, date, guests),
    enabled: !!id && !!date && guests > 0,
    staleTime: 15_000,
  })
}

/** Tables the customer's own reservation could move to at a time, its own included. */
export function useChangeTables(id: string | undefined, date: string, time: string, guests: number) {
  return useQuery({
    queryKey: [KEY, 'change-tables', id, date, time, guests],
    queryFn: () => reservationTablesService.changeTables(id!, date, time, guests),
    enabled: !!id && !!date && !!time && guests > 0,
    staleTime: 15_000,
  })
}

function refreshAfterChange(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: ['reservations'] })
  qc.invalidateQueries({ queryKey: ['available-slots'] })
  qc.invalidateQueries({ queryKey: [KEY] })
}

/** The customer changes their own reservation; a refusal refreshes what is free now. */
export function useChangeReservation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, changes }: { id: string; changes: ReservationChanges }) =>
      reservationTablesService.changeMine(id, changes),
    onSettled: () => refreshAfterChange(qc),
  })
}

/** Every table of the branch for one reservation (console). */
export function useReservationTableOptions(id: string, enabled = true) {
  const tenantId = useConsoleTenantId() ?? ''
  return useQuery({
    queryKey: [KEY, 'options', tenantId, id],
    queryFn: () => reservationTablesService.tableOptions(tenantId, id),
    enabled: enabled && !!id && !!tenantId,
    staleTime: 0,
  })
}

/** Staff seat a reservation at other tables (several, or none). */
export function useSetReservationTables() {
  const qc = useQueryClient()
  const tenantId = useConsoleTenantId() ?? ''
  return useMutation({
    mutationFn: ({ id, tableIds }: { id: string; tableIds: string[] }) =>
      reservationTablesService.setTables(tenantId, id, tableIds),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['admin-reservations'] })
      qc.invalidateQueries({ queryKey: ['admin-reservation'] })
      qc.invalidateQueries({ queryKey: ['floor-live'] })
      qc.invalidateQueries({ queryKey: ['floor-timeline'] })
      refreshAfterChange(qc)
    },
  })
}
