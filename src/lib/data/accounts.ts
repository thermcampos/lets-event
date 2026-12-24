import { db } from "@/lib/prisma.server";
import { found } from "./found";

const accounts = db.orm.public.Account;

export function findGoogleAccount(userId: string) {
  return accounts.first({ userId, provider: "google" });
}

export async function findUserByAccount(
  provider: string,
  providerAccountId: string,
) {
  const account = await accounts
    .include("user")
    .first({ provider, providerAccountId });
  return account?.user ?? null;
}

export function createAccount(data: {
  userId: string;
  type: string;
  provider: string;
  providerAccountId: string;
  refresh_token?: string;
  access_token?: string;
  expires_at?: number;
  token_type?: string;
  scope?: string;
  id_token?: string;
  session_state?: string;
}) {
  return accounts.create(data);
}

/** Writes only the fields given. Rejects when there is no such account. */
export async function updateAccountTokens(
  id: string,
  tokens: {
    access_token?: string;
    refresh_token?: string;
    expires_at?: number;
  },
) {
  return found(await accounts.where({ id }).updateFirst(tokens), "Account");
}

export function deleteGoogleAccounts(userId: string) {
  return accounts.where({ userId, provider: "google" }).deleteAndCount();
}
