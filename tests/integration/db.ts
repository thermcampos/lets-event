import { randomUUID } from "node:crypto";
import { Client } from "pg";

// Fixtures and assertions use plain SQL so they stay valid whatever ORM the
// code under test uses.
export async function connect() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required for integration tests");
  }
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  return client;
}

export function uniqueEmail() {
  return `it-${randomUUID()}@example.com`;
}

export async function insertUser(db: Client) {
  const id = randomUUID();
  await db.query(
    `INSERT INTO "User" (id, email, "updatedAt") VALUES ($1, $2, now())`,
    [id, uniqueEmail()],
  );
  return id;
}

export async function insertEventType(db: Client, userId: string) {
  const id = randomUUID();
  await db.query(
    `INSERT INTO "EventType" (id, "userId", title, slug, duration, "updatedAt")
     VALUES ($1, $2, 'Original', $3, 30, now())`,
    [id, userId, `it-${id}`],
  );
  return id;
}

export async function insertAvailability(db: Client, userId: string) {
  const id = randomUUID();
  await db.query(
    `INSERT INTO "Availability" (id, "userId", "dayOfWeek", "startTime", "endTime", "updatedAt")
     VALUES ($1, $2, 1, '09:00', '17:00', now())`,
    [id, userId],
  );
  return id;
}

export async function insertBooking(
  db: Client,
  eventType: { id: string; userId: string },
  start: Date,
  end: Date,
  status = "confirmed",
) {
  const id = randomUUID();
  await db.query(
    `INSERT INTO "Booking" (id, "eventTypeId", "userId", "guestName", "guestEmail", "startTime", "endTime", status, "updatedAt")
     VALUES ($1, $2, $3, 'Guest', 'guest@example.com', $4, $5, $6, now())`,
    // the columns are `timestamp` holding UTC
    [
      id,
      eventType.id,
      eventType.userId,
      start.toISOString(),
      end.toISOString(),
      status,
    ],
  );
  return id;
}

/** Events, availability and accounts go with the user (ON DELETE CASCADE). */
export async function deleteUsers(db: Client, ids: string[]) {
  await db.query(`DELETE FROM "User" WHERE id = ANY($1)`, [ids]);
}
