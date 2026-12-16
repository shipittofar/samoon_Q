'use client'

import { useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import toast from 'react-hot-toast'
import { useUpdateBranch } from '@/hooks'
import { useIdempotencyKeys, useSubmissionGuard } from '@/hooks/use-submission-guard'
import { savedHours } from '@/lib/branch-hours-form'
import { uploadImageFields } from '@/lib/image-asset-write'
import { toUploadError } from '@/lib/upload-errors'
import type { Branch } from '@/types/branch'
import {
  branchFormErrors,
  branchFormPatch,
  branchToFormInput,
  changedBranchSections,
  mapBranchUpdateError,
  type BranchField,
  type BranchFormState,
} from '@/types/branch-form'

/** A change, or a function of the newest form: safe to call after a wait. */
export type BranchFormChange = Partial<BranchFormState> | ((form: BranchFormState) => Partial<BranchFormState>)

export function applyBranchChange(form: BranchFormState, change: BranchFormChange): BranchFormState {
  return { ...form, ...(typeof change === 'function' ? change(form) : change) }
}

/**
 * Unsaved edits of one branch, kept apart from what the server last returned:
 * a background refetch never loses them, and only changed sections are saved.
 */
export function useBranchEdit(branch: Branch, { onSaved, onInvalid }: {
  onSaved?: () => void
  onInvalid?: (field: BranchField) => void
} = {}) {
  const t = useTranslations('console')
  const { mutateAsync } = useUpdateBranch()
  const guard = useSubmissionGuard(`branch-update:${branch.id}`)
  const uploadKeys = useIdempotencyKeys()
  const initial = useMemo<BranchFormState>(
    () => ({ ...branchToFormInput(branch), businessHours: savedHours(branch) }),
    [branch],
  )
  const [edits, setEdits] = useState<Partial<BranchFormState>>({})
  const [showErrors, setShowErrors] = useState(false)

  const form = useMemo(() => ({ ...initial, ...edits }), [initial, edits])
  const changed = changedBranchSections(form, initial)
  const errors = branchFormErrors(form, changed)

  function discard() {
    setEdits({})
    setShowErrors(false)
  }

  async function save() {
    const wrong = Object.keys(errors)[0] as BranchField | undefined
    if (wrong) {
      setShowErrors(true)
      onInvalid?.(wrong)
      return
    }
    await guard.run(async ({ signal, isCurrent }) => {
      const payload = branchFormPatch(form, initial)
      try {
        Object.assign(
          payload,
          await uploadImageFields(
            [
              { key: 'image_asset_id', field: form.image, purpose: 'branch_logo', idempotencyKey: uploadKeys.keyFor('branch-logo', form.image.file) },
              { key: 'cover_image_asset_id', field: form.coverImage, purpose: 'branch_cover', idempotencyKey: uploadKeys.keyFor('branch-cover', form.coverImage.file) },
              { key: 'hero_image_asset_id', field: form.heroImage, purpose: 'branch_hero', idempotencyKey: uploadKeys.keyFor('branch-hero', form.heroImage.file) },
            ],
            { tenantId: branch.tenantId, branchId: branch.id, entityType: 'branch', entityId: branch.id, signal },
          ),
        )
      } catch (err) {
        if (isCurrent()) toast.error(t(toUploadError(err).messageKey))
        return
      }
      if (!isCurrent()) return
      try {
        await mutateAsync({ id: branch.id, payload })
        if (!isCurrent()) return
        uploadKeys.reset()
        discard()
        toast.success(t('branchEdit.saved'))
        onSaved?.()
      } catch (err) {
        if (isCurrent()) toast.error(t(mapBranchUpdateError(err)))
      }
    })
  }

  return {
    form,
    change: (change: BranchFormChange) =>
      setEdits((prev) => {
        const next = { ...initial, ...prev }
        return { ...prev, ...(typeof change === 'function' ? change(next) : change) }
      }),
    dirty: changed.length > 0,
    /** Shown only after a refused save, so a half-typed field is not called wrong. */
    errors: showErrors ? errors : {},
    saving: guard.locked,
    save,
    discard,
  }
}
