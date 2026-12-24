import "dotenv/config";
import {
  defineConfig as ormConfig,
  postgres15,
  postgresDriver,
  prisma7Schema,
} from "@prisma/orm-postgres/config";
import { definePrismaConfig } from "prisma/config";

export default definePrismaConfig({
  orm: ormConfig({
    // postgres15 is the oldest release Prisma 8 supports, so the contract
    // holds on every database this app may run against.
    contract: prisma7Schema("prisma/schema.prisma", {
      requiredCapabilities: [...postgres15, ...postgresDriver],
    }),
    output: "src/prisma",
    db: { connection: process.env.DATABASE_URL },
    migrations: { dir: "./migrations" },
  }),
});
