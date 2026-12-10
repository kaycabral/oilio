export const CONTINGENCY_TRANSMISSION_HOURS = 24

export function contingencyDeadline(since: string): Date {
  return new Date(new Date(since).getTime() + CONTINGENCY_TRANSMISSION_HOURS * 60 * 60 * 1000)
}

export function formatDeadline(deadline: Date, timeZone?: string): string {
  return deadline.toLocaleString('pt-BR', {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}
