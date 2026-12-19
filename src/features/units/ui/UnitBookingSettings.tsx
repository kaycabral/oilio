'use client'

import { SettingsSectionSkeleton } from '@/components/skeletons/settings-skeleton'
import type { Unit } from '@/domain'
import {
  loadUnitBooking,
  type UnitBookingData,
} from '@/features/units/adapters/unit-booking.actions'
import { UNIT_REQUIREMENTS } from '@/features/units/core/publish-readiness'
import { CopyPublicUrlButton } from '@/features/units/ui/CopyPublicUrlButton'
import { Badge, FieldInfo, SettingsBlock, SettingsGroup, SettingsItem } from '@cbrl/design'
import { Check, X } from 'lucide-react'
import { useEffect, useState } from 'react'

type Loaded = { key: string; data: UnitBookingData | null }

export function UnitBookingSettings({ unit }: { unit: Unit }) {
  const key = `${unit.id}:${unit.updatedAt}`
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  useEffect(() => {
    let live = true
    void loadUnitBooking(unit.id).then((data) => {
      if (live) setLoaded({ key, data })
    })
    return () => {
      live = false
    }
  }, [unit.id, key])

  if (unit.agenda.mode !== 'appointment') return null
  if (loaded?.key !== key) return <SettingsSectionSkeleton groups={[2]} />
  if (!loaded.data) return null
  const { readiness, qr } = loaded.data
  return (
    <>
      <SettingsGroup
        title={
          <span className="inline-flex items-center gap-1">
            Agendamento online
            <FieldInfo label="Sobre o agendamento online">
              Assim que os requisitos abaixo forem atendidos, a agenda fica visível aos clientes
              automaticamente, sem botão de publicar. Some sozinha do público se faltar algum.
            </FieldInfo>
          </span>
        }
        action={
          readiness.ready ? (
            <Badge variant="success">No ar</Badge>
          ) : (
            <Badge variant="secondary">Fora do ar</Badge>
          )
        }
        listLabel="Requisitos do agendamento online"
      >
        {Object.values(UNIT_REQUIREMENTS).map((req) => {
          const ok = !readiness.missing.includes(req)
          return (
            <SettingsItem
              as="li"
              key={req}
              leading={
                ok ? (
                  <Check className="text-success size-4" aria-label="Feito" />
                ) : (
                  <X className="text-muted-foreground size-4" aria-label="Falta" />
                )
              }
              label={req}
            />
          )
        })}
      </SettingsGroup>
      {qr ? (
        <SettingsGroup
          title={
            <span className="inline-flex items-center gap-1">
              QR pra agendamento
              <FieldInfo label="Sobre o QR pra agendamento">
                Cole no balcão, no Instagram ou em um flyer. Quem escaneia entra na agenda desta
                unidade: escolhe serviço, horário, faz login e confirma. O cadastro acontece
                automaticamente.
              </FieldInfo>
            </span>
          }
        >
          <SettingsBlock className="items-center">
            <div
              className="bg-background rounded-xl border p-4"
              role="img"
              dangerouslySetInnerHTML={{ __html: qr.svg }}
              aria-label={`QR code para ${qr.url}`}
            />
            <div className="space-y-0.5 text-center">
              <p className="text-ui font-medium">{unit.name}</p>
              <p className="text-muted-foreground font-mono text-xs">/{qr.unitSlug}</p>
            </div>
            <code className="bg-muted text-muted-foreground w-full max-w-xs truncate rounded-md px-3 py-1.5 text-center font-mono text-xs">
              {qr.url}
            </code>
            <CopyPublicUrlButton url={qr.url} />
          </SettingsBlock>
        </SettingsGroup>
      ) : null}
    </>
  )
}
