// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/bookings/route";
import { auth } from "@/auth";
import { buildBooking } from "../../helpers/builders";
import { bookingsData } from "../../helpers/data-mock";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/data/bookings", async () => {
  return (await import("../../helpers/data-mock")).bookingsData;
});
vi.mock("@/lib/google-calendar", () => ({
  isGoogleCalendarConnected: vi.fn(),
  createGoogleCalendarEvent: vi.fn(),
}));
vi.mock("@/lib/resend", () => ({ sendBookingCreatedEmail: vi.fn() }));

const authMock = auth as unknown as ReturnType<typeof vi.fn>;

describe("GET /api/bookings", () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    authMock.mockResolvedValue({
      user: { id: "user-1", email: "host@example.com" },
    });
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  it("401 when unauthenticated, without querying bookings", async () => {
    authMock.mockResolvedValue(null);
    const res = await GET();
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Unauthorized" });
    expect(bookingsData.listBookings).not.toHaveBeenCalled();
  });

  it("401 when the session has no user id", async () => {
    authMock.mockResolvedValue({ user: { email: "host@example.com" } });
    const res = await GET();
    expect(res.status).toBe(401);
    expect(bookingsData.listBookings).not.toHaveBeenCalled();
  });

  it("scopes the query to the authenticated user", async () => {
    bookingsData.listBookings.mockResolvedValue([]);
    await GET();
    expect(bookingsData.listBookings).toHaveBeenCalledWith("user-1", "desc");
  });

  it("returns the rows as loaded, with no user record", async () => {
    const { user: _user, ...bookingWithoutUser } = buildBooking();
    bookingsData.listBookings.mockResolvedValue([bookingWithoutUser]);
    const res = await GET();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toHaveLength(1);
    expect(json[0]).not.toHaveProperty("user");
    expect(JSON.stringify(json)).not.toContain("password");
  });

  it("500 when the query throws", async () => {
    bookingsData.listBookings.mockRejectedValue(new Error("db down"));
    const res = await GET();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Internal server error" });
    expect(errorSpy).toHaveBeenCalled();
  });
});
