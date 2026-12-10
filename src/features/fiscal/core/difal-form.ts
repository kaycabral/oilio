export type DifalRateInput = { state: string; internalRate: number | null; fcpRate: number }

function text(formData: FormData, name: string): string {
  const value = formData.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

function rate(formData: FormData, name: string): number | null | undefined {
  const raw = text(formData, name).replace(',', '.')
  if (raw === '') return undefined
  const value = Number(raw)
  return Number.isFinite(value) && value >= 0 && value <= 100 ? value : null
}

export function parseDifalRateForm(formData: FormData): DifalRateInput | string {
  const state = text(formData, 'state').toUpperCase()
  if (!/^[A-Z]{2}$/.test(state)) return 'UF inválida'
  if (formData.get('reset') === 'on') return { state, internalRate: null, fcpRate: 0 }
  const internalRate = rate(formData, 'internalRate')
  const fcpRate = rate(formData, 'fcpRate')
  if (internalRate === undefined) return 'Informe a alíquota interna'
  if (internalRate === null || fcpRate === null) return 'Alíquotas vão de 0 a 100%'
  return { state, internalRate, fcpRate: fcpRate ?? 0 }
}
