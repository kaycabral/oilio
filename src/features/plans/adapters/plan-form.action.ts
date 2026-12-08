'use server'

import { loadNewPlanPage } from './load-plans'

/** Catalog and categories of the new-plan dialog, loaded when it opens. */
export async function loadPlanFormAction() {
  const { catalogItems, categories, locked } = await loadNewPlanPage()
  return { catalogItems, categories, locked }
}

export type PlanFormData = Awaited<ReturnType<typeof loadPlanFormAction>>
