import {
  DEFAULT_NOTIFICATION_TEMPLATES,
  DISPATCHABLE_NOTIFICATION_TYPES,
  defaultTemplateBody,
  isDispatchableType,
  type DispatchableNotificationType,
  type MessageTemplate,
} from '@/domain'
import { sessionDb } from '@/shared/db/client'
import { must } from '@/shared/db/query'

const TEMPLATE_COLUMNS = 'type, body, enabled, last_actor_uid, updated_at'

type MessageTemplateRow = {
  type: string
  body: string | null
  enabled: boolean
  last_actor_uid: string | null
  updated_at: string
}

function rowToTemplate(orgId: string, row: MessageTemplateRow): MessageTemplate | null {
  if (!isDispatchableType(row.type)) return null
  const type = row.type
  return {
    id: type,
    orgId,
    type,
    body: row.body ?? DEFAULT_NOTIFICATION_TEMPLATES[type],
    enabled: row.enabled,
    updatedAt: row.updated_at,
    lastActorUid: row.last_actor_uid,
  }
}

export async function getMessageTemplate(
  orgId: string,
  type: DispatchableNotificationType,
): Promise<MessageTemplate | null> {
  const db = await sessionDb()
  const row = must(
    await db
      .from('message_templates')
      .select(TEMPLATE_COLUMNS)
      .eq('org_id', orgId)
      .eq('type', type)
      .maybeSingle(),
  )
  return row ? rowToTemplate(orgId, row) : null
}

export async function resolveTemplateBody(
  orgId: string,
  type: DispatchableNotificationType,
): Promise<string> {
  const tpl = await getMessageTemplate(orgId, type)
  if (tpl && tpl.enabled && tpl.body.trim().length > 0) return tpl.body
  return defaultTemplateBody(type)
}

export async function listMessageTemplates(orgId: string): Promise<MessageTemplate[]> {
  const db = await sessionDb()
  const rows: MessageTemplateRow[] = must(
    await db.from('message_templates').select(TEMPLATE_COLUMNS).eq('org_id', orgId),
  )
  const byType = new Map(
    rows.flatMap((r) => {
      const tpl = rowToTemplate(orgId, r)
      return tpl ? [[tpl.type, tpl] as const] : []
    }),
  )
  return DISPATCHABLE_NOTIFICATION_TYPES.map(
    (type) =>
      byType.get(type) ?? {
        id: type,
        orgId,
        type,
        body: DEFAULT_NOTIFICATION_TEMPLATES[type],
        enabled: true,
        updatedAt: '',
        lastActorUid: null,
      },
  )
}

export async function upsertMessageTemplate(input: {
  orgId: string
  type: DispatchableNotificationType
  body: string
  enabled: boolean
  lastActorUid: string
  updatedAt: string
}): Promise<void> {
  const { orgId, type, body, enabled, lastActorUid, updatedAt } = input
  const db = await sessionDb()
  must(
    await db.from('message_templates').upsert(
      {
        org_id: orgId,
        type,
        body,
        enabled,
        last_actor_uid: lastActorUid,
        updated_at: updatedAt,
      },
      { onConflict: 'org_id,type' },
    ),
  )
}

export { isDispatchableType }
