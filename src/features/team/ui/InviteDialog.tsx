'use client'

import { SheetDialogContent } from '@/components/sheet-dialog-content'
import { AppBarActions, AppBarButton, Button, Dialog } from '@cbrl/design'
import { UserPlus } from 'lucide-react'
import { useState } from 'react'
import { InviteForm } from './InviteForm'

export function InviteDialog({ orgId, baseUrl }: { orgId: string; baseUrl: string }) {
  const [open, setOpen] = useState(false)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button variant="default" size="sm" className="max-md:hidden" onClick={() => setOpen(true)}>
        <UserPlus aria-hidden="true" />
        Convidar
      </Button>
      <AppBarActions>
        <AppBarButton aria-label="Convidar membro" onClick={() => setOpen(true)}>
          <UserPlus aria-hidden="true" />
        </AppBarButton>
      </AppBarActions>
      <SheetDialogContent
        title="Convidar membro"
        description="Gere um link de convite com o papel do novo membro."
      >
        <InviteForm orgId={orgId} baseUrl={baseUrl} />
      </SheetDialogContent>
    </Dialog>
  )
}
