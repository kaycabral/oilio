'use client'

import { type Address, normalizeTaxId } from '@/domain'
import { formalizeUnit } from '@/features/company/adapters/formalize.actions'
import { sameStateAndCity } from '@/features/company/core/formalize'
import type { CompanyLookup } from '@/shared/company/company-lookup'
import { lookupCompany } from '@/shared/lookup/lookup'
import { formatCnpj, isValidCnpj, maskCnpj } from '@cbrl/br/tax-id'
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Switch,
} from '@cbrl/design'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'

const REGIME_LABELS: Record<CompanyLookup['profile']['taxRegime'], string> = {
  mei: 'MEI',
  simples_nacional: 'Simples Nacional',
  other: 'Outro',
}

const SIZE_LABELS: Record<CompanyLookup['profile']['companySize'], string> = {
  micro: 'Microempresa',
  small: 'Pequeno porte',
  other: 'Demais',
}

function formatAddress(address: Address | null): string {
  if (!address) return '—'
  const street = [address.street, address.number].filter(Boolean).join(', ')
  const place = [address.neighborhood, `${address.city}/${address.state}`].filter(Boolean)
  return [street, ...place].filter(Boolean).join(' — ')
}

type Step = 'input' | 'review'

function ReceitaAddressInputs({ address }: { address: Address }) {
  return (
    <>
      <input type="hidden" name="useReceitaAddress" value="on" />
      <input type="hidden" name="address" value={JSON.stringify(address)} />
    </>
  )
}

function ReceitaAddressOffer({
  address,
  unitAddress,
  checked,
  onCheckedChange,
}: {
  address: Address | null
  unitAddress: Address
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}) {
  if (!address) return null
  const differs = !sameStateAndCity(unitAddress, address)
  return (
    <div className="flex flex-col gap-2">
      {differs ? (
        <p className="bg-warning-muted text-warning-muted-foreground text-ui rounded-md px-3 py-2">
          O endereço desta unidade não é do mesmo município e UF do CNPJ. A nota fiscal usa a UF da
          unidade para o emitente e para validar a Inscrição Estadual.
        </p>
      ) : null}
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor="formalize-use-receita-address">
          Usar o endereço da Receita nesta unidade
        </Label>
        <Switch
          id="formalize-use-receita-address"
          checked={checked}
          onCheckedChange={onCheckedChange}
        />
      </div>
      <p className="text-ui text-muted-foreground">
        Deixe desligado se esta unidade fica em outro endereço (filial ou ponto de venda diferente
        da sede).
      </p>
    </div>
  )
}

export function FormalizeFlow({ unitId, unitAddress }: { unitId: string; unitAddress: Address }) {
  const [step, setStep] = useState<Step>('input')
  const [cnpj, setCnpj] = useState('')
  const [lookup, setLookup] = useState<CompanyLookup | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [looking, setLooking] = useState(false)
  const [useReceitaAddress, setUseReceitaAddress] = useState(false)
  const [confirming, startConfirm] = useTransition()

  const digits = normalizeTaxId(cnpj)
  const canLookup = isValidCnpj(digits)

  async function onLookup() {
    setError(null)
    setLooking(true)
    try {
      const result = await lookupCompany(digits)
      if (!result.ok) {
        setError(result.error ?? 'Falha na consulta do CNPJ. Tente novamente.')
        return
      }
      const data = result.data
      setLookup(data)
      setUseReceitaAddress(data.address !== null && !sameStateAndCity(unitAddress, data.address))
      setStep('review')
    } finally {
      setLooking(false)
    }
  }

  function onConfirm(formData: FormData) {
    setError(null)
    startConfirm(async () => {
      const res = await formalizeUnit(formData)
      if (!res.ok) setError(res.error)
      else toast.success('Unidade formalizada')
    })
  }

  if (step === 'review' && lookup) {
    const { profile, legalName, tradeName, address } = lookup
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-body">Confira os dados da Receita</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p className="text-muted-foreground text-ui">
            Confirme que estes são os dados da sua empresa antes de formalizar. A formalização é um
            upgrade — nada do que você já cadastrou é perdido.
          </p>
          <dl className="text-ui grid grid-cols-1 gap-2 sm:grid-cols-[10rem_1fr]">
            <dt className="text-muted-foreground">CNPJ</dt>
            <dd>{formatCnpj(profile.taxId)}</dd>
            <dt className="text-muted-foreground">Razão social</dt>
            <dd className="font-medium">{legalName}</dd>
            <dt className="text-muted-foreground">Nome fantasia</dt>
            <dd>{tradeName ?? '—'}</dd>
            <dt className="text-muted-foreground">Regime tributário</dt>
            <dd>{REGIME_LABELS[profile.taxRegime]}</dd>
            <dt className="text-muted-foreground">CNAE principal</dt>
            <dd>
              {profile.primaryActivity.code}
              {profile.primaryActivity.description
                ? ` — ${profile.primaryActivity.description}`
                : ''}
            </dd>
            <dt className="text-muted-foreground">Porte</dt>
            <dd>{SIZE_LABELS[profile.companySize]}</dd>
            <dt className="text-muted-foreground">Situação cadastral</dt>
            <dd>{profile.registrationStatus}</dd>
            <dt className="text-muted-foreground">Endereço</dt>
            <dd>{formatAddress(address)}</dd>
          </dl>

          <ReceitaAddressOffer
            address={address}
            unitAddress={unitAddress}
            checked={useReceitaAddress}
            onCheckedChange={setUseReceitaAddress}
          />

          {error ? <p className="text-destructive text-ui">{error}</p> : null}

          <form action={onConfirm} className="flex justify-end gap-2">
            <input type="hidden" name="unitId" value={unitId} />
            <input type="hidden" name="taxId" value={profile.taxId} />
            <input type="hidden" name="legalName" value={legalName} />
            <input type="hidden" name="tradeName" value={tradeName ?? ''} />
            <input type="hidden" name="profile" value={JSON.stringify(profile)} />
            {address && useReceitaAddress ? <ReceitaAddressInputs address={address} /> : null}
            <Button
              type="button"
              variant="outline"
              disabled={confirming}
              onClick={() => {
                setStep('input')
                setError(null)
              }}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={confirming}>
              {confirming ? 'Formalizando…' : 'Confirmar e formalizar'}
            </Button>
          </form>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-body">Formalizar unidade</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-muted-foreground text-ui">
          Tem CNPJ? Informe-o para anexar a identidade fiscal a esta unidade. Buscamos os dados na
          Receita e você confirma antes de formalizar.
        </p>
        <div className="flex flex-col gap-2">
          <Label htmlFor="formalize-cnpj">CNPJ</Label>
          <Input
            autoComplete="off"
            id="formalize-cnpj"
            name="cnpj"
            inputMode="numeric"
            placeholder="00.000.000/0000-00"
            value={cnpj}
            onChange={(e) => setCnpj(maskCnpj(e.target.value))}
          />
        </div>
        {error ? <p className="text-destructive text-ui">{error}</p> : null}
        <div className="flex justify-end">
          <Button
            type="button"
            disabled={!canLookup || looking}
            onClick={() => {
              void onLookup()
            }}
          >
            {looking ? 'Consultando…' : 'Consultar CNPJ'}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
