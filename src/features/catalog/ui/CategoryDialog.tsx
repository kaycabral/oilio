'use client'

import type { Category } from '@/domain'
import { createCategory, updateCategory } from '@/features/categories/adapters/categories.actions'
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
} from '@cbrl/design'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'

export function CategoryDialog({
  open,
  onOpenChange,
  category,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  category?: Category
}) {
  const router = useRouter()
  const submitLabel = category ? 'Salvar' : 'Criar categoria'
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function onSubmit(formData: FormData): void {
    setError(null)
    startTransition(async () => {
      const res = category
        ? await updateCategory(category.id, formData)
        : await createCategory(formData)
      if (!res.ok) {
        setError(res.error)
        return
      }
      onOpenChange(false)
      router.refresh()
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{category ? 'Editar categoria' : 'Nova categoria'}</DialogTitle>
        </DialogHeader>
        <form action={onSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="category-name">Nome</Label>
            <Input
              autoComplete="off"
              id="category-name"
              name="name"
              placeholder="Ex.: Cabelo, Barba, Cosméticos"
              required
              minLength={2}
              defaultValue={category?.name ?? ''}
            />
          </div>
          {category?.active === false ? null : <input type="hidden" name="active" value="on" />}
          <input type="hidden" name="icon" value={category?.icon ?? ''} />
          <input type="hidden" name="color" value={category?.color ?? ''} />
          {error ? <p className="text-destructive text-ui">{error}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? 'Salvando…' : submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
