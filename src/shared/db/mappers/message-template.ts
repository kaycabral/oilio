import { MessageTemplate } from '@/domain/types/message-template'
import type { Tables, TablesInsert } from '@/shared/db/database.types'
import { iso } from '@/shared/db/mappers/json'
import { Schema } from 'effect'

const decodeMessageTemplate = Schema.decodeUnknownSync(MessageTemplate)

/** @remarks The table is keyed by `(org_id, type)`; the domain `id` is the type. */
export function messageTemplateFromRow(row: Tables<'message_templates'>): MessageTemplate {
  return decodeMessageTemplate({
    id: row.type,
    orgId: row.org_id,
    type: row.type,
    body: row.body ?? '',
    enabled: row.enabled,
    updatedAt: iso(row.updated_at),
    lastActorUid: row.last_actor_uid,
  })
}

export function messageTemplateToRow(template: MessageTemplate): TablesInsert<'message_templates'> {
  return {
    org_id: template.orgId,
    type: template.type,
    body: template.body,
    enabled: template.enabled,
    updated_at: template.updatedAt,
    last_actor_uid: template.lastActorUid,
  }
}
