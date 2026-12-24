import { db } from "@/lib/prisma.server";
import { found, withParent } from "./found";

const eventTypes = db.orm.public.EventType;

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
  return eventTypes
    .where({ userId })
    .orderBy((e) => e.createdAt.desc())
    .all();
}

export function findOwnedEventType(id: string, userId: string) {
  return eventTypes.first({ id, userId });
}

export function findActiveEventTypeBySlug(slug: string, userId: string) {
  return eventTypes.first({ slug, userId, active: true });
}

export async function findEventTypeWithHostTimezone(id: string) {
  const row = await eventTypes
    .include("user", (user) => user.select("timezone"))
    .first({ id });
  return row && withParent(row, "user");
}

/** Includes the whole host row: never send the result to a client. */
export async function findEventTypeWithHostAvailability(id: string) {
  const row = await eventTypes
    .include("user", (user) => user.include("availability"))
    .first({ id });
  return row && withParent(row, "user");
}

/** Includes the whole host row: never send the result to a client. */
export async function findActiveEventTypeWithHost(id: string) {
  const row = await eventTypes.include("user").first({ id, active: true });
  return row && withParent(row, "user");
}

export function createEventType(userId: string, data: EventTypeInput) {
  return eventTypes.create({ userId, ...data });
}

/** Rejects unless the event type exists and belongs to `userId`. */
export async function updateEventType(
  id: string,
  userId: string,
  data: EventTypeInput & { active: boolean },
) {
  return found(
    await eventTypes.where({ id, userId }).updateFirst(data),
    "Event type",
  );
}

/** Rejects unless the event type exists and belongs to `userId`. */
export async function deleteEventType(id: string, userId: string) {
  return found(
    await eventTypes.where({ id, userId }).deleteFirst(),
    "Event type",
  );
}
