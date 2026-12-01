import { z } from 'zod'

export const OrgLink = z.object({
  orgId: z.string(),
  linkedAt: z.string(),
})
export type OrgLink = z.infer<typeof OrgLink>

export function orgLinkDocPath(uid: string, orgId: string): string {
  return `users/${uid}/org_links/${orgId}`
}
