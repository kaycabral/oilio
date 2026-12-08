'use client'

import { Dialog, SheetDialogContent } from '@cbrl/design'
import { useRouter } from 'next/navigation'
import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'

/** @remarks `intercepted`: opened over the list by a soft navigation (closes with back); `page`: reached by URL or reload (closes to the list). */
export type OrderDialogEntry = 'intercepted' | 'page' | 'shell'

type FrameSubmit = { label: string; form: string; disabled?: boolean; pending?: boolean }

export type OrderDialogFrameConfig = {
  title: string
  description?: string
  submit?: FrameSubmit
  onDismiss?: () => void
}

type FrameContext = {
  close: () => void
  setConfig: (config: OrderDialogFrameConfig | null) => void
}

const Ctx = createContext<FrameContext | null>(null)

function useFrame(): FrameContext {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('OrderDialogFrame is missing')
  return ctx
}

/** @remarks One dialog for the whole route: the loading skeleton and the sale swap inside it, so it opens at once and never replays its entrance. */
export function OrderDialogFrame({
  entry,
  onClose,
  children,
}: {
  entry: OrderDialogEntry
  /** `shell`: closes the dialog in place, without navigating. */
  onClose?: () => void
  children: ReactNode
}) {
  const router = useRouter()
  const [config, setConfig] = useState<OrderDialogFrameConfig | null>(null)
  const value = useMemo<FrameContext>(
    () => ({
      close: () => {
        if (onClose) onClose()
        else if (entry === 'intercepted') router.back()
        else router.push('/orders')
      },
      setConfig,
    }),
    [entry, router, onClose],
  )

  return (
    <Ctx.Provider value={value}>
      <Dialog
        open
        onOpenChange={(open) => {
          if (open) return
          if (config?.onDismiss) config.onDismiss()
          else value.close()
        }}
      >
        <SheetDialogContent
          title={config?.title ?? 'Venda'}
          description={config?.description}
          submit={config?.submit}
          className="sm:max-w-2xl"
        >
          {children}
        </SheetDialogContent>
      </Dialog>
    </Ctx.Provider>
  )
}

export function useOrderDialogClose(): () => void {
  return useFrame().close
}

/** @remarks Sets the frame's title, description and ✓ from the content rendered inside it. */
export function useOrderDialogFrame(config: OrderDialogFrameConfig): void {
  const { setConfig } = useFrame()
  const dismissRef = useRef(config.onDismiss)
  const { title, description, submit } = config
  const hasDismiss = config.onDismiss !== undefined
  const submitLabel = submit?.label
  const submitForm = submit?.form
  const submitDisabled = submit?.disabled
  const submitPending = submit?.pending

  useLayoutEffect(() => {
    dismissRef.current = config.onDismiss
  })

  useLayoutEffect(() => {
    setConfig({
      title,
      description,
      submit:
        submitLabel && submitForm
          ? {
              label: submitLabel,
              form: submitForm,
              disabled: submitDisabled,
              pending: submitPending,
            }
          : undefined,
      onDismiss: hasDismiss ? () => dismissRef.current?.() : undefined,
    })
  }, [
    setConfig,
    title,
    description,
    submitLabel,
    submitForm,
    submitDisabled,
    submitPending,
    hasDismiss,
  ])

  useLayoutEffect(() => () => setConfig(null), [setConfig])
}
