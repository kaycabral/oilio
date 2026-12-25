'use client'

import {
  loadAppointmentFormAction,
  type AppointmentFormData,
} from '@/features/agenda/adapters/appointment-form.action'
import { ShellAppointmentDialog } from '@/features/agenda/ui/ShellAppointmentDialog'
import { useQuotaGuard } from '@/features/billing/ui/QuotaGate'
import { loadCatalogCreateFormAction } from '@/features/catalog/adapters/catalog-create-form.action'
import type { CatalogCreateFormData } from '@/features/catalog/adapters/load-catalog'
import { productFiscalMode } from '@/features/catalog/core/product-fiscal'
import { CatalogItemDialog } from '@/features/catalog/ui/CatalogItemDialog'
import { CategoryDialog } from '@/features/catalog/ui/CategoryDialog'
import { CustomerDialog } from '@/features/customers/ui/CustomerDialog'
import { loadNewOrderAction } from '@/features/orders/adapters/new-order.action'
import type { OrderDetailProps } from '@/features/orders/ui/OrderDialog'
import { ShellOrderDialog } from '@/features/orders/ui/ShellOrderDialog'
import { loadPlanFormAction, type PlanFormData } from '@/features/plans/adapters/plan-form.action'
import { PlanDialog } from '@/features/plans/ui/PlanDialog'
import {
  loadSubscriptionFormAction,
  type SubscriptionFormData,
} from '@/features/subscriptions/adapters/subscription-form.action'
import { SubscriptionDialog } from '@/features/subscriptions/ui/SubscriptionDialog'
import { useRouter } from 'next/navigation'
import { createContext, useContext, useState, type ReactNode } from 'react'
import { toast } from 'sonner'

export type ShellDialog =
  'customer' | 'catalog-item' | 'category' | 'subscription' | 'appointment' | 'plan' | 'order'

const ShellCreateContext = createContext<(dialog: ShellDialog) => void>(() => undefined)

export function useShellCreate(): (dialog: ShellDialog) => void {
  return useContext(ShellCreateContext)
}

export function ShellCreateHost({ children }: { children: ReactNode }) {
  const router = useRouter()
  const [open, setOpen] = useState<ShellDialog | null>(null)
  const [key, setKey] = useState(0)
  const [itemForm, setItemForm] = useState<CatalogCreateFormData | null>(null)
  const guardCustomer = useQuotaGuard('customers')
  const guardItem = useQuotaGuard('catalogItems')
  const guardCategory = useQuotaGuard('categories')
  const guardSubscription = useQuotaGuard('subscriptions')
  const [subscriptionForm, setSubscriptionForm] = useState<Extract<
    SubscriptionFormData,
    { ok: true }
  > | null>(null)

  const show = (dialog: ShellDialog) => () => {
    setKey((k) => k + 1)
    setOpen(dialog)
  }

  const openItem = () => {
    void loadCatalogCreateFormAction().then((form) => {
      if (!form) {
        toast.error('Você não tem permissão para cadastrar itens.')
        return
      }
      setItemForm(form)
      show('catalog-item')()
    })
  }

  const openSubscription = () => {
    void loadSubscriptionFormAction().then((form) => {
      if (!form.ok) {
        toast.error(
          form.reason === 'locked'
            ? 'Assinaturas fazem parte do plano Pro.'
            : 'Você não tem permissão para criar assinaturas.',
        )
        return
      }
      setSubscriptionForm(form)
      show('subscription')()
    })
  }

  const [appointmentForm, setAppointmentForm] = useState<AppointmentFormData | null>(null)
  const openAppointment = () => {
    void loadAppointmentFormAction().then((form) => {
      setAppointmentForm(form)
      show('appointment')()
    })
  }

  const guardPlan = useQuotaGuard('plans')
  const [planForm, setPlanForm] = useState<PlanFormData | null>(null)
  const openPlan = () => {
    void loadPlanFormAction().then((form) => {
      if (form.locked) {
        toast.error('Planos fazem parte do plano Pro.')
        return
      }
      setPlanForm(form)
      show('plan')()
    })
  }

  const [orderDetail, setOrderDetail] = useState<OrderDetailProps | null>(null)
  const openOrder = () => {
    void loadNewOrderAction().then((detail) => {
      if (!detail) {
        toast.error('Não foi possível abrir a venda.')
        return
      }
      setOrderDetail(detail)
      show('order')()
    })
  }

  const byDialog: Record<ShellDialog, () => void> = {
    customer: guardCustomer(show('customer')),
    'catalog-item': guardItem(openItem),
    category: guardCategory(show('category')),
    subscription: guardSubscription(openSubscription),
    appointment: openAppointment,
    plan: guardPlan(openPlan),
    order: openOrder,
  }
  const openDialog = (dialog: ShellDialog) => byDialog[dialog]()

  const onOpenChange = (next: boolean) => {
    if (next) return
    setOpen(null)
    router.refresh()
  }

  return (
    <ShellCreateContext.Provider value={openDialog}>
      {children}
      {open === 'customer' ? <CustomerDialog key={key} open onOpenChange={onOpenChange} /> : null}
      {open === 'category' ? <CategoryDialog key={key} open onOpenChange={onOpenChange} /> : null}
      {open === 'order' && orderDetail ? (
        <ShellOrderDialog
          key={key}
          detail={orderDetail}
          onOpenChange={onOpenChange}
          onLeave={() => setOpen(null)}
        />
      ) : null}
      {open === 'plan' && planForm ? (
        <PlanDialog key={key} data={planForm} onOpenChange={onOpenChange} />
      ) : null}
      {open === 'appointment' && appointmentForm ? (
        <ShellAppointmentDialog key={key} data={appointmentForm} onOpenChange={onOpenChange} />
      ) : null}
      {open === 'subscription' && subscriptionForm ? (
        <SubscriptionDialog
          key={key}
          open
          onOpenChange={onOpenChange}
          customers={subscriptionForm.customers}
          plans={subscriptionForm.plans}
          onNewCustomer={show('customer')}
          onNewPlan={() => openDialog('plan')}
        />
      ) : null}
      {open === 'catalog-item' && itemForm ? (
        <CatalogItemDialog
          key={key}
          open
          onOpenChange={onOpenChange}
          kind="service"
          units={itemForm.units}
          categories={itemForm.categories}
          memberOperations={itemForm.memberOperations}
          ncmRequired={itemForm.invoicesGoods}
          fiscalMode={productFiscalMode({ ...itemForm, knownInBase: false })}
        />
      ) : null}
    </ShellCreateContext.Provider>
  )
}
