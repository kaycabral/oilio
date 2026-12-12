'use client'

import { Address, normalizeTaxId } from '@/domain'
import { formalizeUnit } from '@/features/company/adapters/formalize.actions'
import { sameStateAndCity } from '@/features/company/core/formalize'
import { readJson } from '@/shared/http'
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

type CompanyLookupResponse = {
  profile: {
    taxId: string
    isMei: boolean
    taxRegime: 'mei' | 'simples_nacional' | 'other'
    primaryActivity: { code: string; description: string }
    secondaryActivities: { code: string; description: string }[]
    companySize: 'micro' | 'small' | 'other'
    legalNature: string
    registrationStatus: string
    shareCapital: number
    activityStartedAt: string
  }
  legalName: string
  tradeName: string | null
  address: Address | null
}

const REGIME_LABELS: Record<CompanyLookupResponse['profile']['taxRegime'], string> = {
  mei: 'MEI',
  simples_nacional: 'Simples Nacional',
  other: 'Outro',
}

const SIZE_LABELS: Record<CompanyLookupResponse['profile']['companySize'], string> = {
  micro: 'Microempresa',
  small: 'Pequeno porte',
  other: 'Demais',
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null
}

function asString(v: unknown): string {
  return typeof v === 'string' ? v : ''
}

function asNumber(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0
}

function asCnae(v: unknown): { code: string; description: string } {
  if (!isRecord(v)) return { code: '', description: '' }
  return { code: asString(v.code), description: asString(v.description) }
}

function asRegime(v: unknown): CompanyLookupResponse['profile']['taxRegime'] {
  return v === 'mei' || v === 'simples_nacional' ? v : 'other'
}

function asSize(v: unknown): CompanyLookupResponse['profile']['companySize'] {
  return v === 'micro' || v === 'small' ? v : 'other'
}

function validateLookup(data: unknown): CompanyLookupResponse {
  if (!isRecord(data) || !isRecord(data.profile)) throw new Error('Resposta inválida')
  const p = data.profile
  if (typeof p.taxId !== 'string' || typeof data.legalName !== 'string') {
    throw new Error('Resposta inválida')
  }
  const secondary = Array.isArray(p.secondaryActivities) ? p.secondaryActivities.map(asCnae) : []
  return {
    profile: {
      taxId: p.taxId,
      isMei: p.isMei === true,
      taxRegime: asRegime(p.taxRegime),
      primaryActivity: asCnae(p.primaryActivity),
      secondaryActivities: secondary,
      companySize: asSize(p.companySize),
      legalNature: asString(p.legalNature),
      registrationStatus: asString(p.registrationStatus),
      shareCapital: asNumber(p.shareCapital),
      activityStartedAt: asString(p.activityStartedAt),
    },
    legalName: data.legalName,
    tradeName: typeof data.tradeName === 'string' ? data.tradeName : null,
    address: asAddress(data.address),
  }
}

function asAddress(v: unknown): Address | null {
  const parsed = Address.safeParse(v)
  return parsed.success ? parsed.data : null
}

function formatAddress(address: Address | null): string {
  if (!address) return '—'
  const street = [address.street, address.number].filter(Boolean).join(', ')
  const place = [address.neighborhood, `${address.city}/${address.state}`].filter(Boolean)
  return [street, ...place].filter(Boolean).join(' — ')
}

function validateErrorBody(data: unknown): { error?: string } {
  if (!isRecord(data)) return {}
  return { error: typeof data.error === 'string' ? data.error : undefined }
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
  const [lookup, setLookup] = useState<CompanyLookupResponse | null>(null)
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
      const res = await fetch(`/api/tax-id/${digits}`)
      if (!res.ok) {
        const body = await readJson(res, validateErrorBody).catch((): { error?: string } => ({}))
        setError(body.error ?? 'Falha na consulta do CNPJ. Tente novamente.')
        return
      }
      const data = await readJson(res, validateLookup)
      setLookup(data)
      setUseReceitaAddress(data.address !== null && !sameStateAndCity(unitAddress, data.address))
      setStep('review')
    } catch {
      setError('Falha na consulta do CNPJ. Tente novamente.')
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
