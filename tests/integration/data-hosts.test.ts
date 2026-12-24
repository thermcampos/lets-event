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
import * as accounts from "@/lib/data/accounts";
import * as availability from "@/lib/data/availability";
import * as eventTypes from "@/lib/data/event-types";
import * as users from "@/lib/data/users";
import { prisma } from "@/lib/prisma.server";
import {
  connect,
  deleteUsers,
  insertAvailability,
  insertEventType,
  insertUser,
  uniqueEmail,
} from "./db";

let db: Client;
let userId: string;
const userIds: string[] = [];

beforeAll(async () => {
  db = await connect();
});

beforeEach(async () => {
  userId = await insertUser(db);
  userIds.push(userId);
});

afterEach(async () => {
  await deleteUsers(db, userIds.splice(0));
});

afterAll(async () => {
  await db.end();
  await prisma.$disconnect();
});

async function newUser() {
  const email = uniqueEmail();
  const username = email.split("@")[0];
  const user = await users.createUser({
    name: "Ann",
    email,
    username,
    password: "hash",
  });
  userIds.push(user.id);
  return { id: user.id, email, username };
}

const input = () => ({
  title: "Intro",
  slug: `it-${crypto.randomUUID()}`,
  description: "d",
  duration: 30,
  maxBookingsPerWeek: null,
  minimumNoticeHours: 24,
  maximumNoticeDays: 14,
});

describe("users", () => {
  it("creates a user and finds them by email or username", async () => {
    const { id, email, username } = await newUser();

    expect((await users.findUserByEmail(email))?.id).toBe(id);
    expect((await users.findUserByUsername(username))?.id).toBe(id);
    expect((await users.findUserByEmailOrUsername(email, "nobody"))?.id).toBe(
      id,
    );
    expect(
      (await users.findUserByEmailOrUsername("no@example.com", username))?.id,
    ).toBe(id);
    expect(
      await users.findUserByEmailOrUsername("no@example.com", "nobody"),
    ).toBeNull();
  });

  it("reads a profile without the password hash", async () => {
    const { id, email, username } = await newUser();

    expect(await users.findUserProfile(id)).toEqual({
      username,
      email,
      name: "Ann",
      timezone: "UTC",
      image: null,
    });
  });

  it("treats only other users' usernames as taken", async () => {
    const { id, username } = await newUser();

    expect(await users.isUsernameTaken(username, userId)).toBe(true);
    expect(await users.isUsernameTaken(username, id)).toBe(false);
  });

  it("updates only the fields given, and rejects a missing user", async () => {
    const { id, username } = await newUser();

    await users.updateUser(id, { image: "https://img" });
    expect(await users.findUserProfile(id)).toMatchObject({
      username,
      name: "Ann",
      image: "https://img",
    });
    await users.updateUser(id, { username: null });
    expect((await users.findUserProfile(id))?.username).toBeNull();
    await expect(users.updateUser("missing", {})).rejects.toThrow();
  });

  it("loads active event types oldest first, and availability by day", async () => {
    const { id, username } = await newUser();
    const first = await eventTypes.createEventType(id, input());
    const hidden = await eventTypes.createEventType(id, input());
    const last = await eventTypes.createEventType(id, input());
    await eventTypes.updateEventType(hidden.id, id, {
      ...input(),
      active: false,
    });
    // created within the same millisecond they would have no defined order
    await db.query(
      `UPDATE "EventType" SET "createdAt" = '2020-01-01' WHERE id = $1`,
      [first.id],
    );
    for (const dayOfWeek of [3, 1]) {
      await availability.createAvailability(id, {
        dayOfWeek,
        startTime: "09:00",
        endTime: "17:00",
      });
    }

    const withTypes = await users.findUserWithActiveEventTypes(username);
    expect(withTypes?.eventTypes.map((e) => e.id)).toEqual([first.id, last.id]);
    const withSlots = await users.findUserWithAvailability(username);
    expect(withSlots?.availability.map((a) => a.dayOfWeek)).toEqual([1, 3]);
  });
});

describe("availability", () => {
  it("lists a user's slots by day", async () => {
    await insertAvailability(db, userId);
    await availability.createAvailability(userId, {
      dayOfWeek: 0,
      startTime: "10:00",
      endTime: "11:00",
    });

    const slots = await availability.listAvailability(userId);
    expect(slots.map((s) => s.dayOfWeek)).toEqual([0, 1]);
  });

  it("deletes a slot only for its owner", async () => {
    const id = await insertAvailability(db, userId);

    await expect(
      availability.deleteAvailability(id, "someone-else"),
    ).rejects.toThrow();
    await availability.deleteAvailability(id, userId);
    expect(await availability.listAvailability(userId)).toEqual([]);
  });
});

describe("event types", () => {
  it("lists newest first", async () => {
    const old = await insertEventType(db, userId);
    await db.query(
      `UPDATE "EventType" SET "createdAt" = '2020-01-01' WHERE id = $1`,
      [old],
    );
    const recent = await eventTypes.createEventType(userId, input());

    const listed = await eventTypes.listEventTypes(userId);
    expect(listed.map((e) => e.id)).toEqual([recent.id, old]);
  });

  it("finds them for owners, guests and booking routes", async () => {
    const data = input();
    const { id } = await eventTypes.createEventType(userId, data);
    await insertAvailability(db, userId);

    expect((await eventTypes.findOwnedEventType(id, userId))?.id).toBe(id);
    expect(await eventTypes.findOwnedEventType(id, "other")).toBeNull();
    expect(
      (await eventTypes.findActiveEventTypeBySlug(data.slug, userId))?.id,
    ).toBe(id);
    expect((await eventTypes.findEventTypeWithHostTimezone(id))?.user).toEqual({
      timezone: "UTC",
    });
    expect(
      (await eventTypes.findEventTypeWithHostAvailability(id))?.user
        .availability,
    ).toHaveLength(1);
    expect((await eventTypes.findActiveEventTypeWithHost(id))?.user.id).toBe(
      userId,
    );
  });

  it("hides inactive ones from guests", async () => {
    const data = input();
    const { id } = await eventTypes.createEventType(userId, data);
    await eventTypes.updateEventType(id, userId, { ...data, active: false });

    expect(
      await eventTypes.findActiveEventTypeBySlug(data.slug, userId),
    ).toBeNull();
    expect(await eventTypes.findActiveEventTypeWithHost(id)).toBeNull();
  });

  it("updates and deletes only for the owner", async () => {
    const id = await insertEventType(db, userId);
    const changes = { ...input(), active: true };

    await expect(
      eventTypes.updateEventType(id, "someone-else", changes),
    ).rejects.toThrow();
    await expect(
      eventTypes.deleteEventType(id, "someone-else"),
    ).rejects.toThrow();
    await eventTypes.deleteEventType(id, userId);
    expect(await eventTypes.listEventTypes(userId)).toEqual([]);
  });
});

describe("google accounts", () => {
  async function insertAccount(provider: string) {
    const id = crypto.randomUUID();
    await db.query(
      `INSERT INTO "Account" (id, "userId", type, provider, "providerAccountId", access_token, refresh_token, expires_at)
       VALUES ($1, $2, 'oauth', $3, $1, 'access', 'refresh', 100)`,
      [id, userId, provider],
    );
    return id;
  }

  it("finds the user's google account only", async () => {
    await insertAccount("github");
    expect(await accounts.findGoogleAccount(userId)).toBeNull();

    const id = await insertAccount("google");
    expect((await accounts.findGoogleAccount(userId))?.id).toBe(id);
  });

  it("writes only the tokens given", async () => {
    const id = await insertAccount("google");

    await accounts.updateAccountTokens(id, { access_token: "new" });

    expect(await accounts.findGoogleAccount(userId)).toMatchObject({
      access_token: "new",
      refresh_token: "refresh",
      expires_at: 100,
    });
    await expect(
      accounts.updateAccountTokens("missing", { access_token: "x" }),
    ).rejects.toThrow();
  });

  it("deletes google accounts and leaves others", async () => {
    await insertAccount("github");
    await insertAccount("google");

    await accounts.deleteGoogleAccounts(userId);
    await accounts.deleteGoogleAccounts(userId); // nothing left: no error

    const { rows } = await db.query(
      `SELECT provider FROM "Account" WHERE "userId" = $1`,
      [userId],
    );
    expect(rows).toEqual([{ provider: "github" }]);
  });
});
