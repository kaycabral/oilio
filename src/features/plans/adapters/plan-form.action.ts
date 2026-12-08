'use server'

import { loadNewPlanPage } from './load-plans'

export async function loadPlanFormAction() {
  const { catalogItems, categories, locked } = await loadNewPlanPage()
  return { catalogItems, categories, locked }
}

export type PlanFormData = Awaited<ReturnType<typeof loadPlanFormAction>>
