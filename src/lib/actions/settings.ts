import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { deleteGoogleAccounts } from "@/lib/data/accounts";
import { isUsernameTaken, updateUser } from "@/lib/data/users";

export async function disconnectGoogleCalendar() {
  const session = await auth();
  if (!session?.user?.id) return;

  await deleteGoogleAccounts(session.user.id);

  redirect("/dashboard/settings");
}

export async function updateSettings(_prevState: unknown, formData: FormData) {
  const session = await auth();
  if (!session?.user?.id) return { error: "Not authenticated" };

  const username = formData.get("username") as string;
  const name = formData.get("name") as string;
  const timezone = formData.get("timezone") as string;

  if (username) {
    if (await isUsernameTaken(username, session.user.id)) {
      return { error: "Username already taken" };
    }
  }

  await updateUser(session.user.id, {
    username: username || null,
    name,
    timezone,
  });

  // Refresh the whole dashboard (the nav shows the name too) and return
  // success so the form can show a confirmation toast.
  revalidatePath("/dashboard", "layout");
  return { success: true };
}
