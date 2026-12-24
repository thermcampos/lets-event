import type { AdapterAccount, AdapterUser } from "next-auth/adapters";
import type { Client } from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { authAdapter } from "@/lib/auth-adapter";
import { db as orm } from "@/lib/prisma.server";
import { connect, deleteUsers, uniqueEmail } from "./db";

// The methods Auth.js reaches with JWT sessions. These tests passed against
// PrismaAdapter on Prisma 7 before the custom adapter replaced it.
const adapter = authAdapter as Required<typeof authAdapter>;

let db: Client;
const userIds: string[] = [];

beforeAll(async () => {
  db = await connect();
});

afterEach(async () => {
  await deleteUsers(db, userIds.splice(0));
});

afterAll(async () => {
  await db.end();
  await orm.close();
});

/** What @auth/core passes on a first Google sign-up, throwaway id included. */
function profile(email = uniqueEmail()): AdapterUser {
  return {
    id: "id-from-auth-js",
    email,
    emailVerified: null,
    name: "Ann",
    image: "https://example.com/a.png",
  };
}

async function createUser(email?: string) {
  const user = await adapter.createUser(profile(email));
  userIds.push(user.id);
  return user;
}

function googleAccount(userId: string): AdapterAccount {
  return {
    userId,
    type: "oidc",
    provider: "google",
    providerAccountId: `g-${userId}`,
    access_token: "access",
    refresh_token: "refresh",
    expires_at: 1_900_000_000,
    token_type: "bearer",
    scope: "openid",
    id_token: "idtoken",
    session_state: undefined,
  };
}

describe("createUser", () => {
  it("stores the profile under a generated id", async () => {
    const input = profile();
    const user = await adapter.createUser(input);
    userIds.push(user.id);

    expect(user.id).not.toBe(input.id);
    expect(user).toMatchObject({
      email: input.email,
      emailVerified: null,
      name: "Ann",
      image: input.image,
    });
    const { rows } = await db.query(`SELECT * FROM "User" WHERE id = $1`, [
      user.id,
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ email: input.email, timezone: "UTC" });
  });

  it("rejects an email that is already taken", async () => {
    const { email } = await createUser();
    await expect(adapter.createUser(profile(email))).rejects.toThrow();
  });
});

describe("getUser and getUserByEmail", () => {
  it("returns the matching user", async () => {
    const user = await createUser();

    expect(await adapter.getUser(user.id)).toMatchObject({ id: user.id });
    expect(await adapter.getUserByEmail(user.email)).toMatchObject({
      id: user.id,
    });
  });

  it("returns null when there is no match", async () => {
    expect(await adapter.getUser("missing")).toBeNull();
    expect(await adapter.getUserByEmail(uniqueEmail())).toBeNull();
  });
});

describe("linkAccount and getUserByAccount", () => {
  it("stores the tokens and finds the user through them", async () => {
    const user = await createUser();
    const account = googleAccount(user.id);

    await adapter.linkAccount(account);

    const { rows } = await db.query(
      `SELECT * FROM "Account" WHERE "userId" = $1`,
      [user.id],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ ...account, session_state: null });
    expect(
      await adapter.getUserByAccount({
        provider: "google",
        providerAccountId: account.providerAccountId,
      }),
    ).toMatchObject({ id: user.id, email: user.email });
  });

  it("ignores extra fields a provider returns", async () => {
    const user = await createUser();

    await adapter.linkAccount({
      ...googleAccount(user.id),
      refresh_token_expires_in: 604_799,
    });

    expect(
      await adapter.getUserByAccount({
        provider: "google",
        providerAccountId: `g-${user.id}`,
      }),
    ).toMatchObject({ id: user.id });
  });

  it("returns null unless provider and account id both match", async () => {
    const user = await createUser();
    const { providerAccountId } = googleAccount(user.id);
    await adapter.linkAccount(googleAccount(user.id));

    expect(
      await adapter.getUserByAccount({ provider: "github", providerAccountId }),
    ).toBeNull();
    expect(
      await adapter.getUserByAccount({
        provider: "google",
        providerAccountId: "missing",
      }),
    ).toBeNull();
  });

  it("does not link one Google account to a second user", async () => {
    const first = await createUser();
    const second = await createUser();
    await adapter.linkAccount(googleAccount(first.id));

    await expect(
      adapter.linkAccount({
        ...googleAccount(first.id),
        userId: second.id,
      }),
    ).rejects.toThrow();
  });
});
