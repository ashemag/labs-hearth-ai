export interface CurrentUser {
  id: string;
  email: string;
  avatarUrl: string | null;
  fullName: string | null;
  customAvatarUrl: string | null;
  /** The list the contacts page opens on. Null opens Curated. */
  defaultListId: number | null;
}

interface ProfileResponse {
  user: CurrentUser;
  profile: { linked_emails?: string[] } | null;
}

export async function loadCurrentUser(signal: AbortSignal): Promise<ProfileResponse> {
  const response = await fetch("/api/user/profile", { cache: "no-store", signal });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) window.location.replace("/sign-in");
    if (response.status === 402) window.location.replace("/onboarding");
    throw new Error("Unable to load your profile. Please try again.");
  }
  return response.json();
}
