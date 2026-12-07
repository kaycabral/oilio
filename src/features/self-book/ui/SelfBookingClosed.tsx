import { Button, EmptyState, WhatsappIcon } from '@cbrl/design'
import { CalendarX } from 'lucide-react'

/** @remarks What a customer sees when the unit's online booking is closed for the month. */
export function SelfBookingClosed({
  unitName,
  mobile,
}: {
  unitName: string
  mobile: string | null
}) {
  return (
    <main className="mx-auto max-w-2xl px-4 py-12">
      <EmptyState
        icon={<CalendarX />}
        title="Agenda online indisponível"
        description={`Para agendar em ${unitName}, fale com a gente pelo WhatsApp.`}
        actionSlot={
          mobile ? (
            <Button asChild>
              <a href={`https://wa.me/${mobile}`} target="_blank" rel="noopener noreferrer">
                <WhatsappIcon aria-hidden />
                Falar pelo WhatsApp
              </a>
            </Button>
          ) : undefined
        }
      />
    </main>
  )
}
