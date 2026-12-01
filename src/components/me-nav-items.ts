import type { NavSection } from '@cbrl/design'
import { CalendarDays, CreditCard } from 'lucide-react'

export const ME_NAV_SECTIONS: NavSection[] = [
  {
    label: '',
    items: [
      { href: '/me/appointments', label: 'Agendamentos', icon: CalendarDays, match: 'prefix' },
      { href: '/me/subscriptions', label: 'Assinaturas', icon: CreditCard, match: 'prefix' },
    ],
  },
]
