import { SettingsGroup, SettingsItem, SettingsStack, Skeleton } from '@cbrl/design'

function SettingsGroupSkeleton({ rows }: { rows: number }) {
  return (
    <SettingsGroup title={<Skeleton className="h-3.5 w-24" />}>
      {Array.from({ length: rows }, (_, i) => (
        <SettingsItem key={i} label={<Skeleton className="h-3.5 w-28" />}>
          <Skeleton className="h-8 w-34" />
        </SettingsItem>
      ))}
    </SettingsGroup>
  )
}

/** @remarks A settings section while its data loads: titled groups of label/control rows, spaced like `SettingsStack`. */
export function SettingsSectionSkeleton({ groups = [3] }: { groups?: readonly number[] }) {
  return (
    <SettingsStack aria-busy="true">
      {groups.map((rows, i) => (
        <SettingsGroupSkeleton key={i} rows={rows} />
      ))}
    </SettingsStack>
  )
}
