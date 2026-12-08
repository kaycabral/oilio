'use client'

import type { PlanFormData } from '@/features/plans/adapters/plan-form.action'
import { PlanForm } from '@/features/plans/ui/PlanForm'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@cbrl/design'
import { toast } from 'sonner'

export function PlanDialog({
  data,
  onOpenChange,
}: {
  data: PlanFormData
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Novo plano</DialogTitle>
        </DialogHeader>
        <PlanForm
          catalogItems={data.catalogItems}
          categories={data.categories}
          onCreated={() => {
            toast.success('Plano criado')
            onOpenChange(false)
          }}
        />
      </DialogContent>
    </Dialog>
  )
}
