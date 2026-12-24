import type { Client } from "pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import * as bookings from "@/lib/data/bookings";
import { db as orm } from "@/lib/prisma.server";
import {
  connect,
  deleteUsers,
  insertBooking,
  insertEventType,
  insertUser,
} from "./db";

let db: Client;
let userId: string;
let eventType: { id: string; userId: string };

beforeAll(async () => {
  db = await connect();
});

beforeEach(async () => {
  userId = await insertUser(db);
  eventType = { id: await insertEventType(db, userId), userId };
});

afterEach(async () => {
  await deleteUsers(db, [userId]);
});

afterAll(async () => {
  await db.end();
  await orm.close();
});

/** A time on a fixed day, "10:30" -> 2030-01-01T10:30Z. */
const at = (time: string) => new Date(`2030-01-01T${time}:00Z`);

const add = (from: string, to: string, status = "confirmed") =>
  insertBooking(db, eventType, at(from), at(to), status);

async function statusOf(id: string) {
  const { rows } = await db.query(
    `SELECT status FROM "Booking" WHERE id = $1`,
    [id],
  );
  return rows[0].status;
}

const HOST_FIELDS = ["email", "timezone"];

describe("findOverlappingBooking", () => {
  const find = (from: string, to: string, excludeId?: string) =>
    bookings.findOverlappingBooking(eventType.id, at(from), at(to), excludeId);

  it("finds overlaps, but not bookings that only touch the range", async () => {
    const id = await add("10:00", "11:00");

    expect((await find("10:30", "11:30"))?.id).toBe(id);
    expect((await find("09:30", "10:30"))?.id).toBe(id);
    expect((await find("10:15", "10:45"))?.id).toBe(id);
    expect((await find("09:00", "12:00"))?.id).toBe(id);
    expect(await find("11:00", "12:00")).toBeNull();
    expect(await find("09:00", "10:00")).toBeNull();
    expect(await find("10:00", "11:00", id)).toBeNull();
  });

  it.each([
    ["cancelled", false],
    ["declined", false],
    ["proposed", true],
    ["completed", true],
  ])("a %s booking holds its slot: %s", async (status, holds) => {
    await add("10:00", "11:00", status);
    expect((await find("10:00", "11:00")) !== null).toBe(holds);
  });
});

describe("counting and listing within a range", () => {
  it("takes active bookings starting in [from, to)", async () => {
    const first = await add("10:00", "10:30");
    const second = await add("11:00", "11:30", "proposed");
    await add("11:30", "12:00", "cancelled");
    await add("12:00", "12:30"); // starts at `to`
    const from = at("10:00");
    const to = at("12:00");

    const listed = await bookings.listActiveBookings(eventType.id, from, to);
    expect(listed.map((b) => b.id).sort()).toEqual([first, second].sort());

    const count = (only?: { userId?: string; excludeId?: string }) =>
      bookings.countActiveBookings(eventType.id, from, to, only);
    expect(await count()).toBe(2);
    expect(await count({ userId })).toBe(2);
    expect(await count({ userId: "someone-else" })).toBe(0);
    expect(await count({ excludeId: first })).toBe(1);

    expect(
      await bookings.listConfirmedStartTimes(eventType.id, from, to),
    ).toEqual([{ startTime: from }]);
  });
});

describe("a host's bookings", () => {
  it("lists them in the requested order and counts them", async () => {
    const early = await add("10:00", "10:30", "cancelled");
    const late = await add("12:00", "12:30");
    await db.query(
      `UPDATE "Booking" SET "createdAt" = '2020-01-01' WHERE id = $1`,
      [late],
    );
    const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

    const ascending = await bookings.listBookings(userId, "asc");
    expect(ids(ascending)).toEqual([early, late]);
    expect(ascending[0].eventType.title).toBe("Original");
    expect(ascending[0]).not.toHaveProperty("user");
    expect(ids(await bookings.listBookings(userId, "desc"))).toEqual([
      late,
      early,
    ]);
    expect(ids(await bookings.listRecentBookings(userId, 1))).toEqual([early]);
    expect(await bookings.countBookings(userId)).toBe(2);
  });
});

describe("looking up one booking", () => {
  it("exposes only the summary fields publicly", async () => {
    const id = await add("10:00", "10:30");

    expect(await bookings.findBookingSummary(id)).toEqual({
      id,
      status: "confirmed",
      eventTypeId: eventType.id,
      eventType: { id: eventType.id, duration: 30, title: "Original" },
    });
    expect((await bookings.findBookingWithDetails(id))?.user.id).toBe(userId);
    expect(await bookings.findBookingSummary("missing")).toBeNull();
  });

  it("scopes owned lookups to the host", async () => {
    const id = await add("10:00", "10:30");

    expect((await bookings.findOwnedBooking(id, userId))?.id).toBe(id);
    expect(await bookings.findOwnedBooking(id, "someone-else")).toBeNull();
    expect(
      await bookings.findOwnedBookingWithHost(id, "someone-else"),
    ).toBeNull();
    const owned = await bookings.findOwnedBookingWithHost(id, userId);
    expect(Object.keys(owned?.user ?? {})).toEqual(HOST_FIELDS);
  });
});

describe("writing bookings", () => {
  it("creates one, returning only the needed host fields", async () => {
    const created = await bookings.createBooking({
      eventTypeId: eventType.id,
      userId,
      guestName: "Ann",
      guestEmail: "ann@example.com",
      guestNotes: null,
      proposalMessage: "Then?",
      startTime: at("10:00"),
      endTime: at("10:30"),
      status: "proposed",
    });

    expect(created).toMatchObject({
      status: "proposed",
      proposalMessage: "Then?",
      startTime: at("10:00"),
      eventType: { id: eventType.id },
    });
    expect(Object.keys(created.user ?? {})).toEqual(HOST_FIELDS);
  });

  it("updates calendar details, status and times", async () => {
    const id = await add("10:00", "10:30", "proposed");

    expect(
      await bookings.setCalendarEvent(id, {
        googleCalendarEventId: "g-1",
        meetLink: "https://meet/1",
      }),
    ).toMatchObject({ googleCalendarEventId: "g-1" });
    expect(
      await bookings.rescheduleBooking(id, {
        startTime: at("14:00"),
        endTime: at("14:30"),
        meetLink: null,
      }),
    ).toMatchObject({ startTime: at("14:00"), meetLink: null });
    expect(await bookings.setBookingStatus(id, "completed")).toMatchObject({
      status: "completed",
      eventType: { id: eventType.id },
    });
    const declined = await bookings.declineBooking(id);
    expect(declined.status).toBe("declined");
    expect(declined.respondedAt).toBeInstanceOf(Date);
  });

  it("rejects when the booking does not exist", async () => {
    const times = { startTime: at("10:00"), endTime: at("10:30") };

    await expect(
      bookings.setCalendarEvent("missing", {
        googleCalendarEventId: null,
        meetLink: null,
      }),
    ).rejects.toThrow();
    await expect(
      bookings.rescheduleBooking("missing", { ...times, meetLink: null }),
    ).rejects.toThrow();
    await expect(
      bookings.setBookingStatus("missing", "cancelled"),
    ).rejects.toThrow();
    await expect(bookings.declineBooking("missing")).rejects.toThrow();
    await expect(
      bookings.confirmProposal({
        id: "missing",
        eventTypeId: eventType.id,
        ...times,
      }),
    ).rejects.toThrow();
  });
});

// Server components pass rows to client components, which Next only allows for
// plain objects.
it("returns plain objects with Date instances", async () => {
  await add("10:00", "10:30");

  const [row] = await bookings.listBookings(userId, "asc");

  expect(Object.getPrototypeOf(row)).toBe(Object.prototype);
  expect(Object.getPrototypeOf(row.eventType)).toBe(Object.prototype);
  expect(row.startTime).toEqual(at("10:00"));
  expect(row.createdAt).toBeInstanceOf(Date);
});

describe("confirmProposal", () => {
  const confirm = (id: string) =>
    bookings.confirmProposal({
      id,
      eventTypeId: eventType.id,
      startTime: at("10:00"),
      endTime: at("11:00"),
    });

  it.each([
    ["confirmed", "10:30", "11:30"],
    ["proposed", "09:30", "10:30"],
    ["confirmed", "10:15", "10:45"],
    ["confirmed", "09:00", "12:00"],
  ])("refuses when a %s booking covers %s-%s", async (status, from, to) => {
    const id = await add("10:00", "11:00", "proposed");
    await add(from, to, status);

    expect(await confirm(id)).toBeNull();
    expect(await statusOf(id)).toBe("proposed");
  });

  it("confirms past adjacent and released bookings", async () => {
    const id = await add("10:00", "11:00", "proposed");
    await add("09:00", "10:00");
    await add("11:00", "12:00");
    await add("10:00", "11:00", "cancelled");
    await add("10:00", "11:00", "declined");

    const confirmed = await confirm(id);

    expect(confirmed?.status).toBe("confirmed");
    expect(confirmed?.respondedAt).toBeInstanceOf(Date);
    expect(Object.keys(confirmed?.user ?? {})).toEqual(HOST_FIELDS);
    expect(await statusOf(id)).toBe("confirmed");
  });
});
