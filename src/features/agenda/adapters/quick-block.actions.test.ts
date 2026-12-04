import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireOrgCtx: vi.fn(),
  canActOnOwnedResource: vi.fn(),
  getUnitById: vi.fn(),
  getMemberOperationById: vi.fn(),
  checkSlotConflicts: vi.fn(),
  memberIdOf: vi.fn(),
  insert: vi.fn<(row: { block: { reason: string }; member_id: string | null }) => unknown>(),
  revalidatePath: vi.fn(),
}))

vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }))
vi.mock('@/shared/org/membership', () => ({
  requireOrgCtx: mocks.requireOrgCtx,
  canActOnOwnedResource: mocks.canActOnOwnedResource,
}))
vi.mock('@/shared/org/unit-read', () => ({ getUnitById: mocks.getUnitById }))
vi.mock('@/shared/org/member-operation-read', () => ({
  getMemberOperationById: mocks.getMemberOperationById,
}))
vi.mock('./appointment-write-helpers', () => ({
  checkSlotConflicts: mocks.checkSlotConflicts,
  memberIdOf: mocks.memberIdOf,
}))
vi.mock('@/shared/db/client', () => ({
  sessionDb: () => Promise.resolve({ from: () => ({ insert: mocks.insert }) }),
}))

const { createQuickBlock } = await import('./quick-block.actions')

function form(fields: Record<string, string> = {}): FormData {
  const fd = new FormData()
  const all = {
    unitId: 'u1',
    memberOperationId: 'p1',
    date: '2026-12-04',
    startTime: '10:00',
    endTime: '11:00',
    ...fields,
  }
  for (const [k, v] of Object.entries(all)) fd.set(k, v)
  return fd
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireOrgCtx.mockResolvedValue({
    ok: true,
    ctx: { membership: { orgId: 'o1', userId: 'me' }, session: { uid: 'me' } },
  })
  mocks.canActOnOwnedResource.mockReturnValue(true)
  mocks.getUnitById.mockResolvedValue({ id: 'u1', timezone: 'America/Sao_Paulo' })
  mocks.getMemberOperationById.mockResolvedValue({ id: 'p1', userId: 'me' })
  mocks.checkSlotConflicts.mockResolvedValue(null)
  mocks.memberIdOf.mockResolvedValue('m1')
  mocks.insert.mockResolvedValue({ data: null, error: null })
})

describe('createQuickBlock', () => {
  it('blocks the range without a reason', async () => {
    expect(await createQuickBlock(form())).toEqual({ ok: true })
    const row = mocks.insert.mock.calls[0]?.[0]
    expect(row?.block.reason).toBe('')
    expect(row?.member_id).toBe('m1')
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/agenda')
  })

  it("refuses another professional's agenda to a non front-desk member", async () => {
    mocks.canActOnOwnedResource.mockReturnValue(false)
    expect(await createQuickBlock(form())).toEqual({
      ok: false,
      error: 'Você só pode bloquear a sua própria agenda',
    })
    expect(mocks.insert).not.toHaveBeenCalled()
  })

  it('refuses to block over an appointment', async () => {
    mocks.checkSlotConflicts.mockResolvedValue({
      error: 'Conflito com agendamento existente',
      conflicts: ['agendamento existente'],
    })
    expect(await createQuickBlock(form())).toEqual({
      ok: false,
      error: 'Conflito com agendamento existente',
    })
    expect(mocks.insert).not.toHaveBeenCalled()
  })

  it('validates the form first', async () => {
    expect(await createQuickBlock(form({ endTime: '09:00' }))).toEqual({
      ok: false,
      error: 'O término precisa ser depois do início',
    })
    expect(mocks.requireOrgCtx).toHaveBeenCalled()
    expect(mocks.insert).not.toHaveBeenCalled()
  })
})
