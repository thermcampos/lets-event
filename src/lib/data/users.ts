import { or } from "@prisma/orm-postgres/orm-client";
import { db } from "@/lib/prisma.server";
import { found } from "./found";

const users = db.orm.public.User;

export function findUserById(id: string) {
  return users.first({ id });
}

export function findUserByEmail(email: string) {
  return users.first({ email });
}

export function findUserByUsername(username: string) {
  return users.first({ username });
}

export function findUserByEmailOrUsername(email: string, username: string) {
  return users
    .where((u) => or(u.email.eq(email), u.username.eq(username)))
    .first();
}

/** The fields the dashboard shows about the signed-in user. */
export function findUserProfile(id: string) {
  return users
    .select("username", "name", "email", "timezone", "image")
    .first({ id });
}

export function findUserWithActiveEventTypes(username: string) {
  return users
    .include("eventTypes", (eventTypes) =>
      eventTypes.where({ active: true }).orderBy((e) => e.createdAt.asc()),
    )
    .first({ username });
}

export function findUserWithAvailability(username: string) {
  return users
    .include("availability", (availability) =>
      availability.orderBy((a) => a.dayOfWeek.asc()),
    )
    .first({ username });
}

export async function isUsernameTaken(username: string, exceptUserId: string) {
  const other = await users
    .where({ username })
    .where((u) => u.id.neq(exceptUserId))
    .first();
  return other !== null;
}

export function createUser(data: {
  name: string;
  email: string;
  username: string;
  password: string;
}) {
  return users.create(data);
}

/** A user who signs in through an OAuth provider: no password or username. */
export function createOAuthUser(data: {
  name?: string | null;
  email: string;
  emailVerified?: Date | null;
  image?: string | null;
}) {
  return users.create(data);
}

/** Rejects when there is no such user. */
export async function updateUser(
  id: string,
  data: {
    username?: string | null;
    name?: string;
    timezone?: string;
    image?: string;
  },
) {
  return found(await users.where({ id }).updateFirst(data), "User");
}
