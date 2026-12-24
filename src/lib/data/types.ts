/** Row types for code outside the data layer, so only this file names the ORM. */
import type { Scalars } from "@prisma/orm-postgres/components/runtime";
import type { Models } from "../../prisma/contract.d";

export type Availability = Scalars<Models.public_Availability>;
export type Booking = Scalars<Models.public_Booking>;
export type BookingStatus = Booking["status"];
export type EventType = Scalars<Models.public_EventType>;
