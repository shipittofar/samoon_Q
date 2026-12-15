import { redirect } from 'next/navigation'

/** Users and staff were the same list; the staff page is the one that stays. */
export default function AdminUsersPage() {
  redirect('/console/staff')
}
