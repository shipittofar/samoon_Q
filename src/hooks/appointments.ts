'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { appointmentService, consoleAppointmentService } from '@/services/appointment.service'
import { useConsoleTenantId } from '@/hooks/console-workspace'
import type {
  AppointmentSettings,
  AppointmentStatus,
  ConsoleAppointmentFilters,
  CreateAppointmentPayload,
  ProviderInput,
} from '@/types/appointment'

// ── Customer ─────────────────────────────────────────────────────────────────

/** What a branch takes appointments for; `enabled: false` → book a table instead. */
export function useAppointmentCatalog(branchId: string | undefined) {
  return useQuery({
    queryKey: ['appointments', 'catalog', branchId],
    queryFn: () => appointmentService.catalog(branchId!),
    enabled: !!branchId,
    staleTime: 60_000,
  })
}

export function useAppointmentTimes(params: { branchId?: string; serviceId?: string; date?: string; providerId?: string; excludeId?: string }) {
  const { branchId, serviceId, date, providerId, excludeId } = params
  return useQuery({
    queryKey: ['appointment-times', branchId, serviceId, date, providerId ?? 'any', excludeId ?? ''],
    queryFn: () => appointmentService.freeTimes({ branchId: branchId!, serviceId: serviceId!, date: date!, providerId, excludeId }),
    enabled: !!branchId && !!serviceId && !!date,
    staleTime: 15_000,
  })
}

export function useBookAppointment() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateAppointmentPayload) => appointmentService.book(payload),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['appointments'] })
      qc.invalidateQueries({ queryKey: ['appointment-times'] })
    },
  })
}

export function useMyAppointments(page = 1, enabled = true) {
  return useQuery({
    queryKey: ['appointments', 'mine', page],
    queryFn: () => appointmentService.mine(page),
    enabled,
  })
}

export function useCancelAppointment() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => appointmentService.cancel(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['appointments'] })
      qc.invalidateQueries({ queryKey: ['appointment-times'] })
    },
  })
}

export function useRescheduleAppointment() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, time, date }: { id: string; time: string; date?: string }) => appointmentService.reschedule(id, time, date),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['appointments'] })
      qc.invalidateQueries({ queryKey: ['appointment-times'] })
    },
  })
}

// ── Console ──────────────────────────────────────────────────────────────────

export function useConsoleAppointments(filters: ConsoleAppointmentFilters) {
  const tenantId = useConsoleTenantId()
  return useQuery({
    queryKey: ['console-appointments', tenantId, filters],
    queryFn: () => consoleAppointmentService.list(tenantId!, filters),
    enabled: !!tenantId,
    staleTime: 15_000,
  })
}

export function useSetAppointmentStatus() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: AppointmentStatus }) => consoleAppointmentService.setStatus(id, status),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['console-appointments'] })
      qc.invalidateQueries({ queryKey: ['appointment-times'] })
    },
  })
}

export function useProviders(branchId: string | undefined) {
  const tenantId = useConsoleTenantId()
  return useQuery({
    queryKey: ['appointment-providers', tenantId, branchId],
    queryFn: () => consoleAppointmentService.providers(tenantId!, branchId!),
    enabled: !!tenantId && !!branchId,
  })
}

export function useSaveProvider(branchId: string | undefined) {
  const tenantId = useConsoleTenantId()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ input, id }: { input: ProviderInput; id?: string }) =>
      consoleAppointmentService.saveProvider(tenantId!, branchId!, input, id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['appointment-providers', tenantId, branchId] })
      qc.invalidateQueries({ queryKey: ['appointments', 'catalog', branchId] })
    },
  })
}

export function useRemoveProvider(branchId: string | undefined) {
  const tenantId = useConsoleTenantId()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => consoleAppointmentService.removeProvider(tenantId!, branchId!, id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['appointment-providers', tenantId, branchId] })
      qc.invalidateQueries({ queryKey: ['appointments', 'catalog', branchId] })
    },
  })
}

export function useAppointmentSettings(branchId: string | undefined) {
  const tenantId = useConsoleTenantId()
  return useQuery({
    queryKey: ['appointment-settings', tenantId, branchId],
    queryFn: () => consoleAppointmentService.settings(tenantId!, branchId!),
    enabled: !!tenantId && !!branchId,
  })
}

export function useSaveAppointmentSettings(branchId: string | undefined) {
  const tenantId = useConsoleTenantId()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (patch: Partial<AppointmentSettings>) => consoleAppointmentService.saveSettings(tenantId!, branchId!, patch),
    onSuccess: (data) => {
      qc.setQueryData(['appointment-settings', tenantId, branchId], data)
      qc.invalidateQueries({ queryKey: ['appointments', 'catalog', branchId] })
    },
  })
}
