import { prisma } from "@/lib/prisma.server";

type EventTypeInput = {
  title: string;
  slug: string;
  description: string;
  duration: number;
  maxBookingsPerWeek: number | null;
  minimumNoticeHours: number;
  maximumNoticeDays: number;
};

export function listEventTypes(userId: string) {
  return prisma.eventType.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
  });
}

export function findOwnedEventType(id: string, userId: string) {
  return prisma.eventType.findUnique({ where: { id, userId } });
}

export function findActiveEventTypeBySlug(slug: string, userId: string) {
  return prisma.eventType.findFirst({
    where: { slug, userId, active: true },
  });
}

export function findEventTypeWithHostTimezone(id: string) {
  return prisma.eventType.findUnique({
    where: { id },
    include: { user: { select: { timezone: true } } },
  });
}

/** Includes the whole host row: never send the result to a client. */
export function findEventTypeWithHostAvailability(id: string) {
  return prisma.eventType.findUnique({
    where: { id },
    include: { user: { include: { availability: true } } },
  });
}

/** Includes the whole host row: never send the result to a client. */
export function findActiveEventTypeWithHost(id: string) {
  return prisma.eventType.findUnique({
    where: { id, active: true },
    include: { user: true },
  });
}

export function createEventType(userId: string, data: EventTypeInput) {
  return prisma.eventType.create({ data: { userId, ...data } });
}

/** Rejects unless the event type exists and belongs to `userId`. */
export function updateEventType(
  id: string,
  userId: string,
  data: EventTypeInput & { active: boolean },
) {
  return prisma.eventType.update({ where: { id, userId }, data });
}

/** Rejects unless the event type exists and belongs to `userId`. */
export function deleteEventType(id: string, userId: string) {
  return prisma.eventType.delete({ where: { id, userId } });
}
