'use client'

import { NOTIFICATION_TEMPLATE_PLACEHOLDERS, type MessageTemplate } from '@/domain'
import {
  updateMessageTemplate,
  type UpdateTemplateResult,
} from '@/features/settings/adapters/notifications.actions'
import { useSettingsReload } from '@/features/settings/ui/settings-modal-context'
import {
  Button,
  HighlightedTextarea,
  SettingsEmpty,
  SettingsGroup,
  SettingsItem,
  Switch,
} from '@cbrl/design'
import { useMemo, useState } from 'react'

const TYPE_LABELS: Record<string, string> = {
  birthday: 'Aniversário',
  subscription_expiring_tomorrow: 'Assinatura vencendo',
  subscription_expired: 'Assinatura vencida',
  subscription_overdue_followup: 'Lembrete de renovação',
  new_customer: 'Novo cliente',
}

function resultMessage(result: UpdateTemplateResult | null): string | undefined {
  if (!result) return undefined
  return result.ok ? 'Salvo!' : result.error
}

function templateLabel(type: string): string {
  return TYPE_LABELS[type] ?? type
}

export function NotificationTemplatesForm({
  templates,
  canManage,
}: {
  templates: MessageTemplate[]
  canManage: boolean
}) {
  const active = useMemo(() => templates.filter((t) => t.enabled), [templates])
  const disabled = useMemo(() => templates.filter((t) => !t.enabled), [templates])
  const reloadSection = useSettingsReload()

  return (
    <>
      <SettingsGroup title="Campos disponíveis">
        <SettingsItem
          label="Digite um destes na mensagem"
          description={`Ele é preenchido com os dados do cliente no envio: ${NOTIFICATION_TEMPLATE_PLACEHOLDERS.join(', ')}`}
        />
      </SettingsGroup>

      {active.length > 0 ? (
        active.map((t) => (
          <TemplateCard key={t.type} template={t} canManage={canManage} onSaved={reloadSection} />
        ))
      ) : (
        <SettingsEmpty>
          Nenhuma notificação ativa. Reative uma das opções abaixo para configurá-la.
        </SettingsEmpty>
      )}

      {disabled.length > 0 && (
        <DisabledTemplates templates={disabled} canManage={canManage} onSaved={reloadSection} />
      )}
    </>
  )
}

function TemplateCard({
  template,
  canManage,
  onSaved,
}: {
  template: MessageTemplate
  canManage: boolean
  onSaved: (() => void) | null
}) {
  const [body, setBody] = useState(template.body)
  const [enabled, setEnabled] = useState(template.enabled)
  const [pending, setPending] = useState(false)
  const [result, setResult] = useState<UpdateTemplateResult | null>(null)

  async function onSubmit(formData: FormData) {
    setPending(true)
    setResult(null)
    try {
      const r = await updateMessageTemplate(formData)
      setResult(r)
      if (r.ok) onSaved?.()
    } finally {
      setPending(false)
    }
  }

  return (
    <form action={onSubmit}>
      <input type="hidden" name="type" value={template.type} />
      <SettingsGroup
        title={templateLabel(template.type)}
        action={
          <Button type="submit" size="sm" variant="secondary" disabled={!canManage || pending}>
            {pending ? 'Salvando…' : 'Salvar'}
          </Button>
        }
      >
        <SettingsItem htmlFor={`enabled-${template.type}`} label="Ativo">
          <Switch
            id={`enabled-${template.type}`}
            name="enabled"
            checked={enabled}
            onCheckedChange={setEnabled}
            disabled={!canManage}
          />
        </SettingsItem>
        <SettingsItem
          layout="stacked"
          htmlFor={`body-${template.type}`}
          label="Mensagem"
          description={resultMessage(result)}
        >
          <HighlightedTextarea
            id={`body-${template.type}`}
            name="body"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            tokens={NOTIFICATION_TEMPLATE_PLACEHOLDERS}
            rows={4}
            disabled={!canManage || pending}
          />
        </SettingsItem>
      </SettingsGroup>
    </form>
  )
}

function DisabledTemplates({
  templates,
  canManage,
  onSaved,
}: {
  templates: MessageTemplate[]
  canManage: boolean
  onSaved: (() => void) | null
}) {
  return (
    <SettingsGroup title="Desativadas">
      {templates.map((t) => (
        <DisabledTemplateRow key={t.type} template={t} canManage={canManage} onSaved={onSaved} />
      ))}
    </SettingsGroup>
  )
}

function DisabledTemplateRow({
  template,
  canManage,
  onSaved,
}: {
  template: MessageTemplate
  canManage: boolean
  onSaved: (() => void) | null
}) {
  const [pending, setPending] = useState(false)

  async function reenable(formData: FormData) {
    setPending(true)
    try {
      const r = await updateMessageTemplate(formData)
      if (r.ok) onSaved?.()
    } finally {
      setPending(false)
    }
  }

  return (
    <form action={reenable}>
      <input type="hidden" name="type" value={template.type} />
      <input type="hidden" name="body" value={template.body} />
      <input type="hidden" name="enabled" value="on" />
      <SettingsItem label={templateLabel(template.type)}>
        <Button type="submit" variant="secondary" size="sm" disabled={!canManage || pending}>
          {pending ? 'Ativando…' : 'Ativar'}
        </Button>
      </SettingsItem>
    </form>
  )
}
