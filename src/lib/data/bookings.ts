import { and } from "@prisma/orm-postgres/orm-client";
import { db } from "@/lib/prisma.server";
import { found, withParent } from "./found";
import type { BookingStatus } from "./types";

const bookings = db.orm.public.Booking;

/**
 * The only host (`User`) fields booking routes need to read (notification
 * email address and timezone). Never `include: { user: true }` for a response:
 * that loads the whole row, including the password hash.
 */
const hostSelect = ["email", "timezone"] as const;

/**
 * `status` filter for bookings that still occupy time and count toward the
 * weekly cap. Cancelled and declined bookings are released; confirmed and
 * pending (proposed) ones hold the slot. Every count and conflict check here
 * uses it so the definitions can't drift apart.
 */
const RELEASED: BookingStatus[] = ["cancelled", "declined"];

/** An active booking of the event type overlapping [start, end). */
export function findOverlappingBooking(
  eventTypeId: string,
  start: Date,
  end: Date,
  excludeId?: string,
) {
  return bookings
    .where({ eventTypeId })
    .where((b) =>
      and(b.status.notIn(RELEASED), b.startTime.lt(end), b.endTime.gt(start)),
    )
    .with((q) => excludeId && q.where((b) => b.id.neq(excludeId)))
    .first();
}

function activeStartingIn(eventTypeId: string, from: Date, to: Date) {
  return bookings
    .where({ eventTypeId })
    .where((b) =>
      and(b.status.notIn(RELEASED), b.startTime.gte(from), b.startTime.lt(to)),
    );
}

/** Active bookings of the event type starting in [from, to). */
export async function countActiveBookings(
  eventTypeId: string,
  from: Date,
  to: Date,
  only: { userId?: string; excludeId?: string } = {},
) {
  const { userId, excludeId } = only;
  const { total } = await activeStartingIn(eventTypeId, from, to)
    .with((q) => userId && q.where({ userId }))
    .with((q) => excludeId && q.where((b) => b.id.neq(excludeId)))
    .aggregate((a) => ({ total: a.count() }));
  return total;
}

/** Active bookings of the event type starting in [from, to). */
export function listActiveBookings(eventTypeId: string, from: Date, to: Date) {
  return activeStartingIn(eventTypeId, from, to).all();
}

export function listConfirmedStartTimes(
  eventTypeId: string,
  from: Date,
  to: Date,
) {
  return bookings
    .where({ eventTypeId, status: "confirmed" })
    .where((b) => and(b.startTime.gte(from), b.startTime.lt(to)))
    .select("startTime")
    .all();
}

/** Every booking of a host, ordered by start time. */
export function listBookings(userId: string, order: "asc" | "desc") {
  return bookings
    .where({ userId })
    .include("eventType")
    .orderBy((b) => (order === "asc" ? b.startTime.asc() : b.startTime.desc()))
    .all();
}

/** A host's most recently created bookings. */
export function listRecentBookings(userId: string, limit: number) {
  return bookings
    .where({ userId })
    .include("eventType")
    .orderBy((b) => b.createdAt.desc())
    .limit(limit)
    .all();
}

export async function countBookings(userId: string) {
  const { total } = await bookings
    .where({ userId })
    .aggregate((a) => ({ total: a.count() }));
  return total;
}

/** What the public reschedule and cancel pages may see of a booking. */
export function findBookingSummary(id: string) {
  return bookings
    .select("id", "status", "eventTypeId")
    .include("eventType", (eventType) =>
      eventType.select("id", "duration", "title"),
    )
    .first({ id });
}

/** Includes the whole host row: never send the result to a client. */
export async function findBookingWithDetails(id: string) {
  const row = await bookings.include("user").include("eventType").first({ id });
  return row && withParent(withParent(row, "user"), "eventType");
}

export function findOwnedBooking(id: string, userId: string) {
  return bookings.first({ id, userId });
}

export async function findOwnedBookingWithHost(id: string, userId: string) {
  const row = await bookings
    .include("eventType")
    .include("user", (user) => user.select(...hostSelect))
    .first({ id, userId });
  return row && withParent(withParent(row, "user"), "eventType");
}

export async function createBooking(data: {
  eventTypeId: string;
  userId: string;
  guestName: string;
  guestEmail: string;
  guestNotes: string | null;
  proposalMessage?: string | null;
  startTime: Date;
  endTime: Date;
  status: "confirmed" | "proposed";
}) {
  const row = await bookings
    .include("eventType")
    .include("user", (user) => user.select(...hostSelect))
    .create(data);
  return withParent(withParent(row, "user"), "eventType");
}

/** Rejects when there is no such booking. */
export async function setCalendarEvent(
  id: string,
  calendar: {
    googleCalendarEventId: string | null;
    meetLink: string | null;
  },
) {
  return found(await bookings.where({ id }).updateFirst(calendar), "Booking");
}

/** Rejects when there is no such booking. */
export async function setBookingStatus(id: string, status: BookingStatus) {
  return found(
    await bookings.include("eventType").where({ id }).updateFirst({ status }),
    "Booking",
  );
}

/** Rejects when there is no such booking. */
export async function declineBooking(id: string) {
  return found(
    await bookings
      .include("eventType")
      .where({ id })
      .updateFirst({ status: "declined", respondedAt: new Date() }),
    "Booking",
  );
}

/** Rejects when there is no such booking. */
export async function rescheduleBooking(
  id: string,
  data: { startTime: Date; endTime: Date; meetLink: string | null },
) {
  return found(await bookings.where({ id }).updateFirst(data), "Booking");
}

/**
 * Confirms a proposal unless another confirmed or proposed booking of the event
 * type overlaps it, in which case nothing changes and the result is null. The
 * check and the update share a transaction.
 */
export function confirmProposal(proposal: {
  id: string;
  eventTypeId: string;
  startTime: Date;
  endTime: Date;
}) {
  const { id, eventTypeId, startTime, endTime } = proposal;

  return db.transaction(async (tx) => {
    const conflict = await tx.orm.public.Booking.where({ eventTypeId })
      .where((b) =>
        and(
          b.id.neq(id),
          b.status.in(["confirmed", "proposed"]),
          b.startTime.lt(endTime),
          b.endTime.gt(startTime),
        ),
      )
      .first();

    if (conflict) return null;

    const row = found(
      await tx.orm.public.Booking.include("eventType")
        .include("user", (user) => user.select(...hostSelect))
        .where({ id })
        .updateFirst({ status: "confirmed", respondedAt: new Date() }),
      "Booking",
    );
    return withParent(withParent(row, "user"), "eventType");
  });
}
