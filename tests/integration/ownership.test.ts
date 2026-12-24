import type { Client } from "pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { deleteAvailability } from "@/lib/actions/availability";
import { deleteEventType, updateEventType } from "@/lib/actions/event-types";
import {
  connect,
  deleteUsers,
  insertAvailability,
  insertEventType,
  insertUser,
} from "./db";

// An action on somebody else's row must fail, not silently redirect. Unit tests
// mock the database, so only a real one can show this.
const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

let db: Client;
let owner: string;
let intruder: string;

beforeAll(async () => {
  db = await connect();
});

beforeEach(async () => {
  vi.clearAllMocks();
  owner = await insertUser(db);
  intruder = await insertUser(db);
});

afterEach(async () => {
  await deleteUsers(db, [owner, intruder]);
});

afterAll(async () => {
  await db.end();
});

function signInAs(id: string) {
  mocks.auth.mockResolvedValue({ user: { id } });
}

function form(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

async function row(table: "EventType" | "Availability", id: string) {
  const { rows } = await db.query(`SELECT * FROM "${table}" WHERE id = $1`, [
    id,
  ]);
  return rows[0];
}

const changes = () =>
  form({ title: "Changed", slug: `it-${crypto.randomUUID()}`, duration: "45" });

describe("updateEventType", () => {
  it("updates the owner's event type", async () => {
    const id = await insertEventType(db, owner);
    signInAs(owner);

    await expect(updateEventType(id, changes())).rejects.toThrow("REDIRECT:");
    expect(await row("EventType", id)).toMatchObject({
      title: "Changed",
      duration: 45,
    });
  });

  it("fails for another user and changes nothing", async () => {
    const id = await insertEventType(db, owner);
    signInAs(intruder);

    await expect(updateEventType(id, changes())).rejects.toThrow();
    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(await row("EventType", id)).toMatchObject({
      title: "Original",
      duration: 30,
    });
  });
});

describe("deleteEventType", () => {
  it("deletes the owner's event type", async () => {
    const id = await insertEventType(db, owner);
    signInAs(owner);

    await deleteEventType(id);
    expect(await row("EventType", id)).toBeUndefined();
  });

  it("fails for another user and keeps the row", async () => {
    const id = await insertEventType(db, owner);
    signInAs(intruder);

    await expect(deleteEventType(id, "/dashboard")).rejects.toThrow();
    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(await row("EventType", id)).toBeDefined();
  });
});

describe("deleteAvailability", () => {
  it("deletes the owner's slot", async () => {
    const id = await insertAvailability(db, owner);
    signInAs(owner);

    await expect(deleteAvailability(form({ id }))).rejects.toThrow("REDIRECT:");
    expect(await row("Availability", id)).toBeUndefined();
  });

  it("fails for another user and keeps the row", async () => {
    const id = await insertAvailability(db, owner);
    signInAs(intruder);

    await expect(deleteAvailability(form({ id }))).rejects.toThrow();
    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(await row("Availability", id)).toBeDefined();
  });
});
