export type FloorZoneStatus = 'certified' | 'pending' | 'alert' | 'idle';
export type WorkforceNodeStatus = 'present' | 'ot' | 'absent' | 'idle';

export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

/**
 * Maps certified/pending progress percentages and alert state onto discrete
 * structural floors (index 0 = ground/lowest slab, index totalFloors-1 = roof).
 */
export function computeTowerFloorStates(
  totalFloors: number,
  certifiedPercent = 58,
  pendingPercent = 24,
  alertFlag = false
): FloorZoneStatus[] {
  const count = Math.max(1, Math.floor(totalFloors));
  const cert = clampPercent(certifiedPercent);
  const pend = clampPercent(pendingPercent);

  const certifiedFloors = Math.min(count, Math.round((cert / 100) * count));
  const remainingAfterCert = Math.max(0, count - certifiedFloors);
  const pendingFloors = Math.min(
    remainingAfterCert,
    Math.round((pend / 100) * count)
  );

  const states: FloorZoneStatus[] = Array.from({ length: count }, (_, idx) => {
    if (idx < certifiedFloors) return 'certified';
    if (idx < certifiedFloors + pendingFloors) return 'pending';
    return 'idle';
  });

  if (alertFlag) {
    // Highlight the active frontier slab (or top slab if fully certified) as alert
    const frontierIndex = Math.min(
      count - 1,
      Math.max(0, certifiedFloors + pendingFloors - (pendingFloors > 0 ? 1 : 0))
    );
    states[frontierIndex] = 'alert';
  }

  return states;
}

/**
 * Distributes Present, Overtime, and Absent manpower counts proportionally
 * across a fixed geometric grid of telemetry nodes.
 */
export function computeWorkforceNodeStates(
  totalNodes: number,
  presentCount = 0,
  otCount = 0,
  absentCount = 0
): WorkforceNodeStatus[] {
  const count = Math.max(1, Math.floor(totalNodes));
  const safePresent = Math.max(0, Math.floor(presentCount));
  const safeOt = Math.max(0, Math.floor(otCount));
  const safeAbsent = Math.max(0, Math.floor(absentCount));
  const totalPeople = safePresent + safeOt + safeAbsent;

  if (totalPeople === 0) {
    return Array.from({ length: count }, () => 'idle');
  }

  let presentNodes = Math.round((safePresent / totalPeople) * count);
  let otNodes = Math.round((safeOt / totalPeople) * count);
  let absentNodes = Math.round((safeAbsent / totalPeople) * count);

  if (safePresent > 0 && presentNodes === 0) presentNodes = 1;
  if (safeOt > 0 && otNodes === 0) otNodes = 1;
  if (safeAbsent > 0 && absentNodes === 0) absentNodes = 1;

  // Trim overflow cleanly from the largest bucket first
  while (presentNodes + otNodes + absentNodes > count) {
    if (presentNodes >= otNodes && presentNodes >= absentNodes && presentNodes > 0) {
      presentNodes -= 1;
    } else if (otNodes >= absentNodes && otNodes > 0) {
      otNodes -= 1;
    } else if (absentNodes > 0) {
      absentNodes -= 1;
    } else {
      break;
    }
  }

  const result: WorkforceNodeStatus[] = [];
  for (let i = 0; i < presentNodes; i++) result.push('present');
  for (let i = 0; i < otNodes; i++) result.push('ot');
  for (let i = 0; i < absentNodes; i++) result.push('absent');
  while (result.length < count) result.push('idle');

  return result;
}
