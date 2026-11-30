'use client'

import type { AgendaBlock, StoredUnit } from '@/domain'
import { deleteBlock } from '@/features/agenda/adapters/blocks.actions'
import { oneOffToLocal } from '@/features/agenda/core/block-time'
import { type BlockOwner, BlockForm } from '@/features/agenda/ui/BlockForm'
import { Button, List } from '@cbrl/design'
import { CalendarOff } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useId, useState, useTransition } from 'react'

const WEEKDAY_LABEL: Record<string, string> = {
  monday: 'seg',
  tuesday: 'ter',
  wednesday: 'qua',
  thursday: 'qui',
  friday: 'sex',
  saturday: 'sáb',
  sunday: 'dom',
}

function describeWhen(block: AgendaBlock, tz: string): string {
  if (block.kind === 'recurring') {
    return `${WEEKDAY_LABEL[block.weekday] ?? block.weekday} ${block.open}–${block.close}`
  }
  const local = oneOffToLocal(block.startAt, block.endAt, tz)
  return `${local.date} ${local.start}–${local.end}`
}

export function BlocksSection({
  owner,
  blocks,
  orgTimezone,
  canManage,
  title,
  description,
}: {
  owner: BlockOwner
  blocks: AgendaBlock[]
  orgTimezone: string
  canManage: boolean
  title: string
  description: string
}) {
  const router = useRouter()
  const titleId = useId()
  const [pending, startTransition] = useTransition()
  const [editing, setEditing] = useState<string | null>(null)

  const unitNameById = new Map(
    (owner.scope === 'member_operator' ? owner.units : ([] as StoredUnit[])).map((u) => [
      u.id,
      u.name,
    ]),
  )
  const showUnitColumn = owner.scope === 'member_operator' && owner.units.length > 1
  const editingBlock = blocks.find((b) => b.id === editing)

  function done() {
    setEditing(null)
    router.refresh()
  }

  return (
    <section className="border-border space-y-3 rounded-md border p-4" aria-labelledby={titleId}>
      <header className="flex items-center justify-between gap-2">
        <div>
          <h2 id={titleId} className="text-sm font-medium">
            {title}
          </h2>
          <p className="text-muted-foreground text-xs">{description}</p>
        </div>
        {canManage && editing !== 'new' ? (
          <Button type="button" size="sm" variant="outline" onClick={() => setEditing('new')}>
            Novo bloqueio
          </Button>
        ) : null}
      </header>

      {editing === 'new' ? (
        <div className="border-border rounded-md border border-dashed p-3">
          <BlockForm owner={owner} orgTimezone={orgTimezone} onDone={done} />
        </div>
      ) : null}

      {blocks.length === 0 && editing !== 'new' ? (
        <p className="text-muted-foreground text-sm">Nenhum bloqueio cadastrado.</p>
      ) : (
        <>
          {editingBlock ? (
            <div className="border-border rounded-md border border-dashed p-3">
              <BlockForm
                owner={owner}
                block={editingBlock}
                orgTimezone={orgTimezone}
                onDone={done}
              />
            </div>
          ) : null}
          <List
            bordered={false}
            items={blocks.filter((b) => b.id !== editing)}
            getKey={(b) => b.id}
            renderItem={(b) => ({
              icon: <CalendarOff />,
              title: b.reason,
              description: showUnitColumn
                ? `${describeWhen(b, orgTimezone)} · ${unitNameById.get(b.unitId) ?? '—'}`
                : describeWhen(b, orgTimezone),
              actions: canManage ? (
                <>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(b.id)}>
                    Editar
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={pending}
                    onClick={() => {
                      if (!confirm(`Excluir bloqueio "${b.reason}"?`)) return
                      startTransition(async () => {
                        await deleteBlock(b.id)
                        router.refresh()
                      })
                    }}
                  >
                    Excluir
                  </Button>
                </>
              ) : undefined,
            })}
          />
        </>
      )}
    </section>
  )
}
