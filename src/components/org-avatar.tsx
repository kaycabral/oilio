import { Avatar, AvatarFallback, initials } from '@cbrl/design'

const ORG_COLORS = [
  'bg-sky-600 text-white',
  'bg-emerald-600 text-white',
  'bg-amber-500 text-white',
  'bg-rose-600 text-white',
  'bg-violet-600 text-white',
  'bg-teal-600 text-white',
  'bg-orange-600 text-white',
  'bg-indigo-600 text-white',
] as const

export function orgColorIndex(seed: string): number {
  let hash = 0
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return hash % ORG_COLORS.length
}

export function OrgAvatar({
  orgId,
  name,
  size = 'default',
}: {
  orgId: string
  name: string
  size?: 'default' | 'sm'
}) {
  return (
    <Avatar size={size} className="rounded-md" aria-hidden>
      <AvatarFallback className={`rounded-md ${ORG_COLORS[orgColorIndex(orgId)]}`}>
        {initials(name, null)}
      </AvatarFallback>
    </Avatar>
  )
}
