import type { BranchCreateStep, BranchSection } from '@/types/branch-form'

/** Which sections each tab of the edit page holds. */
export const BRANCH_TABS = {
  basics: ['basics', 'contact'],
  location: ['location', 'serviceArea'],
  hours: ['hours'],
  ordering: ['ordering', 'payments', 'delivery', 'reservations'],
  images: ['images'],
  features: ['features'],
  qr: [],
} as const satisfies Record<string, readonly BranchSection[]>

export type BranchTab = keyof typeof BRANCH_TABS

export function isBranchTab(value: string | null): value is BranchTab {
  return value !== null && Object.hasOwn(BRANCH_TABS, value)
}

export function tabOfBranchSection(section: BranchSection): BranchTab {
  const tabs = Object.keys(BRANCH_TABS) as BranchTab[]
  return tabs.find((tab) => (BRANCH_TABS[tab] as readonly BranchSection[]).includes(section)) ?? 'basics'
}

/** Which sections each step of the create wizard holds. */
export const BRANCH_STEP_SECTIONS: Record<BranchCreateStep, readonly BranchSection[]> = {
  basic: ['basics'],
  location: ['location', 'serviceArea'],
  contact: ['contact'],
  media: ['images'],
  operations: ['ordering', 'payments', 'delivery', 'reservations', 'hours'],
  catalog: ['features'],
}
