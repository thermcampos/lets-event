import { type NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import {
  findBookingSummary,
  findOwnedBooking,
  setBookingStatus,
} from "@/lib/data/bookings";
import { findUserByEmail } from "@/lib/data/users";
import { deleteGoogleCalendarEvent } from "@/lib/google-calendar";
import {
  sendBookingCompletedGuestEmail,
  sendBookingStatusChangedEmail,
} from "@/lib/resend";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;

    const booking = await findBookingSummary(id);

    if (!booking) {
      return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    }

    return NextResponse.json(booking);
  } catch (error) {
    console.error("Booking fetch error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await auth();

    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    const formData = await request.formData();
    const status = formData.get("status") as
      | "proposed"
      | "confirmed"
      | "declined"
      | "cancelled"
      | "completed"
      | null;
    const pdfFile = formData.get("pdf") as File | null;

    if (
      !status ||
      !["proposed", "confirmed", "declined", "cancelled", "completed"].includes(
        status,
      )
    ) {
      return NextResponse.json({ error: "Invalid status" }, { status: 400 });
    }

    const user = await findUserByEmail(session.user.email);

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // Verify booking belongs to user
    const booking = await findOwnedBooking(id, user.id);

    if (!booking) {
      return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    }

    // Cancel Google Calendar event when booking is cancelled
    if (status === "cancelled" && booking.googleCalendarEventId) {
      try {
        await deleteGoogleCalendarEvent(
          booking.userId,
          booking.googleCalendarEventId,
        );
      } catch (error) {
        console.error("Failed to delete Google Calendar event:", error);
      }
    }

    let attachment: { filename: string; content: string } | undefined;

    if (status === "completed" && pdfFile) {
      if (pdfFile.type !== "application/pdf") {
        return NextResponse.json(
          { error: "Attachment must be a PDF" },
          { status: 400 },
        );
      }

      const MAX_PDF_SIZE = 5 * 1024 * 1024;
      if (pdfFile.size > MAX_PDF_SIZE) {
        return NextResponse.json(
          { error: "PDF must be smaller than 5 MB" },
          { status: 400 },
        );
      }

      try {
        const bytes = new Uint8Array(await pdfFile.arrayBuffer());
        const content = Buffer.from(bytes).toString("base64");
        attachment = { filename: pdfFile.name, content };
      } catch (error) {
        console.error("Failed to read PDF attachment:", error);
        return NextResponse.json(
          { error: "Failed to read PDF attachment" },
          { status: 400 },
        );
      }
    }

    // Update booking
    const updatedBooking = await setBookingStatus(id, status);

    // Send email notification
    try {
      const emailParams = {
        guestName: booking.guestName,
        guestEmail: booking.guestEmail,
        eventTitle: updatedBooking.eventType.title,
        startTime: updatedBooking.startTime,
        endTime: updatedBooking.endTime,
        status,
        timezone: user.timezone,
      };

      await sendBookingStatusChangedEmail({
        to: session.user.email,
        ...emailParams,
      });

      if (status === "completed") {
        await sendBookingCompletedGuestEmail({
          to: booking.guestEmail,
          guestName: booking.guestName,
          eventTitle: updatedBooking.eventType.title,
          startTime: updatedBooking.startTime,
          endTime: updatedBooking.endTime,
          timezone: user.timezone,
          attachment,
        });
      }
    } catch (emailError) {
      console.error("Email notification error:", emailError);
    }

    return NextResponse.json(updatedBooking);
  } catch (error) {
    console.error("Booking update error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
