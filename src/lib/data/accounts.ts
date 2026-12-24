import { prisma } from "@/lib/prisma.server";

export function findGoogleAccount(userId: string) {
  return prisma.account.findFirst({ where: { userId, provider: "google" } });
}

/** Writes only the fields given. Rejects when there is no such account. */
export function updateAccountTokens(
  id: string,
  tokens: {
    access_token?: string;
    refresh_token?: string;
    expires_at?: number;
  },
) {
  return prisma.account.update({ where: { id }, data: tokens });
}

export function deleteGoogleAccounts(userId: string) {
  return prisma.account.deleteMany({ where: { userId, provider: "google" } });
}
