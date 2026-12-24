import { type Mock, vi } from "vitest";

/**
 * One mock per function of a data module. The type makes tsc fail when a
 * function is added to or removed from the module but not from here.
 */
type MockOf<T> = Record<keyof T, Mock>;

export const accountsData: MockOf<typeof import("@/lib/data/accounts")> = {
  findGoogleAccount: vi.fn(),
  findUserByAccount: vi.fn(),
  createAccount: vi.fn(),
  updateAccountTokens: vi.fn(),
  deleteGoogleAccounts: vi.fn(),
};

export const bookingsData: MockOf<typeof import("@/lib/data/bookings")> = {
  findOverlappingBooking: vi.fn(),
  countActiveBookings: vi.fn(),
  listActiveBookings: vi.fn(),
  listConfirmedStartTimes: vi.fn(),
  listBookings: vi.fn(),
  listRecentBookings: vi.fn(),
  countBookings: vi.fn(),
  findBookingSummary: vi.fn(),
  findBookingWithDetails: vi.fn(),
  findOwnedBooking: vi.fn(),
  findOwnedBookingWithHost: vi.fn(),
  createBooking: vi.fn(),
  setCalendarEvent: vi.fn(),
  setBookingStatus: vi.fn(),
  declineBooking: vi.fn(),
  rescheduleBooking: vi.fn(),
  confirmProposal: vi.fn(),
};

export const eventTypesData: MockOf<typeof import("@/lib/data/event-types")> = {
  listEventTypes: vi.fn(),
  findOwnedEventType: vi.fn(),
  findActiveEventTypeBySlug: vi.fn(),
  findEventTypeWithHostTimezone: vi.fn(),
  findEventTypeWithHostAvailability: vi.fn(),
  findActiveEventTypeWithHost: vi.fn(),
  createEventType: vi.fn(),
  updateEventType: vi.fn(),
  deleteEventType: vi.fn(),
};

export const usersData: MockOf<typeof import("@/lib/data/users")> = {
  findUserById: vi.fn(),
  findUserByEmail: vi.fn(),
  findUserByUsername: vi.fn(),
  findUserByEmailOrUsername: vi.fn(),
  findUserProfile: vi.fn(),
  findUserWithActiveEventTypes: vi.fn(),
  findUserWithAvailability: vi.fn(),
  isUsernameTaken: vi.fn(),
  createUser: vi.fn(),
  createOAuthUser: vi.fn(),
  updateUser: vi.fn(),
};
