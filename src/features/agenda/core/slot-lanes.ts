export type SlotLane = { lane: number; lanes: number }

/** @remarks Side-by-side lanes for overlapping appointments: each cluster of overlaps shares one lane count. */
export function computeSlotLanes(
  appts: { id: string; startMin: number; endMin: number }[],
): Map<string, SlotLane> {
  const result = new Map<string, SlotLane>()
  const ordered = [...appts].sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin)

  let cluster: { id: string; startMin: number; endMin: number; lane: number }[] = []
  let clusterEnd = -1

  const flush = () => {
    if (cluster.length === 0) return
    const lanes = Math.max(...cluster.map((c) => c.lane)) + 1
    for (const c of cluster) result.set(c.id, { lane: c.lane, lanes })
    cluster = []
    clusterEnd = -1
  }

  for (const a of ordered) {
    if (a.startMin >= clusterEnd && cluster.length > 0) flush()
    const taken = new Set(cluster.filter((c) => c.endMin > a.startMin).map((c) => c.lane))
    let lane = 0
    while (taken.has(lane)) lane++
    cluster.push({ ...a, lane })
    clusterEnd = Math.max(clusterEnd, a.endMin)
  }
  flush()
  return result
}
