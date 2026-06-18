export type DiffStatus = "added" | "removed" | "changed" | "unchanged" | "nested";

export interface DiffNode {
  status: DiffStatus;
  value?: unknown;
  oldValue?: unknown;
  children?: Record<string, DiffNode>;
}

/**
 * Check if a value is a plain object (not null, not array)
 */
function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === "object" && val !== null && !Array.isArray(val);
}

/**
 * Compute the recursive diff between oldVal and newVal
 */
export function computeDiff(oldVal: unknown, newVal: unknown): DiffNode {
  // 1. Strict equality check
  if (oldVal === newVal) {
    return { status: "unchanged", value: newVal };
  }

  // 2. Type mismatch / null mismatch
  if (typeof oldVal !== typeof newVal || oldVal === null || newVal === null) {
    return { status: "changed", oldValue: oldVal, value: newVal };
  }

  // 3. Both are arrays: recursive diff by index
  if (Array.isArray(oldVal) && Array.isArray(newVal)) {
    const children: Record<string, DiffNode> = {};
    const maxLength = Math.max(oldVal.length, newVal.length);
    let allUnchanged = oldVal.length === newVal.length;

    for (let i = 0; i < maxLength; i++) {
      const hasOld = i < oldVal.length;
      const hasNew = i < newVal.length;

      if (hasOld && hasNew) {
        const childDiff = computeDiff(oldVal[i], newVal[i]);
        if (childDiff.status !== "unchanged") {
          allUnchanged = false;
        }
        children[String(i)] = childDiff;
      } else if (hasNew) {
        children[String(i)] = { status: "added", value: newVal[i] };
        allUnchanged = false;
      } else {
        children[String(i)] = { status: "removed", oldValue: oldVal[i] };
        allUnchanged = false;
      }
    }

    if (allUnchanged) {
      return { status: "unchanged", value: newVal };
    }
    return { status: "nested", children };
  }

  // 4. Both are plain objects: recursive diff
  if (isPlainObject(oldVal) && isPlainObject(newVal)) {
    const children: Record<string, DiffNode> = {};
    const oldKeys = Object.keys(oldVal);
    const newKeys = Object.keys(newVal);
    const allKeys = new Set([...oldKeys, ...newKeys]);
    let allUnchanged = oldKeys.length === newKeys.length;

    for (const key of allKeys) {
      const hasOld = key in oldVal;
      const hasNew = key in newVal;

      if (hasOld && hasNew) {
        const childDiff = computeDiff(oldVal[key], newVal[key]);
        if (childDiff.status !== "unchanged") {
          allUnchanged = false;
        }
        children[key] = childDiff;
      } else if (hasNew) {
        children[key] = { status: "added", value: newVal[key] };
        allUnchanged = false;
      } else {
        children[key] = { status: "removed", oldValue: oldVal[key] };
        allUnchanged = false;
      }
    }

    if (allUnchanged) {
      return { status: "unchanged", value: newVal };
    }
    return { status: "nested", children };
  }

  // 5. Values differ (different primitive values)
  return { status: "changed", oldValue: oldVal, value: newVal };
}

