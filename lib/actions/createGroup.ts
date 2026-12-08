import { supabase } from "@/lib/supabase";
import type { CreateGroupParams } from "@/types";

const GROUP_LOGO_BUCKET = "attachments";
const MAX_GROUP_LOGO_SIZE = 5 * 1024 * 1024;
const GROUP_LOGO_CONTENT_TYPES: Record<string, string> = {
  avif: "image/avif",
  gif: "image/gif",
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export async function createGroup(
  params: CreateGroupParams,
  groupLogoFile: File | null = null
): Promise<void> {
  const name = params.name.trim();
  if (!name) throw new Error("Enter a name for the group.");

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) {
    console.error("Could not verify the current user:", authError);
    throw new Error(authError.message);
  }
  if (!user) throw new Error("You must be logged in to create a group.");
  if (params.user_ids.length === 0) {
    throw new Error("Choose at least one member for the group.");
  }

  let groupLogoPath = params.group_logo ?? null;
  if (groupLogoFile) {
    const extension = groupLogoFile.name.split(".").pop()?.toLowerCase();
    const contentType = extension
      ? GROUP_LOGO_CONTENT_TYPES[extension]
      : undefined;

    if (
      !extension ||
      !contentType ||
      groupLogoFile.type !== contentType ||
      groupLogoFile.size > MAX_GROUP_LOGO_SIZE
    ) {
      throw new Error("Choose a supported image under 5 MB for the group logo.");
    }

    groupLogoPath = `${user.id}/${crypto.randomUUID()}/group-logo/${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await supabase.storage
      .from(GROUP_LOGO_BUCKET)
      .upload(groupLogoPath, groupLogoFile, {
        cacheControl: "3600",
        contentType,
        upsert: false,
      });

    if (uploadError) {
      console.error("Group logo upload failed:", uploadError);
      throw new Error(`Could not upload the group logo: ${uploadError.message}`);
    }
  }

  const { error } = await supabase.rpc("create_group", {
    p_name: name,
    p_created_by: user.id,
    p_user_ids: [...new Set(params.user_ids)],
    p_add_memeber: params.addMemeber ?? false,
    p_description: params.description?.trim() || null,
    p_group_logo: groupLogoPath,
  });

  if (error) {
    console.error("Create group error:", error);
    if (groupLogoFile && groupLogoPath) {
      const { error: cleanupError } = await supabase.storage
        .from(GROUP_LOGO_BUCKET)
        .remove([groupLogoPath]);
      if (cleanupError) {
        console.error("Could not clean up the uploaded group logo:", cleanupError);
      }
    }
    throw new Error(error.message);
  }
}
