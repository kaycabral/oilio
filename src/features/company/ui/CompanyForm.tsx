'use client'

import { ORG_DESCRIPTION_MAX, VERTICALS, type Org, type Vertical } from '@/domain'
import { updateCompany } from '@/features/company/adapters/company.actions'
import { useFormValidity } from '@/hooks/use-form-validity'
import {
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SettingsGroup,
  SettingsItem,
  Textarea,
} from '@cbrl/design'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'

const VERTICAL_LABELS: Record<Vertical, string> = {
  barbershop: 'Barbearia',
  auto_wash: 'Lavagem automotiva',
  auto_detailing: 'Estética automotiva',
  other: 'Outro',
}

export function CompanyForm({ org, canManage }: { org: Org; canManage: boolean }) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const { formRef, isValid, refresh } = useFormValidity()

  function onSubmit(formData: FormData) {
    setError(null)
    startTransition(async () => {
      const res = await updateCompany(formData)
      if (!res.ok) setError(res.error)
      else toast.success('Negócio atualizado')
    })
  }

  return (
    <form
      ref={formRef}
      action={onSubmit}
      onInput={refresh}
      onChange={refresh}
      className="grid gap-8"
    >
      <fieldset disabled={!canManage || pending} className="contents">
        <SettingsGroup
          title="Negócio"
          action={
            canManage ? (
              <Button type="submit" size="sm" disabled={pending || !isValid}>
                {pending ? 'Salvando…' : 'Salvar'}
              </Button>
            ) : undefined
          }
        >
          <SettingsItem label={<Label htmlFor="company-name">Nome</Label>}>
            <Input id="company-name" name="name" defaultValue={org.name} required minLength={2} />
          </SettingsItem>

          <SettingsItem label={<Label htmlFor="company-vertical">Segmento</Label>}>
            <Select name="vertical" defaultValue={org.vertical} required>
              <SelectTrigger id="company-vertical">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {VERTICALS.map((v) => (
                  <SelectItem key={v} value={v}>
                    {VERTICAL_LABELS[v]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </SettingsItem>

          <SettingsItem
            label={<Label htmlFor="company-website">Site</Label>}
            description="Site ou domínio da marca (opcional)."
          >
            <Input
              id="company-website"
              name="website"
              type="url"
              defaultValue={org.website ?? ''}
              placeholder="https://..."
              maxLength={2048}
            />
          </SettingsItem>
        </SettingsGroup>

        <SettingsGroup title="Identidade pública">
          <SettingsItem
            label={<Label htmlFor="company-brandingLogoUrl">URL do logo</Label>}
            description={`Aparece na página pública app/${org.slug || 'sua-empresa'}.`}
          >
            <Input
              id="company-brandingLogoUrl"
              name="brandingLogoUrl"
              type="url"
              defaultValue={org.branding.logoUrl ?? ''}
              placeholder="https://..."
              maxLength={2048}
            />
          </SettingsItem>
          <SettingsItem label={<Label htmlFor="company-brandingBannerUrl">URL do banner</Label>}>
            <Input
              id="company-brandingBannerUrl"
              name="brandingBannerUrl"
              type="url"
              defaultValue={org.branding.bannerUrl ?? ''}
              placeholder="https://..."
              maxLength={2048}
            />
          </SettingsItem>
          <SettingsItem
            label={<Label htmlFor="company-brandingDescription">Descrição curta</Label>}
            description={`Até ${ORG_DESCRIPTION_MAX} caracteres.`}
          >
            <Textarea
              id="company-brandingDescription"
              name="brandingDescription"
              defaultValue={org.branding.description ?? ''}
              rows={3}
              maxLength={ORG_DESCRIPTION_MAX}
              placeholder="Apresente o estabelecimento em poucas linhas."
            />
          </SettingsItem>
        </SettingsGroup>

        {error ? <p className="text-destructive text-sm">{error}</p> : null}
      </fieldset>
    </form>
  )
}
