export type MemberStatusAction = 'suspend' | 'remove'

export function memberActionCopy(
  action: MemberStatusAction,
  suspended: boolean,
  name: string,
): { title: string; description: string; confirm: string; done: string } {
  if (action === 'remove') {
    return {
      title: `Remover ${name}?`,
      description:
        'O acesso termina em definitivo. Atendimentos, vendas e comissões continuam no histórico.',
      confirm: 'Remover',
      done: `${name} saiu da equipe`,
    }
  }
  if (suspended) {
    return {
      title: `Reativar ${name}?`,
      description: 'O membro volta a acessar e operar normalmente.',
      confirm: 'Reativar',
      done: 'Acesso reativado',
    }
  }
  return {
    title: `Suspender ${name}?`,
    description: 'O membro perde o acesso até ser reativado. Útil para férias ou afastamentos.',
    confirm: 'Suspender',
    done: 'Acesso suspenso',
  }
}

export function orphanUnitsWarning(unitIds: readonly string[]): string {
  const many = unitIds.length > 1
  return `${many ? 'As unidades' : 'A unidade'} ${unitIds.join(', ')} ${many ? 'ficaram' : 'ficou'} sem profissional ativo — os agendamentos ficarão sem horários até atribuir outro profissional.`
}

export function toggleInSet(set: ReadonlySet<string>, id: string, on: boolean): Set<string> {
  const next = new Set(set)
  if (on) next.add(id)
  else next.delete(id)
  return next
}
