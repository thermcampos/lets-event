import { prisma } from "@/lib/prisma.server";
import type { BookingStatus } from "./types";

/**
 * The only host (`User`) fields booking routes need to read (notification
 * email address and timezone). Never `include: { user: true }` for a response:
 * that loads the whole row, including the password hash.
 */
const hostSelect = { email: true, timezone: true } as const;

/**
 * `status` filter for bookings that still occupy time and count toward the
 * weekly cap. Cancelled and declined bookings are released; confirmed and
 * pending (proposed) ones hold the slot. Every count and conflict check here
 * uses it so the definitions can't drift apart.
 */
const ACTIVE: { notIn: BookingStatus[] } = {
  notIn: ["cancelled", "declined"],
};

/** An active booking of the event type overlapping [start, end). */
export function findOverlappingBooking(
  eventTypeId: string,
  start: Date,
  end: Date,
  excludeId?: string,
) {
  return prisma.booking.findFirst({
    where: {
      eventTypeId,
      ...(excludeId ? { id: { not: excludeId } } : {}),
      status: ACTIVE,
      startTime: { lt: end },
      endTime: { gt: start },
    },
  });
}

/** Active bookings of the event type starting in [from, to). */
export function countActiveBookings(
  eventTypeId: string,
  from: Date,
  to: Date,
  only: { userId?: string; excludeId?: string } = {},
) {
  return prisma.booking.count({
    where: {
      eventTypeId,
      ...(only.userId ? { userId: only.userId } : {}),
      ...(only.excludeId ? { id: { not: only.excludeId } } : {}),
      startTime: { gte: from, lt: to },
      status: ACTIVE,
    },
  });
}

/** Active bookings of the event type starting in [from, to). */
export function listActiveBookings(eventTypeId: string, from: Date, to: Date) {
  return prisma.booking.findMany({
    where: { eventTypeId, startTime: { gte: from, lt: to }, status: ACTIVE },
  });
}

export function listConfirmedStartTimes(
  eventTypeId: string,
  from: Date,
  to: Date,
) {
  return prisma.booking.findMany({
    where: {
      eventTypeId,
      startTime: { gte: from, lt: to },
      status: "confirmed",
    },
    select: { startTime: true },
  });
}

/** Every booking of a host, ordered by start time. */
export function listBookings(userId: string, order: "asc" | "desc") {
  return prisma.booking.findMany({
    where: { userId },
    include: { eventType: true },
    orderBy: { startTime: order },
  });
}

/** A host's most recently created bookings. */
export function listRecentBookings(userId: string, limit: number) {
  return prisma.booking.findMany({
    where: { userId },
    include: { eventType: true },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
}

export function countBookings(userId: string) {
  return prisma.booking.count({ where: { userId } });
}

/** What the public reschedule and cancel pages may see of a booking. */
export function findBookingSummary(id: string) {
  return prisma.booking.findUnique({
    where: { id },
    select: {
      id: true,
      status: true,
      eventTypeId: true,
      eventType: { select: { id: true, duration: true, title: true } },
    },
  });
}

/** Includes the whole host row: never send the result to a client. */
export function findBookingWithDetails(id: string) {
  return prisma.booking.findUnique({
    where: { id },
    include: { user: true, eventType: true },
  });
}

export function findOwnedBooking(id: string, userId: string) {
  return prisma.booking.findFirst({ where: { id, userId } });
}

export function findOwnedBookingWithHost(id: string, userId: string) {
  return prisma.booking.findFirst({
    where: { id, userId },
    include: { eventType: true, user: { select: hostSelect } },
  });
}

export function createBooking(data: {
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
  return prisma.booking.create({
    data,
    include: { eventType: true, user: { select: hostSelect } },
  });
}

/** Rejects when there is no such booking. */
export function setCalendarEvent(
  id: string,
  calendar: {
    googleCalendarEventId: string | null;
    meetLink: string | null;
  },
) {
  return prisma.booking.update({ where: { id }, data: calendar });
}

/** Rejects when there is no such booking. */
export function setBookingStatus(id: string, status: BookingStatus) {
  return prisma.booking.update({
    where: { id },
    data: { status },
    include: { eventType: true },
  });
}

/** Rejects when there is no such booking. */
export function declineBooking(id: string) {
  return prisma.booking.update({
    where: { id },
    data: { status: "declined", respondedAt: new Date() },
    include: { eventType: true },
  });
}

/** Rejects when there is no such booking. */
export function rescheduleBooking(
  id: string,
  data: { startTime: Date; endTime: Date; meetLink: string | null },
) {
  return prisma.booking.update({ where: { id }, data });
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

  return prisma.$transaction(async (tx) => {
    const conflict = await tx.booking.findFirst({
      where: {
        id: { not: id },
        eventTypeId,
        status: { in: ["confirmed", "proposed"] },
        startTime: { lt: endTime },
        endTime: { gt: startTime },
      },
    });

    if (conflict) return null;

    return tx.booking.update({
      where: { id },
      data: { status: "confirmed", respondedAt: new Date() },
      include: { eventType: true, user: { select: hostSelect } },
    });
  });
}
