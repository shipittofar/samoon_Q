'use client'

import Link from 'next/link'
import { useState, useMemo } from 'react'
import { useTranslations } from 'next-intl'
import toast from 'react-hot-toast'
import { useCatalogTerms } from '@/hooks/verticals'
import {
  Plus, Search, Edit2, Trash2, Eye, EyeOff, ArrowUp, ArrowDown,
  Loader2, AlertCircle, Layers, Languages,
} from 'lucide-react'
import { Badge } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { EmptyState } from '@/components/ui/EmptyState'
import { Table, TableHead, TableBody, TableRow, TableHeader, TableCell } from '@/components/ui/Table'

import {
  useConsoleCategories, useUpdateCategory, useDeleteCategory, useReorderCategories,
  usePermission, useSelectedBranch, useBranchState, useIsBranchReady,
} from '@/hooks'
import type { Category } from '@/types'
import {
  categoryFormToWriteRequest,
  categoryToFormInput,
  type CategoryFormInput,
} from '@/types'
import { withUploadedImage } from '@/lib/image-asset-write'
import { useIdempotencyKeys, useSubmissionGuard } from '@/hooks/use-submission-guard'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { PermissionGuard } from '@/components/auth/PermissionGuard'
import { AccessDenied } from '@/components/admin/AccessDenied'
import { CategoryCreateModal } from '@/components/console/CategoryCreateModal'
import { CategoryFormFields } from '@/components/console/CategoryFormFields'
import { EMPTY_CATEGORY_FORM, validateCategoryForm } from '@/lib/category-form'
import { CatalogPickerButton } from '@/components/menu/CatalogPickerButton'
import { useDateTime } from '@/i18n/hooks'

// ── Form state shape ──────────────────────────────────────────────────────────

// ── Page ──────────────────────────────────────────────────────────────────────

export default function AdminCategoriesPage() {
  const dt = useDateTime()
  const t = useTranslations('console')
  const { vertical: catalogVertical, term: catalogTerm } = useCatalogTerms()
  const tCommon = useTranslations('common')
  const tScan = useTranslations('menuScan')
  const [search, setSearch] = useState('')

  const [createOpen, setCreateOpen] = useState(false)

  const [editCategory, setEditCategory] = useState<Category | null>(null)
  const [editOpen, setEditOpen] = useState(false)
  const [editForm, setEditForm] = useState<CategoryFormInput>(EMPTY_CATEGORY_FORM)
  const [editError, setEditError] = useState<string | null>(null)

  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)

  // Categories are managed one branch at a time, same as console/menu/page.tsx.
  const adminBranch = useSelectedBranch()
  const branchState = useBranchState()
  // Phase 3 — '' (not undefined): see console/menu/page.tsx's comment on
  // the same pattern — undefined would let useCategories() silently fall
  // back to the unrelated customer-storefront active branch.
  const adminBranchId = useIsBranchReady() ? adminBranch?.id ?? '' : ''

  const { data: categories, isLoading, isError, refetch } = useConsoleCategories(adminBranchId)
  const canCreate = usePermission('category.create')
  const canUpdate = usePermission('category.update')
  const canDelete = usePermission('category.delete')

  const updateMutation = useUpdateCategory(adminBranchId ?? '')
  const deleteMutation = useDeleteCategory(adminBranchId ?? '')
  const reorderMutation = useReorderCategories(adminBranchId ?? '')
  const editGuard = useSubmissionGuard(adminBranchId ? `category-edit:${adminBranchId}` : undefined)
  const uploadKeys = useIdempotencyKeys()

  const allCategories: Category[] = useMemo(
    () => [...(categories ?? [])].sort((a, b) => a.sort_order - b.sort_order),
    [categories],
  )

  const filtered = useMemo(
    () => allCategories.filter((c) => !search || c.name.toLowerCase().includes(search.toLowerCase())),
    [allCategories, search],
  )

  // ── Handlers ────────────────────────────────────────────────────────────────

  const openCreate = () => {
    setCreateOpen(true)
  }

  const openEdit = (category: Category) => {
    setEditCategory(category)
    setEditForm(categoryToFormInput(category))
    setEditError(null)
    setEditOpen(true)
  }

  const submitEdit = () => {
    void editGuard.run(async ({ signal, isCurrent }) => {
      if (!editCategory) return
      const validationError = validateCategoryForm(editForm)
      if (validationError) { setEditError(validationError); return }
      setEditError(null)
      const categoryId = editCategory.id
      const uploadCtx = {
        tenantId: adminBranch?.tenantId,
        branchId: adminBranchId,
        entityType: 'branch',
        entityId: adminBranchId,
        signal,
        idempotencyKey: uploadKeys.keyFor(`category-edit:${categoryId}`, editForm.image.file),
      }
      const payload = await withUploadedImage(
        categoryFormToWriteRequest(editForm),
        editForm.image,
        'menu_category',
        uploadCtx,
      )
      if (!isCurrent()) return
      await updateMutation.mutateAsync({ id: categoryId, payload })
      uploadKeys.reset(`category-edit:${categoryId}`)
      setEditOpen(false)
      setEditCategory(null)
    })
  }

  const toggleActive = (category: Category) => {
    updateMutation.mutate(
      { id: category.id, payload: { is_active: !category.is_active } },
      { onError: () => toast.error(t('failedToSaveChangesRetry')) },
    )
  }

  const openDelete = (category: Category) => {
    setDeleteTarget(category)
    setDeleteOpen(true)
  }

  const confirmDelete = () => {
    if (!deleteTarget || deleteMutation.isPending) return
    deleteMutation.mutate(deleteTarget.id, {
      onSuccess: () => { setDeleteOpen(false); setDeleteTarget(null) },
    })
  }

  const move = (category: Category, direction: -1 | 1) => {
    const index = allCategories.findIndex((c) => c.id === category.id)
    const swapWith = allCategories[index + direction]
    if (!swapWith) return
    const reordered = [...allCategories]
    reordered[index] = swapWith
    reordered[index + direction] = category
    reorderMutation.mutate(reordered.map((c) => c.id))
  }

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
    <PermissionGuard permission="category.view"fallback={<AccessDenied />}>
    <ErrorBoundary feature="AdminCategories">
    <div className="min-h-screen bg-[var(--bg)]">
      <div className="pb-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

          {/* Header */}
          <div className="py-6 flex items-center justify-between gap-4 flex-wrap">
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-[var(--font-display)] text-3xl font-bold text-[var(--fg)]">{t('categoryManagement')}</h1>
                <Badge variant="secondary">{t('categoriesCount', { count: allCategories.length })}</Badge>
              </div>
              <p className="text-[var(--fg-muted)] mt-1">
                {adminBranch ? t('categoryPageSubtitle', { branch: adminBranch.name }) : t('selectBranchToManageCategories')}
              </p>
            </div>
            {canCreate && (
              <div className="flex flex-wrap items-center gap-2">
                {adminBranchId && (
                  <Link
                    href="/console/menu/translations?kind=category"
                    className="inline-flex h-11 items-center gap-2 rounded-xl border border-[var(--border)] px-4 text-sm font-medium text-[var(--fg)] hover:bg-[var(--card-hover)]"
                  >
                    <Languages className="h-4 w-4" aria-hidden /> {tScan('categoryTranslations')}
                  </Link>
                )}
                <CatalogPickerButton kind="categories" branchId={adminBranchId} onAdded={() => void refetch()} />
                <Button leftIcon={<Plus className="h-4 w-4"/>} onClick={openCreate} disabled={!adminBranchId}>
                  {t('addCategory')}
                </Button>
              </div>
            )}
          </div>

          {/* Branch resolution state — distinct copy per state, never collapsed together */}
          {branchState === 'loading' && (
            <EmptyState
              icon={<Loader2 className="h-8 w-8 animate-spin"/>}
              title={t('loadingBranchesEllipsis')}
            />
          )}
          {branchState === 'error' && (
            <EmptyState
              icon={<AlertCircle className="h-8 w-8"/>}
              title={t('failedToLoadBranches')}
            />
          )}
          {branchState === 'empty' && (
            <EmptyState
              icon={<Layers className="h-8 w-8"/>}
              title={t('selectBranchToManageCategories')}
              description={t('categoryPageNoBranchHint')}
            />
          )}

          {/* Search */}
          {branchState === 'ready' && adminBranchId && (
            <div className="relative max-w-sm mb-6">
              <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--fg-muted)]"/>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('searchCategoriesPlaceholder')}
                className="w-full h-10 ps-9 pe-4 rounded-xl border border-[var(--border)] bg-[var(--card)] text-sm text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]/40 focus:border-[var(--focus-ring)]"
              />
            </div>
          )}

          {/* Loading */}
          {adminBranchId && isLoading && (
            <div className="flex items-center justify-center py-24 gap-3 text-[var(--fg-muted)]">
              <Loader2 className="h-5 w-5 animate-spin"/>
              <span className="text-sm">{t('loadingCategories')}</span>
            </div>
          )}

          {/* Error */}
          {adminBranchId && isError && !isLoading && (
            <div className="flex flex-col items-center justify-center py-24 gap-3">
              <AlertCircle className="h-8 w-8 text-[var(--danger-text)]"/>
              <p className="text-sm text-[var(--fg-muted)]">{t('failedToLoadCategories')}</p>
              <Button variant="secondary"size="sm"onClick={() => refetch()}>{tCommon('retry')}</Button>
            </div>
          )}

          {/* Empty (no categories at all for this branch) */}
          {adminBranchId && !isLoading && !isError && allCategories.length === 0 && (
            <EmptyState
              icon={<Layers className="h-8 w-8"/>}
              title={t('noCategoriesFound')}
              description={catalogVertical.family === 'food' ? t('noCategoriesHint') : catalogTerm('categoriesHint')}
              action={canCreate ? <Button onClick={openCreate}>{t('addCategory')}</Button> : undefined}
            />
          )}

          {/* Empty (search yields nothing) */}
          {adminBranchId && !isLoading && !isError && allCategories.length > 0 && filtered.length === 0 && (
            <EmptyState icon={<Search className="h-8 w-8"/>} title={t('noCategoriesMatchSearch')} />
          )}

          {/* List */}
          {adminBranchId && !isLoading && !isError && filtered.length > 0 && (
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeader>{t('sortOrder')}</TableHeader>
                  <TableHeader>{t('name')}</TableHeader>
                  <TableHeader>{t('branch')}</TableHeader>
                  <TableHeader>{t('status')}</TableHeader>
                  <TableHeader>{t('createdDate')}</TableHeader>
                  <TableHeader>{t('actionsColumn')}</TableHeader>
                </TableRow>
              </TableHead>
              <TableBody>
                {filtered.map((category, i) => (
                  <TableRow key={category.id}>
                    <TableCell data-label={t('sortOrder')}>
                      <div className="flex items-center gap-1">
                        <span className="tabular-nums text-[var(--fg-muted)] w-6">{category.sort_order}</span>
                        {canUpdate && (
                          <div className="flex flex-col">
                            <button
                              onClick={() => move(category, -1)}
                              disabled={i === 0 || reorderMutation.isPending}
                              className="text-[var(--fg-muted)] hover:text-[var(--fg)] disabled:opacity-30"
                              aria-label={t('moveUpAria', { name: category.name })}
                            >
                              <ArrowUp className="h-3.5 w-3.5"/>
                            </button>
                            <button
                              onClick={() => move(category, 1)}
                              disabled={i === filtered.length - 1 || reorderMutation.isPending}
                              className="text-[var(--fg-muted)] hover:text-[var(--fg)] disabled:opacity-30"
                              aria-label={t('moveDownAria', { name: category.name })}
                            >
                              <ArrowDown className="h-3.5 w-3.5"/>
                            </button>
                          </div>
                        )}
                      </div>
                    </TableCell>
                    <TableCell data-card="title">
                      <div className="flex items-center gap-2">
                        {category.icon && <span aria-hidden="true">{category.icon}</span>}
                        <span className="font-medium">{category.name}</span>
                      </div>
                      {category.description && (
                        <p className="text-xs text-[var(--fg-muted)] line-clamp-1 mt-0.5">{category.description}</p>
                      )}
                    </TableCell>
                    <TableCell data-label={t('branch')}>{adminBranch?.name ?? category.branch_id}</TableCell>
                    <TableCell data-card="badge">
                      <button
                        onClick={() => canUpdate && toggleActive(category)}
                        disabled={!canUpdate || updateMutation.isPending}
                        className="inline-flex"
                        title={category.is_active ? t('markInactive') : t('markActive')}
                      >
                        <Badge variant={category.is_active ? 'success' : 'secondary'}>
                          {category.is_active
                            ? <span className="inline-flex items-center gap-1"><Eye className="h-3 w-3"/>{t('active')}</span>
                            : <span className="inline-flex items-center gap-1"><EyeOff className="h-3 w-3"/>{t('inactive')}</span>}
                        </Badge>
                      </button>
                    </TableCell>
                    <TableCell data-label={t('createdDate')}>{dt.format(category.created_at, 'date')}</TableCell>
                    <TableCell data-card="actions">
                      <div className="flex gap-1">
                        {canUpdate && (
                          <Button variant="ghost"size="icon-sm"onClick={() => openEdit(category)} aria-label={t('editCategoryAria')}>
                            <Edit2 className="h-3.5 w-3.5"/>
                          </Button>
                        )}
                        {canDelete && (
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => openDelete(category)}
                            className="text-[var(--danger-text)] hover:text-[var(--danger-text)] hover:bg-[var(--danger-subtle)]"
                            aria-label={t('deleteCategoryAria')}
                          >
                            <Trash2 className="h-3.5 w-3.5"/>
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </div>

      {/* Create Modal */}
      <CategoryCreateModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        branchId={adminBranchId}
        tenantId={adminBranch?.tenantId}
      />

      {/* Edit Modal */}
      <Modal
        open={editOpen}
        onClose={() => { setEditOpen(false); setEditCategory(null) }}
        title={editCategory ? t('editColonName', { name: editCategory.name }) : t('editCategory')}
        size="md"
      >
        <CategoryFormFields form={editForm} onChange={setEditForm} error={editError} />
        <div className="flex gap-3 pt-2">
          <Button variant="secondary"onClick={() => setEditOpen(false)} className="flex-1">{t('cancel')}</Button>
          <Button type="button" onClick={submitEdit} disabled={editGuard.locked || updateMutation.isPending} className="flex-1">
            {editGuard.locked || updateMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin"/> : t('saveChanges')}
          </Button>
        </div>
        {updateMutation.isError && (
          <p className="text-sm text-[var(--danger-text)] mt-2">{t('failedToSaveChangesRetry')}</p>
        )}
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={deleteOpen}
        onClose={() => { setDeleteOpen(false); setDeleteTarget(null) }}
        title={t('deleteCategory')}
        size="sm"
      >
        <p className="text-[var(--fg-muted)] mb-6">
          {t('confirmDeleteCategory', { name: deleteTarget?.name ?? '' })}
        </p>
        <div className="flex gap-3">
          <Button variant="secondary"onClick={() => setDeleteOpen(false)} className="flex-1">{t('cancel')}</Button>
          <Button
            onClick={confirmDelete}
            disabled={deleteMutation.isPending}
            className="flex-1 bg-[var(--danger)] hover:bg-[var(--danger-hover)] border-[var(--danger)]"
          >
            {deleteMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin"/> : t('deleteAction')}
          </Button>
        </div>
        {deleteMutation.isError && (
          <p className="text-sm text-[var(--danger-text)] mt-2">{t('failedToDeleteCategoryRetry')}</p>
        )}
      </Modal>
    </div>
    </ErrorBoundary>
    </PermissionGuard>
  )
}
