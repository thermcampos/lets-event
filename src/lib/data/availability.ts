import { db } from "@/lib/prisma.server";
import { found } from "./found";

const slots = db.orm.public.Availability;

export function listAvailability(userId: string) {
  return slots
    .where({ userId })
    .orderBy((a) => a.dayOfWeek.asc())
    .all();
}

export function createAvailability(
  userId: string,
  slot: { dayOfWeek: number; startTime: string; endTime: string },
) {
  return slots.create({ userId, ...slot });
}

/** Rejects unless the slot exists and belongs to `userId`. */
export async function deleteAvailability(id: string, userId: string) {
  return found(await slots.where({ id, userId }).deleteFirst(), "Availability");
}
