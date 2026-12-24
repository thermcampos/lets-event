import { prisma } from "@/lib/prisma.server";

export function listAvailability(userId: string) {
  return prisma.availability.findMany({
    where: { userId },
    orderBy: { dayOfWeek: "asc" },
  });
}

export function createAvailability(
  userId: string,
  slot: { dayOfWeek: number; startTime: string; endTime: string },
) {
  return prisma.availability.create({ data: { userId, ...slot } });
}

/** Rejects unless the slot exists and belongs to `userId`. */
export function deleteAvailability(id: string, userId: string) {
  return prisma.availability.delete({ where: { id, userId } });
}
