'use client'

import {
  SETTINGS_HASH_PREFIX,
  type SettingsModalKey,
} from '@/features/settings/core/settings-sections'
import { openHashSection } from '@cbrl/design'

const PREFIX = SETTINGS_HASH_PREFIX.slice(1, -1)

export function openSettings(section: SettingsModalKey): void {
  openHashSection(PREFIX, section)
}
