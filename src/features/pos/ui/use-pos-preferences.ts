'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

const SOUND_KEY = 'oilio:pos:sound'
const KEYBOARD_KEY = 'oilio:pos:keyboard'

type Tone = { frequency: number; durationMs: number; delayMs?: number }

const TONES: Record<'ok' | 'error' | 'done', readonly Tone[]> = {
  ok: [{ frequency: 1760, durationMs: 70 }],
  error: [
    { frequency: 330, durationMs: 140 },
    { frequency: 247, durationMs: 220, delayMs: 160 },
  ],
  done: [
    { frequency: 1046, durationMs: 90 },
    { frequency: 1568, durationMs: 140, delayMs: 100 },
  ],
}

function readFlag(key: string, fallback: boolean): boolean {
  try {
    const stored = window.localStorage.getItem(key)
    return stored === null ? fallback : stored === '1'
  } catch {
    return fallback
  }
}

function writeFlag(key: string, value: boolean) {
  try {
    window.localStorage.setItem(key, value ? '1' : '0')
  } catch {
    return
  }
}

function prefersTouch(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches
}

/**
 * @remarks Checkout preferences kept on the device: the scan beep, and whether
 * the on-screen keyboard opens on the scan field. On a touch screen it starts
 * closed — the barcode scanner types for the cashier — and opens on demand to
 * search by name.
 */
export function usePosPreferences() {
  const [soundOn, setSoundOn] = useState(true)
  const [keyboardOn, setKeyboardOn] = useState(true)
  const audio = useRef<AudioContext | null>(null)

  useEffect(() => {
    setSoundOn(readFlag(SOUND_KEY, true))
    setKeyboardOn(readFlag(KEYBOARD_KEY, !prefersTouch()))
  }, [])

  const toggleSound = useCallback(() => {
    setSoundOn((on) => {
      writeFlag(SOUND_KEY, !on)
      return !on
    })
  }, [])

  const toggleKeyboard = useCallback(() => {
    setKeyboardOn((on) => {
      writeFlag(KEYBOARD_KEY, !on)
      return !on
    })
  }, [])

  const play = useCallback(
    (kind: keyof typeof TONES) => {
      if (!soundOn || typeof window.AudioContext === 'undefined') return
      audio.current ??= new window.AudioContext()
      const ctx = audio.current
      for (const tone of TONES[kind]) {
        const start = ctx.currentTime + (tone.delayMs ?? 0) / 1000
        const end = start + tone.durationMs / 1000
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.value = tone.frequency
        gain.gain.setValueAtTime(0.0001, start)
        gain.gain.exponentialRampToValueAtTime(0.18, start + 0.01)
        gain.gain.exponentialRampToValueAtTime(0.0001, end)
        osc.connect(gain).connect(ctx.destination)
        osc.start(start)
        osc.stop(end + 0.02)
      }
    },
    [soundOn],
  )

  return { soundOn, toggleSound, keyboardOn, toggleKeyboard, play }
}
