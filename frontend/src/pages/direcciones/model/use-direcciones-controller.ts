import { useState } from 'react'

import {
  useAddresses,
  useCreateAddress,
  useDeleteAddress,
  useSetPrincipalAddress,
  useUpdateAddress,
} from '@/features/addresses'
import type { Address, AddressPayload } from '@/shared/api'

export function useDireccionesController() {
  const { data: addresses, isLoading, isError } = useAddresses()
  const createMutation = useCreateAddress()
  const updateMutation = useUpdateAddress()
  const deleteMutation = useDeleteAddress()
  const setPrincipalMutation = useSetPrincipalAddress()

  const [showCreate, setShowCreate] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Address | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const busy =
    createMutation.isPending ||
    updateMutation.isPending ||
    deleteMutation.isPending ||
    setPrincipalMutation.isPending

  function openCreate() {
    setShowCreate(true)
    setEditingId(null)
    setSuccessMessage(null)
  }

  function cancelCreate() {
    setShowCreate(false)
    createMutation.reset()
  }

  async function submitCreate(values: AddressPayload) {
    setActionError(null)
    try {
      await createMutation.mutateAsync(values)
      setShowCreate(false)
      setSuccessMessage('Dirección guardada correctamente.')
    } catch {
      /* mapped by form */
    }
  }

  function openEdit(addressId: number) {
    setEditingId(addressId)
    setShowCreate(false)
    setSuccessMessage(null)
    setActionError(null)
  }

  function cancelEdit() {
    setEditingId(null)
    updateMutation.reset()
  }

  async function submitEdit(id: number, payload: AddressPayload) {
    setActionError(null)
    try {
      await updateMutation.mutateAsync({ id, payload })
      setEditingId(null)
      setSuccessMessage('Dirección actualizada correctamente.')
    } catch {
      /* mapped by form */
    }
  }

  async function markPrincipal(id: number) {
    setActionError(null)
    setSuccessMessage(null)
    try {
      await setPrincipalMutation.mutateAsync(id)
      setSuccessMessage('Dirección predeterminada actualizada.')
    } catch {
      setActionError('No se pudo marcar la dirección como predeterminada.')
    }
  }

  function requestDelete(address: Address) {
    setActionError(null)
    setSuccessMessage(null)
    setDeleteTarget(address)
  }

  function cancelDelete() {
    setDeleteTarget(null)
  }

  async function confirmDelete() {
    if (!deleteTarget) return
    setActionError(null)
    setSuccessMessage(null)
    try {
      await deleteMutation.mutateAsync(deleteTarget.id)
      setDeleteTarget(null)
      setSuccessMessage('Dirección eliminada.')
    } catch {
      setDeleteTarget(null)
      setActionError('No se pudo eliminar la dirección.')
    }
  }

  return {
    items: addresses ?? [],
    isLoading,
    isError,
    showCreate,
    editingId,
    deleteTarget,
    successMessage,
    actionError,
    busy,
    isCreating: createMutation.isPending,
    createError: createMutation.error,
    isUpdating: updateMutation.isPending,
    updateError: updateMutation.error,
    isDeleting: deleteMutation.isPending,
    openCreate,
    cancelCreate,
    submitCreate,
    openEdit,
    cancelEdit,
    submitEdit,
    markPrincipal,
    requestDelete,
    cancelDelete,
    confirmDelete,
  }
}
