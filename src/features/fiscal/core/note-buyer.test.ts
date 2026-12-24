import { describe, expect, it } from 'vitest'
import {
  formatNoteTaxId,
  maskNoteTaxId,
  noteBuyerPlan,
  noteBuyerTaxId,
  saveOffer,
  type SaleCustomer,
} from './note-buyer'

const maria: SaleCustomer = { id: 'c1', name: 'Maria', mobile: '', taxId: '52998224725' }
const joao: SaleCustomer = { id: 'c2', name: 'João', mobile: '', taxId: null }

describe('noteBuyerTaxId', () => {
  it('keeps the digits of a valid CPF or CNPJ', () => {
    expect(noteBuyerTaxId('529.982.247-25')).toBe('52998224725')
    expect(noteBuyerTaxId('11.444.777/0001-61')).toBe('11444777000161')
  })

  it('is null while incomplete or invalid', () => {
    expect(noteBuyerTaxId('529.982')).toBeNull()
    expect(noteBuyerTaxId('52998224726')).toBeNull()
  })
})

describe('formatNoteTaxId and maskNoteTaxId', () => {
  it('formats CPF and CNPJ, and nothing as empty', () => {
    expect(formatNoteTaxId('52998224725')).toBe('529.982.247-25')
    expect(formatNoteTaxId('11444777000161')).toBe('11.444.777/0001-61')
    expect(formatNoteTaxId(null)).toBe('')
  })

  it('masks complete ids and keeps partial digits', () => {
    expect(maskNoteTaxId('52998224725')).toBe('529.982.247-25')
    expect(maskNoteTaxId('5299a')).toBe('5299')
    expect(maskNoteTaxId('114447770001619999')).toBe('11.444.777/0001-61')
  })
})

describe('noteBuyerPlan', () => {
  it('looks the CPF up when the sale has no customer', () => {
    expect(noteBuyerPlan(null, '529.982.247-25')).toEqual({
      kind: 'lookup',
      taxId: '52998224725',
    })
  })

  it('does nothing while the id is incomplete', () => {
    expect(noteBuyerPlan(null, '529')).toEqual({ kind: 'none' })
  })

  it('offers to save the CPF on a customer without one', () => {
    expect(noteBuyerPlan(joao, '52998224725')).toEqual({
      kind: 'offer_save',
      taxId: '52998224725',
    })
  })

  it('never saves a CNPJ on the customer', () => {
    expect(noteBuyerPlan(joao, '11444777000161')).toEqual({ kind: 'none' })
  })

  it('keeps the sale with its customer when the note goes to someone else', () => {
    expect(noteBuyerPlan(maria, '39053344705')).toEqual({ kind: 'none' })
  })
})

describe('saveOffer', () => {
  const plan = noteBuyerPlan(joao, '52998224725')

  it('names the customer the CPF is saved on', () => {
    expect(saveOffer(plan, joao)).toEqual({
      taxId: '52998224725',
      label: 'Salvar CPF no cadastro de João',
    })
  })

  it('stays hidden without an offer or a customer', () => {
    expect(saveOffer({ kind: 'none' }, joao)).toBeNull()
    expect(saveOffer(plan, null)).toBeNull()
  })
})
