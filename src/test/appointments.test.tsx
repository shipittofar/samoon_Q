/**
 * Salon / clinic appointments (phase 2): booking with a person or anyone,
 * the console day list, the day route booking one at a stop and moving it
 * when late, and where it all shows up (nav, live updates).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NextIntlClientProvider } from 'next-intl'
import React from 'react'
import en from '@/i18n/locales/en.json'
import fa from '@/i18n/locales/fa.json'
import ar from '@/i18n/locales/ar.json'
import { useDayPlanStore } from '@/stores/day-plan-store'
import { localDay } from '@/lib/planner/stop-booking'
import type { Appointment, AppointmentCatalog, FreeTime } from '@/types/appointment'

const CATALOG: AppointmentCatalog = {
  enabled: true,
  auto_confirm: true,
  services: [
    { id: 'cut', name: 'Haircut', description: '', category: 'Hair', price: '300000', price_is_starting: false, currency: 'IRT', duration_minutes: 45, image: '', available: true },
    { id: 'color', name: 'Colour', description: '', category: 'Hair', price: '900000', price_is_starting: true, currency: 'IRT', duration_minutes: 90, image: '', available: true },
  ],
  providers: [
    { id: 'sara', name: 'Sara', title: 'Stylist', service_ids: [] },
    { id: 'mina', name: 'Mina', title: '', service_ids: ['cut'] },
  ],
}

const appt = (over: Partial<Appointment> = {}): Appointment => ({
  id: 'a1', code: 'AB12CD34', tenant_id: 't1', branch_id: 'glow', branch_name: 'Glow', business_name: 'Glow Studio',
  provider_id: 'sara', provider_name: 'Sara', service_id: 'cut', service_name: 'Haircut', price: '300000', currency: 'IRT',
  duration_minutes: 45, starts_at: '', ends_at: '', local_date: '2026-12-10', local_time: '13:00', local_end_time: '13:45',
  guest_name: 'Leila', guest_phone: '0912', notes: '', status: 'confirmed', can_change: true, created_at: '', ...over,
})

const h = vi.hoisted(() => ({
  times: [] as FreeTime[],
  timesArgs: [] as unknown[],
  book: vi.fn(),
  reschedule: vi.fn(),
  setStatus: vi.fn(),
  list: { results: [] as Appointment[], counts: {} as Record<string, number> } as { results: Appointment[]; counts: Record<string, number>; own_only?: boolean; my_provider_ids?: string[] },
  perms: new Set<string>(['reservations.view', 'reservations.manage']),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/reservation',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/stores', () => ({
  useAuthStore: (sel?: (s: object) => unknown) => {
    const s = { isAuthenticated: true, isLoading: false, user: { first_name: 'Leila', last_name: 'R', phone_number: '09120000000' } }
    return sel ? sel(s) : s
  },
}))
vi.mock('@/hooks/use-money', () => ({ useMoney: () => ({ format: (v: string, c: string) => `${v} ${c}` }) }))
vi.mock('@/hooks/appointments', () => ({
  useAppointmentCatalog: () => ({ data: CATALOG, isLoading: false }),
  useAppointmentTimes: (args: unknown) => {
    h.timesArgs.push(args)
    return { data: h.times, isLoading: false }
  },
  useBookAppointment: () => ({ mutate: h.book, isPending: false }),
  useRescheduleAppointment: () => ({ mutate: h.reschedule, isPending: false }),
  useConsoleAppointments: () => ({ data: { count: h.list.results.length, ...h.list }, isLoading: false, isError: false, refetch: vi.fn() }),
  useProviders: () => ({ data: [{ id: 'sara', name: 'Sara' }, { id: 'mina', name: 'Mina' }] }),
  useSetAppointmentStatus: () => ({ mutate: h.setStatus, isPending: false, variables: undefined }),
}))
vi.mock('@/hooks', () => ({
  usePermission: (p: string) => h.perms.has(p),
  useAdminBranches: () => ({ data: [{ id: 'glow', name: 'Glow' }] }),
  useConsoleBranchId: () => 'glow',
  useConsoleTenantId: () => 't1',
  useAvailableSlots: () => ({ data: [], isLoading: false }),
  useDaySlots: () => ({ data: [], isLoading: false, isError: false }),
  useRescheduleReservation: () => ({ mutate: vi.fn(), isPending: false }),
  useCreateReservation: () => ({ mutate: vi.fn(), isPending: false }),
}))
vi.mock('@/components/auth/PermissionGuard', () => ({ PermissionGuard: ({ children }: { children: React.ReactNode }) => <>{children}</> }))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@tanstack/react-query', async (orig) => ({ ...(await orig<object>()), useQueryClient: () => ({ invalidateQueries: vi.fn() }) }))

const MESSAGES = { en, fa, ar }
function wrap(ui: React.ReactNode, locale: 'en' | 'fa' | 'ar' = 'en') {
  return render(<NextIntlClientProvider locale={locale} messages={MESSAGES[locale]} timeZone="Asia/Tehran">{ui}</NextIntlClientProvider>)
}

beforeEach(() => {
  h.times = [
    { time: '12:00', provider_ids: ['sara', 'mina'] },
    { time: '13:00', provider_ids: ['mina'] },
    { time: '14:30', provider_ids: ['sara'] },
  ]
  h.timesArgs = []
  h.book.mockReset()
  h.reschedule.mockReset()
  h.setStatus.mockReset()
  h.list = { results: [], counts: {} }
  useDayPlanStore.setState({ tasks: [{ id: 'task-1', kind: 'business', label: 'Glow Studio', tenantId: 't1', branchId: 'glow' }], bookings: {}, saved: [] })
})

describe('booking an appointment', () => {
  it('service, anyone free, a time, then books with no person chosen', async () => {
    const user = userEvent.setup()
    h.book.mockImplementation((_p, { onSuccess }) => onSuccess(appt({ local_time: '13:00', provider_name: 'Mina', provider_id: 'mina' })))
    const { AppointmentBooking } = await import('@/components/appointments/AppointmentBooking')
    wrap(<AppointmentBooking branchId="glow" catalog={CATALOG} />)
    await user.click(screen.getByRole('radio', { name: /Haircut/ }))
    expect(screen.getByRole('radio', { name: /Anyone free/ })).toHaveAttribute('aria-checked', 'true')
    await user.click(screen.getByRole('radio', { name: '13:00' }))
    expect(screen.getByText('Free then: Mina')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Book Haircut at 13:00' }))
    expect(h.book.mock.calls[0]![0]).toMatchObject({ branch_id: 'glow', service_id: 'cut', provider_id: null, time: '13:00', guest_name: 'Leila R', guest_phone: '09120000000' })
    const done = screen.getByTestId('appointment-booked')
    expect(done.textContent).toContain('Haircut with Mina')
    expect(done.textContent).toContain('AB12CD34')
  })

  it('only shows people who do the service and asks for times with the chosen one', async () => {
    const user = userEvent.setup()
    const { AppointmentBooking } = await import('@/components/appointments/AppointmentBooking')
    wrap(<AppointmentBooking branchId="glow" catalog={CATALOG} />)
    await user.click(screen.getByRole('radio', { name: /Colour/ }))
    expect(screen.queryByRole('radio', { name: /Mina/ })).toBeNull()
    await user.click(screen.getByRole('radio', { name: /Sara/ }))
    expect(h.timesArgs.at(-1)).toMatchObject({ serviceId: 'color', providerId: 'sara' })
  })

  it('says when a day has no free time', async () => {
    const user = userEvent.setup()
    h.times = []
    const { AppointmentBooking } = await import('@/components/appointments/AppointmentBooking')
    wrap(<AppointmentBooking branchId="glow" catalog={CATALOG} />, 'fa')
    await user.click(screen.getByRole('radio', { name: /Haircut/ }))
    expect(screen.getByTestId('appointment-no-times')).toBeInTheDocument()
  })
})

const STOP = { taskId: 'task-1', tenantId: 't1', tenantName: 'Glow Studio', branchId: 'glow', branchName: 'Valiasr', arriveMin: 12 * 60 + 50 }

describe('day route', () => {
  it('a salon stop books an appointment from the arrival on and pins the stop', async () => {
    const user = userEvent.setup()
    h.book.mockImplementation((_p, { onSuccess }) => onSuccess(appt({ local_time: '13:00', provider_id: 'mina', code: 'ZZ' })))
    const { ReserveSheet } = await import('@/components/plan/ReserveSheet')
    const onClose = vi.fn()
    wrap(<ReserveSheet stop={STOP} onClose={onClose} />)
    expect(screen.getByRole('heading', { name: 'Book at Glow Studio' })).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: /Haircut/ }))
    // 12:00 is before the customer can be there; the first reachable time is picked.
    expect(screen.queryByRole('radio', { name: '12:00' })).toBeNull()
    expect(screen.getByRole('radio', { name: '13:00' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.queryByRole('radiogroup', { name: 'Day' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Book Haircut at 13:00' }))
    expect(h.book.mock.calls[0]![0]).toMatchObject({ date: localDay(), time: '13:00' })
    const s = useDayPlanStore.getState()
    expect(s.bookings['task-1']).toEqual([expect.objectContaining({ kind: 'appointment', at: '13:00', ref: 'ZZ', id: 'a1', serviceId: 'cut', providerId: 'mina' })])
    expect(s.tasks[0]!.at).toBe('13:00')
    expect(onClose).toHaveBeenCalled()
  })

  it('late for an appointment: same person, its own time not taken, moved', async () => {
    const user = userEvent.setup()
    h.times = [{ time: '13:00', provider_ids: ['sara'] }, { time: '13:30', provider_ids: ['sara'] }, { time: '14:30', provider_ids: ['sara'] }]
    h.reschedule.mockImplementation((_p, { onSuccess }) => onSuccess(appt({ local_time: '13:30' })))
    const booking = { kind: 'appointment' as const, at: '13:00', ref: 'AB', status: 'confirmed', day: localDay(), id: 'a1', serviceId: 'cut', providerId: 'sara', branchId: 'glow' }
    useDayPlanStore.setState({ bookings: { 'task-1': [booking] } })
    const { MoveBookingSheet } = await import('@/components/plan/MoveBookingSheet')
    wrap(<MoveBookingSheet stop={{ ...STOP, arriveMin: 13 * 60 + 25 }} booking={booking} onClose={vi.fn()} />)
    expect(h.timesArgs.at(-1)).toMatchObject({ serviceId: 'cut', providerId: 'sara', excludeId: 'a1', date: localDay() })
    expect(screen.queryByRole('radio', { name: /^13:00/ })).toBeNull()
    expect(screen.getByRole('radio', { checked: true }).textContent).toContain('13:30')
    await user.click(screen.getByRole('button', { name: 'Move to 13:30' }))
    expect(h.reschedule.mock.calls[0]![0]).toEqual({ id: 'a1', time: '13:30' })
    expect(useDayPlanStore.getState().bookings['task-1']![0]!.at).toBe('13:30')
    expect(useDayPlanStore.getState().tasks[0]!.at).toBe('13:30')
  })
})

describe('console', () => {
  it('lists the day with next steps; staff without manage only see', async () => {
    const user = userEvent.setup()
    h.list = {
      results: [appt(), appt({ id: 'a2', status: 'pending', local_time: '15:00', provider_name: 'Mina', guest_name: 'Nima' })],
      counts: { confirmed: 1, pending: 1 },
    }
    const { default: Page } = await import('@/app/console/appointments/page')
    const { unmount } = wrap(<Page />)
    const rows = screen.getAllByTestId('appointment-row')
    expect(rows).toHaveLength(2)
    expect(within(rows[0]!).getByRole('button', { name: 'Arrived' })).toBeInTheDocument()
    await user.click(within(rows[1]!).getByRole('button', { name: 'Confirm' }))
    expect(h.setStatus.mock.calls[0]![0]).toEqual({ id: 'a2', status: 'confirmed' })
    expect(screen.getByRole('button', { name: 'All · 2' })).toBeInTheDocument()
    unmount()
    h.perms.delete('reservations.manage')
    wrap(<Page />)
    expect(within(screen.getAllByTestId('appointment-row')[0]!).queryByRole('button')).toBeNull()
    h.perms.add('reservations.manage')
  })

  it("a linked provider who may not manage sees only their own day; a linked manager can pick their own", async () => {
    const { default: Page } = await import('@/app/console/appointments/page')
    h.perms = new Set(['reservations.view'])
    h.list = { results: [appt()], counts: { confirmed: 1 }, own_only: true, my_provider_ids: ['sara'] }
    const { unmount } = wrap(<Page />)
    expect(await screen.findByTestId('appointments-own-only')).toHaveTextContent('You see only your own appointments.')
    expect(screen.queryByRole('radiogroup')).toBeNull()
    unmount()

    h.perms = new Set(['reservations.view', 'reservations.manage'])
    h.list = { results: [appt()], counts: { confirmed: 1 }, own_only: false, my_provider_ids: ['mina'] }
    wrap(<Page />)
    const radios = within(await screen.findByRole('radiogroup')).getAllByRole('radio').map((r) => r.textContent)
    expect(radios).toEqual(['Everyone', 'My appointments', 'Sara', 'Mina'])
    expect(screen.queryByTestId('appointments-own-only')).toBeNull()
  })
})

describe('wiring', () => {
  it('salon and clinic consoles and the customer dashboard link to appointments; pages refresh live', async () => {
    const { BEAUTY_SALON_MODULE, CLINIC_MODULE, RESTAURANT_MODULE, getDashboardNav } = await import('@/modules/registry')
    for (const m of [BEAUTY_SALON_MODULE, CLINIC_MODULE]) expect(m.adminNavItems?.some((n) => n.href === '/console/appointments')).toBe(true)
    expect(RESTAURANT_MODULE.adminNavItems?.some((n) => n.href === '/console/appointments')).toBe(false)
    expect(getDashboardNav().some((n) => n.href === '/dashboard/appointments')).toBe(true)
    const { TOPIC_QUERY_KEYS, ALL_TOPICS } = await import('@/lib/live-updates')
    expect(ALL_TOPICS).toContain('appointments')
    expect(TOPIC_QUERY_KEYS.appointments).toContainEqual(['appointments'])
  })

  it('every appointment text exists in all three languages', () => {
    const keys = (o: object, p = ''): string[] =>
      Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v, `${p}${k}.`) : [`${p}${k}`]))
    const want = keys((en as Record<string, object>).appointments).sort()
    for (const lang of [fa, ar]) expect(keys((lang as Record<string, object>).appointments).sort()).toEqual(want)
  })
})
