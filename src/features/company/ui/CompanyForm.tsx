'use client'

import { ORG_DESCRIPTION_MAX, VERTICALS, type Org, type Vertical } from '@/domain'
import { updateCompany } from '@/features/company/adapters/company.actions'
import { useAutosaveForm } from '@/hooks/use-autosave-form'
import {
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SettingsGroup,
  SettingsItem,
  Textarea,
} from '@cbrl/design'

const VERTICAL_LABELS: Record<Vertical, string> = {
  barbershop: 'Barbearia',
  auto_wash: 'Lavagem automotiva',
  auto_detailing: 'Estética automotiva',
  other: 'Outro',
}

export function CompanyForm({ org, canManage }: { org: Org; canManage: boolean }) {
  const { formProps, error, pending, saveSoon, saveAction } = useAutosaveForm(
    updateCompany,
    'Negócio atualizado',
  )

  return (
    <form {...formProps} className="contents" aria-busy={pending}>
      {saveAction}
      <fieldset disabled={!canManage} className="contents">
        <SettingsGroup title="Negócio">
          <SettingsItem htmlFor="company-name" label="Nome" description={error ?? undefined}>
            <Input
              autoComplete="off"
              id="company-name"
              name="name"
              defaultValue={org.name}
              required
              minLength={2}
            />
          </SettingsItem>

          <SettingsItem htmlFor="company-vertical" label="Segmento">
            <Select name="vertical" defaultValue={org.vertical} required onValueChange={saveSoon}>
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
            htmlFor="company-website"
            label="Site"
            info="Site ou domínio da marca (opcional)."
          >
            <Input
              autoComplete="off"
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
            htmlFor="company-brandingLogoUrl"
            label="URL do logo"
            info={`Aparece na página pública app/${org.slug || 'sua-empresa'}.`}
          >
            <Input
              autoComplete="off"
              id="company-brandingLogoUrl"
              name="brandingLogoUrl"
              type="url"
              defaultValue={org.branding.logoUrl ?? ''}
              placeholder="https://..."
              maxLength={2048}
            />
          </SettingsItem>
          <SettingsItem htmlFor="company-brandingBannerUrl" label="URL do banner">
            <Input
              autoComplete="off"
              id="company-brandingBannerUrl"
              name="brandingBannerUrl"
              type="url"
              defaultValue={org.branding.bannerUrl ?? ''}
              placeholder="https://..."
              maxLength={2048}
            />
          </SettingsItem>
          <SettingsItem
            htmlFor="company-brandingDescription"
            label="Descrição curta"
            layout="stacked"
            info={`Até ${ORG_DESCRIPTION_MAX} caracteres.`}
          >
            <Textarea
              autoComplete="off"
              id="company-brandingDescription"
              name="brandingDescription"
              defaultValue={org.branding.description ?? ''}
              rows={3}
              maxLength={ORG_DESCRIPTION_MAX}
              placeholder="Apresente o estabelecimento em poucas linhas."
            />
          </SettingsItem>
        </SettingsGroup>
      </fieldset>
    </form>
  )
}
