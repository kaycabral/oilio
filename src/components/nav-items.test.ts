import { BarChart3, Lock, PackageOpen } from 'lucide-react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { buildMembership } from '@/shared/fixtures/domain-builders'
import { getNavSections, getSearchShortcuts, navRowExtra, type NavOrgSignals } from './nav-items'

import type { AccessKind } from '@/domain'
import type { Tier } from '@/domain/billing/tiers'

const NOW = '2026-01-01T00:00:00.000Z'
const withAgenda: NavOrgSignals = { usesAgenda: true }

const FLAG_VARS = ['NEXT_PUBLIC_FF_FINANCE', 'NEXT_PUBLIC_FF_COPILOT'] as const

beforeEach(() => {
  for (const v of FLAG_VARS) process.env[v] = 'true'
})

afterEach(() => {
  for (const v of FLAG_VARS) delete process.env[v]
})

function sectionsFor(role: AccessKind, signals: NavOrgSignals = withAgenda, tier: Tier = 'pro') {
  return getNavSections(buildMembership('t1', 'u1', NOW, { accessKind: role }), signals, tier)
}

function labels(role: AccessKind, signals?: NavOrgSignals, tier?: Tier): string[] {
  return sectionsFor(role, signals, tier)
    .flatMap((s) => s.items)
    .map((i) => i.label)
}

describe('getNavSections', () => {
  it('shows every operational section + manageOrg item to an owner', () => {
    const sections = sectionsFor('owner')
    expect(sections.map((s) => s.label)).toEqual(['', 'Operação', 'Cadastros'])
    expect(labels('owner')[0]).toBe('Painel')
    expect(labels('owner')).toEqual(expect.arrayContaining(['Relatórios', 'Copiloto', 'Painel']))
    expect(labels('owner')).not.toEqual(
      expect.arrayContaining(['Perfil', 'Privacidade', 'Plano e cobrança']),
    )
  })

  it('keeps Negócios and Equipe out of the sidebar (they live in Configurações)', () => {
    const flat = labels('owner')
    expect(flat).not.toContain('Negócios')
    expect(flat).not.toContain('Equipe')
    expect(flat).not.toContain('Empresa')
    expect(flat).not.toContain('Unidades')
  })

  it('drops manageOrg items for a receptionist', () => {
    const flat = labels('receptionist')
    expect(flat).not.toContain('Relatórios')
    expect(flat).not.toContain('Painel')
    expect(flat).not.toContain('Equipe')
    expect(flat).toContain('Clientes')
    expect(flat).not.toContain('Perfil')
    expect(flat).not.toContain('Privacidade')
  })

  it('hides Agenda when the org does not use appointment hours', () => {
    expect(labels('owner', { usesAgenda: false })).not.toContain('Agenda')
    expect(labels('owner', { usesAgenda: true })).toContain('Agenda')
  })

  it('hides Assinaturas and Planos from a business without appointments', () => {
    const retail = labels('owner', { usesAgenda: false })
    expect(retail).not.toContain('Assinaturas')
    expect(retail).not.toContain('Planos')
    expect(labels('owner')).toEqual(expect.arrayContaining(['Assinaturas', 'Planos']))
  })

  it('strips the internal `requires`/`requiresTier` flags from the emitted items', () => {
    for (const item of sectionsFor('owner').flatMap((s) => s.items)) {
      expect(item).not.toHaveProperty('requires')
      expect(item).not.toHaveProperty('requiresTier')
    }
  })

  describe('billing/tier axis', () => {
    it('shows plan-gated surfaces to a Free owner behind a lock', () => {
      const items = sectionsFor('owner', withAgenda, 'free').flatMap((s) => s.items)
      const reports = items.find((i) => i.label === 'Relatórios')
      expect(reports?.icon).toBe(BarChart3)
      expect(reports?.trailingIcon).toBe(Lock)
      expect(items.find((i) => i.label === 'Clientes')?.trailingIcon).toBeUndefined()
    })

    it('keeps ungated surfaces for a Free owner', () => {
      const free = labels('owner', withAgenda, 'free')
      expect(free).toEqual(expect.arrayContaining(['Agenda', 'Vendas', 'Clientes', 'Catálogo']))
    })

    it('shows every plan-gated surface to a Pro owner', () => {
      const pro = labels('owner', withAgenda, 'pro')
      expect(pro).toEqual(
        expect.arrayContaining(['Planos', 'Assinaturas', 'Relatórios', 'Copiloto']),
      )
    })

    it('keeps Planos in Cadastros on Free (one plan is included, capped by quota)', () => {
      const sections = sectionsFor('owner', withAgenda, 'free')
      const cadastros = sections.find((s) => s.label === 'Cadastros')
      expect(cadastros?.items.map((i) => i.label)).toEqual(['Clientes', 'Catálogo', 'Planos'])
    })
  })

  describe('dark-launch flag axis', () => {
    it('hides Financeiro and Copiloto when their flags are off, even for a Pro owner', () => {
      delete process.env.NEXT_PUBLIC_FF_FINANCE
      delete process.env.NEXT_PUBLIC_FF_COPILOT
      const pro = labels('owner', withAgenda, 'pro')
      expect(pro).not.toContain('Financeiro')
      expect(pro).not.toContain('Copiloto')
      expect(pro).toEqual(expect.arrayContaining(['Vendas', 'Relatórios', 'Planos']))
    })

    it('hides Financeiro even when flag on but role lacks manageOrg', () => {
      const receptionist = labels('receptionist', withAgenda, 'pro')
      expect(receptionist).not.toContain('Financeiro')
    })

    it('shows Copiloto only behind the flag, locked off-plan', () => {
      expect(labels('owner', withAgenda, 'free')).toContain('Copiloto')
      delete process.env.NEXT_PUBLIC_FF_COPILOT
      expect(labels('owner', withAgenda, 'free')).not.toContain('Copiloto')
      expect(labels('owner', withAgenda, 'pro')).not.toContain('Copiloto')
      process.env.NEXT_PUBLIC_FF_COPILOT = 'true'
      expect(labels('owner', withAgenda, 'pro')).toContain('Copiloto')
    })

    it('strips the internal requiresFlag flag from the emitted items', () => {
      for (const item of sectionsFor('owner').flatMap((s) => s.items)) {
        expect(item).not.toHaveProperty('requiresFlag')
      }
    })
  })
})

describe('getSearchShortcuts', () => {
  function shortcutsFor(role: AccessKind) {
    return getSearchShortcuts(
      buildMembership('t1', 'u1', NOW, { accessKind: role }),
      withAgenda,
      'pro',
    )
  }

  it('offers the catalog actions, without the gate fields, to whoever manages the catalog', () => {
    const shortcuts = shortcutsFor('owner')
    expect(shortcuts.map((s) => s.label)).toContain('Escanear produtos')
    expect(shortcuts.find((s) => s.href === '/catalog/scan')).not.toHaveProperty('requires')
  })

  it('hides them from a member without catalog permission', () => {
    expect(shortcutsFor('receptionist')).toEqual([])
  })
})

describe('Notas de compra behind the org flag', () => {
  const owner = buildMembership('t1', 'u1', NOW, { accessKind: 'owner' })
  const catalog = {
    href: '/catalog',
    label: 'Catálogo',
    icon: PackageOpen,
    match: 'prefix' as const,
  }
  it('hides the shortcut and the row action without the flag', () => {
    const hrefs = (inboundNfe: boolean) =>
      getSearchShortcuts(owner, { usesAgenda: true, inboundNfe }, 'pro').map((item) => item.href)
    expect(hrefs(false)).not.toContain('/catalog/purchases')
    expect(hrefs(true)).toContain('/catalog/purchases')
    const actions = (inboundNfe: boolean) =>
      (navRowExtra(catalog, { usesAgenda: true, inboundNfe })?.actions ?? []).map(
        (action) => action.label,
      )
    expect(actions(false)).not.toContain('Notas de compra')
    expect(actions(true)).toContain('Notas de compra')
  })
})
