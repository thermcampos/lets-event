/**
 * Prisma 8's `updateFirst` and `deleteFirst` resolve to null when nothing
 * matches. Every one goes through here, so a missed row is an error and not a
 * silent no-op.
 */
export function found<T>(row: T | null, model: string): T {
  if (row === null) throw new Error(`${model} not found`);
  return row;
}

/**
 * Prisma 8 types every included parent as possibly null. The foreign keys here
 * are required, so this checks once and narrows the type for callers.
 */
export function withParent<T extends object, K extends keyof T>(
  row: T,
  key: K,
): T & { [P in K]: NonNullable<T[P]> } {
  found(row[key], String(key));
  return row as T & { [P in K]: NonNullable<T[P]> };
}
