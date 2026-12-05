import { OrderDialogFrame } from '@/features/orders/ui/OrderDialogFrame'

export default function InterceptedOrderLayout({ children }: { children: React.ReactNode }) {
  return <OrderDialogFrame entry="intercepted">{children}</OrderDialogFrame>
}
