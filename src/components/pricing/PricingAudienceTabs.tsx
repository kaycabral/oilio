'use client'

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@cbrl/design'
import type { ReactNode } from 'react'

export function PricingAudienceTabs({
  business,
  scale,
}: {
  business: ReactNode
  scale: ReactNode
}) {
  return (
    <Tabs defaultValue="business" className="flex flex-col items-center gap-8">
      <TabsList>
        <TabsTrigger value="business">Negócio</TabsTrigger>
        <TabsTrigger value="scale">Escala</TabsTrigger>
      </TabsList>
      <TabsContent value="business" className="w-full">
        {business}
      </TabsContent>
      <TabsContent value="scale" className="w-full">
        {scale}
      </TabsContent>
    </Tabs>
  )
}
