import { supabase } from "@/lib/supabase";
import { TABLES } from "@/tableNames";

const PROFILE_IMAGE_BUCKET = "attachments";
const PROFILE_IMAGE_TTL_SECONDS = 60 * 60;
const MAX_PROFILE_IMAGE_SIZE = 5 * 1024 * 1024;
const PROFILE_IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export interface UpdatedProfile {
  name: string;
  avatarPath: string | null;
  avatarUrl: string | null;
  warning?: string;
}

export async function updateCurrentProfile(
  userId: string,
  name: string,
  profileImage: File | null
): Promise<UpdatedProfile> {
  const normalizedName = name.trim();
  if (!normalizedName) throw new Error("Enter your name.");

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) throw new Error(authError.message);
  if (!user || user.id !== userId) {
    throw new Error("Your session is no longer valid. Please sign in again.");
  }

  let newAvatarPath: string | null = null;
  if (profileImage) {
    const extension = PROFILE_IMAGE_TYPES[profileImage.type];
    if (
      !extension ||
      profileImage.size === 0 ||
      profileImage.size > MAX_PROFILE_IMAGE_SIZE
    ) {
      throw new Error("Choose a JPEG, PNG, or WEBP image under 5 MB.");
    }

    newAvatarPath = `${userId}/profile/${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await supabase.storage
      .from(PROFILE_IMAGE_BUCKET)
      .upload(newAvatarPath, profileImage, {
        cacheControl: "3600",
        contentType: profileImage.type,
        upsert: false,
      });

    if (uploadError) {
      console.error("Profile image upload failed:", uploadError);
      throw new Error(`Could not upload your profile image: ${uploadError.message}`);
    }
  }

  const { data: existingProfile, error: existingProfileError } = await supabase
    .from(TABLES.PROFILES)
    .select("profile_image")
    .eq("user_id", userId)
    .single();

  if (existingProfileError) {
    if (newAvatarPath) {
      const { error: cleanupError } = await supabase.storage
        .from(PROFILE_IMAGE_BUCKET)
        .remove([newAvatarPath]);
      if (cleanupError) {
        console.error("Could not clean up an unused profile image:", cleanupError);
      }
    }
    console.error("Could not load the current profile:", existingProfileError);
    throw new Error(
      `Could not load your profile: ${existingProfileError.message}${
        existingProfileError.code ? ` (${existingProfileError.code})` : ""
      }`
    );
  }

  const { data: savedProfile, error: saveError } = await supabase
    .from(TABLES.PROFILES)
    .update({
      full_name: normalizedName,
      ...(newAvatarPath ? { profile_image: newAvatarPath } : {}),
    })
    .eq("user_id", userId)
    .select("full_name, profile_image")
    .single();

  if (saveError) {
    if (newAvatarPath) {
      const { error: cleanupError } = await supabase.storage
        .from(PROFILE_IMAGE_BUCKET)
        .remove([newAvatarPath]);
      if (cleanupError) {
        console.error("Could not clean up an unused profile image:", cleanupError);
      }
    }
    console.error("Could not save profile changes:", saveError);
    throw new Error(
      `Could not save your profile changes: ${saveError.message}${
        saveError.code ? ` (${saveError.code})` : ""
      }`
    );
  }

  let warning: string | undefined;
  if (
    newAvatarPath &&
    existingProfile.profile_image &&
    existingProfile.profile_image.startsWith(`${userId}/profile/`)
  ) {
    const { error: removeError } = await supabase.storage
      .from(PROFILE_IMAGE_BUCKET)
      .remove([existingProfile.profile_image]);
    if (removeError) {
      console.error("Could not remove the previous profile image:", removeError);
      warning = "Your profile was saved, but the previous photo could not be removed.";
    }
  }

  let avatarUrl: string | null = savedProfile.profile_image;
  if (
    avatarUrl &&
    !/^https?:\/\//i.test(avatarUrl)
  ) {
    const { data: signedUrl, error: signedUrlError } = await supabase.storage
      .from(PROFILE_IMAGE_BUCKET)
      .createSignedUrl(avatarUrl, PROFILE_IMAGE_TTL_SECONDS);

    if (signedUrlError) {
      console.error("Could not create a profile image URL:", signedUrlError);
      avatarUrl = null;
      warning = "Your profile was saved, but the photo preview could not be loaded.";
    } else {
      avatarUrl = signedUrl.signedUrl;
    }
  }

  return {
    name: savedProfile.full_name,
    avatarPath: savedProfile.profile_image,
    avatarUrl,
    ...(warning ? { warning } : {}),
  };
}
