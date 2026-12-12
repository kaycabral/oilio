'use client'

import { ModeSwitch } from '@/components/mode-switch'
import { Button, Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@cbrl/design'
import { Keyboard, KeyboardOff, Volume2, VolumeX } from 'lucide-react'
import type { ReactNode } from 'react'
import type { usePosPreferences } from './use-pos-preferences'

export function PosHeader({
  unitName,
  operatorName,
  prefs,
  onKeyboardToggled,
}: {
  unitName: string
  operatorName: string
  prefs: ReturnType<typeof usePosPreferences>
  onKeyboardToggled: () => void
}) {
  return (
    <TooltipProvider>
      <header className="border-border-subtle flex h-14 shrink-0 items-center justify-between gap-3 border-b px-4 sm:px-6">
        <ModeSwitch />
        <div className="flex min-w-0 items-center gap-1">
          <span className="text-muted-foreground mr-2 hidden truncate text-sm sm:inline">
            {unitName} · {operatorName}
          </span>
          <HeaderToggle
            className="hidden pointer-coarse:inline-flex"
            pressed={prefs.keyboardOn}
            label={prefs.keyboardOn ? 'Esconder teclado da tela' : 'Mostrar teclado da tela'}
            onToggle={() => {
              prefs.toggleKeyboard()
              onKeyboardToggled()
            }}
          >
            {prefs.keyboardOn ? <Keyboard /> : <KeyboardOff />}
          </HeaderToggle>
          <HeaderToggle
            pressed={prefs.soundOn}
            label={prefs.soundOn ? 'Desligar bipe de leitura' : 'Ligar bipe de leitura'}
            onToggle={prefs.toggleSound}
          >
            {prefs.soundOn ? <Volume2 /> : <VolumeX />}
          </HeaderToggle>
        </div>
      </header>
    </TooltipProvider>
  )
}

function HeaderToggle({
  label,
  pressed,
  onToggle,
  className,
  children,
}: {
  label: string
  pressed: boolean
  onToggle: () => void
  className?: string
  children: ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={label}
          aria-pressed={pressed}
          className={className}
          onClick={onToggle}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
