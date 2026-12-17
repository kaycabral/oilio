import { describe, expect, it } from 'vitest'

import { BrasilApiCnpjResponse, normalizeCompanyLookup } from './company-lookup'

const decode = (value: unknown) => BrasilApiCnpjResponse.parse(value)

describe('normalizeCompanyLookup', () => {
  it('maps the real CABRAL TECNOLOGIA payload (Simples, micro, ATIVA)', () => {
    const raw = decode({
      cnpj: '40148980000199',
      razao_social: 'CABRAL TECNOLOGIA LTDA',
      nome_fantasia: 'CABRAL TECNOLOGIA',
      descricao_situacao_cadastral: 'ATIVA',
      opcao_pelo_simples: true,
      opcao_pelo_mei: false,
      codigo_porte: 1,
      cnae_fiscal: 6201501,
      cnae_fiscal_descricao: 'Desenvolvimento de programas de computador sob encomenda',
      cnaes_secundarios: [{ codigo: 6202300, descricao: 'Desenvolvimento customizável' }],
      natureza_juridica: 'Sociedade Empresária Limitada',
      capital_social: 1000,
      data_inicio_atividade: '2020-12-17',
    })

    const result = normalizeCompanyLookup(raw, '40148980000199')

    expect(result.legalName).toBe('CABRAL TECNOLOGIA LTDA')
    expect(result.tradeName).toBe('CABRAL TECNOLOGIA')
    expect(result.profile).toEqual({
      taxId: '40148980000199',
      isMei: false,
      taxRegime: 'simples_nacional',
      primaryActivity: {
        code: '6201501',
        description: 'Desenvolvimento de programas de computador sob encomenda',
      },
      secondaryActivities: [{ code: '6202300', description: 'Desenvolvimento customizável' }],
      companySize: 'micro',
      legalNature: 'Sociedade Empresária Limitada',
      registrationStatus: 'ATIVA',
      shareCapital: 1000,
      activityStartedAt: '2020-12-17',
    })
  })

  it('flags MEI and derives the mei regime', () => {
    const raw = decode({
      razao_social: 'JOAO DA SILVA 12345678900',
      opcao_pelo_simples: true,
      opcao_pelo_mei: true,
      codigo_porte: 1,
    })
    const result = normalizeCompanyLookup(raw, '11111111000111')
    expect(result.profile.isMei).toBe(true)
    expect(result.profile.taxRegime).toBe('mei')
  })

  it('degrades a partial response to safe defaults (no throw)', () => {
    const raw = decode({})
    const result = normalizeCompanyLookup(raw, '22222222000122')
    expect(result.legalName).toBe('')
    expect(result.tradeName).toBeNull()
    expect(result.profile.taxRegime).toBe('other')
    expect(result.profile.companySize).toBe('other')
    expect(result.profile.shareCapital).toBe(0)
    expect(result.profile.secondaryActivities).toEqual([])
  })

  it('coerces a string capital_social and empties a blank trade name', () => {
    const raw = decode({ nome_fantasia: '   ', capital_social: '50000' })
    const result = normalizeCompanyLookup(raw, '33333333000133')
    expect(result.profile.shareCapital).toBe(50000)
    expect(result.tradeName).toBeNull()
  })

  it('maps the Receita address, joining the street kind and dropping S/N', () => {
    const raw = decode({
      cep: '69005070',
      uf: 'am',
      municipio: 'MANAUS',
      bairro: 'CENTRO',
      descricao_tipo_de_logradouro: 'RUA',
      logradouro: 'DOS ANDRADAS',
      numero: 'S/N',
      complemento: '',
      codigo_municipio_ibge: 1302603,
    })
    expect(normalizeCompanyLookup(raw, '40148980000199').address).toEqual({
      postalCode: '69005070',
      state: 'AM',
      city: 'MANAUS',
      neighborhood: 'CENTRO',
      street: 'RUA DOS ANDRADAS',
      number: null,
      complement: null,
      cityIbgeCode: '1302603',
    })
  })

  it('keeps a street that already carries its kind and pads a numeric CEP', () => {
    const raw = decode({
      cep: 1310100,
      uf: 'SP',
      municipio: 'SAO PAULO',
      descricao_tipo_de_logradouro: 'AVENIDA',
      logradouro: 'AVENIDA PAULISTA',
      numero: 1000,
      complemento: 'SALA 1',
    })
    expect(normalizeCompanyLookup(raw, '40148980000199').address).toMatchObject({
      postalCode: '01310100',
      street: 'AVENIDA PAULISTA',
      number: '1000',
      complement: 'SALA 1',
      neighborhood: '',
      cityIbgeCode: null,
    })
  })

  it('has no address without state or city', () => {
    expect(normalizeCompanyLookup(decode({ municipio: 'MANAUS' }), '1').address).toBeNull()
    expect(normalizeCompanyLookup(decode({ uf: 'AM' }), '1').address).toBeNull()
    expect(
      normalizeCompanyLookup(decode({ uf: 'AM', municipio: 'MANAUS' }), '1').address,
    ).toMatchObject({ postalCode: '', street: '' })
  })
})
