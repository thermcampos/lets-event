import { type NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { buildBookingDescription } from "@/lib/booking-links";
import { validateBookingWindow } from "@/lib/booking-rules";
import {
  countActiveBookings,
  createBooking,
  findOverlappingBooking,
  listBookings,
  setCalendarEvent,
} from "@/lib/data/bookings";
import { findEventTypeWithHostTimezone } from "@/lib/data/event-types";
import {
  createGoogleCalendarEvent,
  deleteGoogleCalendarEvent,
  isGoogleCalendarConnected,
} from "@/lib/google-calendar";
import { sendBookingCreatedEmail } from "@/lib/resend";
import { getWeekRange } from "@/lib/week";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const {
      eventTypeId,
      guestName,
      guestEmail,
      guestNotes,
      startTime,
      endTime,
    } = body;

    // Validate required fields
    if (!eventTypeId || !guestName || !guestEmail || !startTime || !endTime) {
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 },
      );
    }

    // Get event type
    const eventType = await findEventTypeWithHostTimezone(eventTypeId);

    if (!eventType) {
      return NextResponse.json(
        { error: "Event type not found" },
        { status: 404 },
      );
    }

    const start = new Date(startTime);
    const end = new Date(endTime);

    // Validate ordering and notice window (shared with reschedule)
    const windowError = validateBookingWindow(start, end, eventType);
    if (windowError) {
      return NextResponse.json({ error: windowError }, { status: 400 });
    }

    // Check for conflicts
    const conflictingBooking = await findOverlappingBooking(
      eventTypeId,
      start,
      end,
    );

    if (conflictingBooking) {
      return NextResponse.json(
        { error: "This time slot is no longer available" },
        { status: 409 },
      );
    }

    // Check max bookings per week if set
    if (eventType.maxBookingsPerWeek) {
      const { start: weekStart, end: weekEnd } = getWeekRange(
        start,
        eventType.user.timezone,
      );

      const weekBookings = await countActiveBookings(
        eventTypeId,
        weekStart,
        weekEnd,
        { userId: eventType.userId },
      );

      if (weekBookings >= eventType.maxBookingsPerWeek) {
        return NextResponse.json(
          { error: "Maximum bookings for this week reached" },
          { status: 400 },
        );
      }
    }

    // Create booking
    const booking = await createBooking({
      eventTypeId,
      userId: eventType.userId,
      guestName,
      guestEmail,
      guestNotes: guestNotes || null,
      startTime: start,
      endTime: end,
      status: "confirmed",
    });

    // This route is public: never echo the host record back to the guest.
    const { user: _host, ...publicBooking } = booking;

    // Try to create Google Calendar event
    let orphanedEventId: string | null | undefined;
    try {
      const isConnected = await isGoogleCalendarConnected(eventType.userId);
      if (isConnected) {
        const calendarEvent = await createGoogleCalendarEvent(
          eventType.userId,
          {
            summary: eventType.title,
            description: buildBookingDescription(booking.id, end, [
              `Meeting with ${guestName}`,
              `Email: ${guestEmail}`,
              guestNotes && `Notes:\n${guestNotes}`,
            ]),
            startTime: start,
            endTime: end,
            attendees: [guestEmail],
          },
        );

        orphanedEventId = calendarEvent.eventId;

        // Update booking with Google Calendar info
        await setCalendarEvent(booking.id, {
          googleCalendarEventId: calendarEvent.eventId || null,
          meetLink: calendarEvent.meetLink || null,
        });
        orphanedEventId = undefined; // booking now references the event

        // Send email notification
        try {
          await sendBookingCreatedEmail({
            to: booking.user.email,
            guestName,
            guestEmail,
            eventTitle: booking.eventType.title,
            startTime: start,
            endTime: end,
            guestNotes,
            meetLink: calendarEvent.meetLink,
            timezone: booking.user.timezone,
          });
        } catch (emailError) {
          console.error("Email notification error:", emailError);
        }

        // Return booking with calendar info
        return NextResponse.json(
          { ...publicBooking, meetLink: calendarEvent.meetLink },
          { status: 201 },
        );
      }
    } catch (calendarError) {
      console.error("Google Calendar error:", calendarError);
      // Continue without calendar event - booking was still created.
      // If the event was created but never linked to the booking, remove it.
      if (orphanedEventId) {
        try {
          await deleteGoogleCalendarEvent(eventType.userId, orphanedEventId);
        } catch (cleanupError) {
          console.error("Failed to clean up orphaned event:", cleanupError);
        }
      }
    }

    // Send email notification (no calendar integration)
    try {
      await sendBookingCreatedEmail({
        to: booking.user.email,
        guestName,
        guestEmail,
        eventTitle: booking.eventType.title,
        startTime: start,
        endTime: end,
        guestNotes,
        timezone: booking.user.timezone,
      });
    } catch (emailError) {
      console.error("Email notification error:", emailError);
    }

    return NextResponse.json(publicBooking, { status: 201 });
  } catch (error) {
    console.error("Booking creation error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

export async function GET() {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const bookings = await listBookings(session.user.id, "desc");

    return NextResponse.json(bookings);
  } catch (error) {
    console.error("Fetch bookings error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
