import "dotenv/config";
import { all } from "@prisma/orm-postgres/orm-client";
import { db } from "../src/lib/prisma.server";

async function main() {
  console.log("🌱 Seeding database...");

  // Clean database
  const { Booking, Availability, EventType, Session, Account, User } =
    db.orm.public;
  await Booking.where(all()).deleteAndCount();
  await Availability.where(all()).deleteAndCount();
  await EventType.where(all()).deleteAndCount();
  await Session.where(all()).deleteAndCount();
  await Account.where(all()).deleteAndCount();
  await User.where(all()).deleteAndCount();

  console.log("✅ Database cleaned");
  console.log("🎉 Seeding complete!");
}

main()
  .catch((e) => {
    console.error("❌ Seeding failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await db.close();
  });
