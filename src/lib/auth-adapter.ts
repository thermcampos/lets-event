import type { Adapter } from "next-auth/adapters";
import { createAccount, findUserByAccount } from "@/lib/data/accounts";
import {
  createOAuthUser,
  findUserByEmail,
  findUserById,
} from "@/lib/data/users";

/**
 * Auth.js has no adapter for Prisma 8. These are the only methods it reaches
 * with JWT sessions and OAuth sign-in; adding the email provider or database
 * sessions would need more.
 */
export const authAdapter: Adapter = {
  // Auth.js passes its own `id`; the database generates ours.
  createUser: ({ name, email, emailVerified, image }) =>
    createOAuthUser({ name, email, emailVerified, image }),
  getUser: (id) => findUserById(id),
  getUserByEmail: (email) => findUserByEmail(email),
  getUserByAccount: ({ provider, providerAccountId }) =>
    findUserByAccount(provider, providerAccountId),
  // Named fields only: providers add extras that have no column.
  async linkAccount(account) {
    await createAccount({
      userId: account.userId,
      type: account.type,
      provider: account.provider,
      providerAccountId: account.providerAccountId,
      refresh_token: account.refresh_token,
      access_token: account.access_token,
      expires_at: account.expires_at,
      token_type: account.token_type,
      scope: account.scope,
      id_token: account.id_token,
      session_state:
        typeof account.session_state === "string"
          ? account.session_state
          : undefined,
    });
  },
};
