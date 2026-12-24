// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { authAdapter } from "@/lib/auth-adapter";
import { accountsData, usersData } from "../helpers/data-mock";

vi.mock("@/lib/data/accounts", async () => {
  return (await import("../helpers/data-mock")).accountsData;
});
vi.mock("@/lib/data/users", async () => {
  return (await import("../helpers/data-mock")).usersData;
});

const adapter = authAdapter as Required<typeof authAdapter>;

const account = {
  userId: "u1",
  type: "oidc" as const,
  provider: "google",
  providerAccountId: "g-1",
  access_token: "access",
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("authAdapter", () => {
  it("creates a user without the id Auth.js supplies", async () => {
    const profile = {
      email: "a@b.com",
      emailVerified: null,
      name: "Ann",
      image: "img",
    };

    await adapter.createUser({ id: "from-auth-js", ...profile });

    expect(usersData.createOAuthUser).toHaveBeenCalledWith(profile);
  });

  it("looks users up by id, email and provider account", async () => {
    await adapter.getUser("u1");
    await adapter.getUserByEmail("a@b.com");
    await adapter.getUserByAccount({
      provider: "google",
      providerAccountId: "g-1",
    });

    expect(usersData.findUserById).toHaveBeenCalledWith("u1");
    expect(usersData.findUserByEmail).toHaveBeenCalledWith("a@b.com");
    expect(accountsData.findUserByAccount).toHaveBeenCalledWith(
      "google",
      "g-1",
    );
  });

  it("links an account, passing only fields that have a column", async () => {
    await adapter.linkAccount({ ...account, extra: "nope" });

    const [stored] = accountsData.createAccount.mock.calls[0];
    expect(stored).toMatchObject(account);
    expect(stored).not.toHaveProperty("extra");
    expect(stored.session_state).toBeUndefined();
  });

  it("keeps a session_state string", async () => {
    await adapter.linkAccount({ ...account, session_state: "s" });

    expect(accountsData.createAccount.mock.calls[0][0].session_state).toBe("s");
  });
});
