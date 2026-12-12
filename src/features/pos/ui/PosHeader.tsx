'use client'

import { ModeSwitch } from '@/components/mode-switch'
import { Button } from '@cbrl/design'
import { Keyboard, KeyboardOff, Volume2, VolumeX } from 'lucide-react'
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
    <header className="border-border-subtle flex h-14 shrink-0 items-center justify-between gap-3 border-b px-4 sm:px-6">
      <ModeSwitch />
      <div className="flex min-w-0 items-center gap-1">
        <span className="text-muted-foreground mr-2 hidden truncate text-sm sm:inline">
          {unitName} · {operatorName}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={prefs.keyboardOn ? 'Esconder teclado da tela' : 'Mostrar teclado da tela'}
          aria-pressed={prefs.keyboardOn}
          onClick={() => {
            prefs.toggleKeyboard()
            onKeyboardToggled()
          }}
        >
          {prefs.keyboardOn ? <Keyboard /> : <KeyboardOff />}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={prefs.soundOn ? 'Desligar bipe' : 'Ligar bipe'}
          aria-pressed={prefs.soundOn}
          onClick={prefs.toggleSound}
        >
          {prefs.soundOn ? <Volume2 /> : <VolumeX />}
        </Button>
      </div>
    </header>
  )
}
