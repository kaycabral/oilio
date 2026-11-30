'use client'

import { Badge, Tabs, TabsList, TabsTrigger } from '@cbrl/design'
import { useState, type ReactNode } from 'react'

export type BillingCycle = 'monthly' | 'annual'

export function PricingCycleToggle({ children }: { children: ReactNode }) {
  const [cycle, setCycle] = useState<BillingCycle>('annual')

  return (
    <div data-cycle={cycle} className="group/pricing flex flex-col gap-8">
      <div className="flex flex-col items-center gap-2">
        <Tabs
          value={cycle}
          onValueChange={(value) => {
            if (value === 'monthly' || value === 'annual') setCycle(value)
          }}
        >
          <TabsList>
            <TabsTrigger value="monthly">Mensal</TabsTrigger>
            <TabsTrigger value="annual">
              Anual
              <Badge variant="secondary" className="ml-2">
                2 meses grátis
              </Badge>
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      {children}
    </div>
  )
}
