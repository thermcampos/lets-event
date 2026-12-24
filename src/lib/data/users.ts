import { prisma } from "@/lib/prisma.server";

export function findUserByEmail(email: string) {
  return prisma.user.findUnique({ where: { email } });
}

export function findUserByUsername(username: string) {
  return prisma.user.findUnique({ where: { username } });
}

export function findUserByEmailOrUsername(email: string, username: string) {
  return prisma.user.findFirst({
    where: { OR: [{ email }, { username }] },
  });
}

/** The fields the dashboard shows about the signed-in user. */
export function findUserProfile(id: string) {
  return prisma.user.findUnique({
    where: { id },
    select: {
      username: true,
      name: true,
      email: true,
      timezone: true,
      image: true,
    },
  });
}

export function findUserWithActiveEventTypes(username: string) {
  return prisma.user.findUnique({
    where: { username },
    include: {
      eventTypes: {
        where: { active: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });
}

export function findUserWithAvailability(username: string) {
  return prisma.user.findUnique({
    where: { username },
    include: { availability: { orderBy: { dayOfWeek: "asc" } } },
  });
}

export async function isUsernameTaken(username: string, exceptUserId: string) {
  const other = await prisma.user.findFirst({
    where: { username, NOT: { id: exceptUserId } },
  });
  return other !== null;
}

export function createUser(data: {
  name: string;
  email: string;
  username: string;
  password: string;
}) {
  return prisma.user.create({ data });
}

/** Rejects when there is no such user. */
export function updateUser(
  id: string,
  data: {
    username?: string | null;
    name?: string;
    timezone?: string;
    image?: string;
  },
) {
  return prisma.user.update({ where: { id }, data });
}
