import { createSupabaseServerClient } from "@/lib/supabase-server";
import { parseGetMembersResult } from "@/lib/parseGetMembersResult";
import type { GetMembersResult } from "@/types";

const GROUP_LOGO_BUCKET = "attachments";
const SIGNED_URL_TTL_SECONDS = 60 * 60;

function getRpcErrorMessage(error: {
  message: string;
  details?: string;
  hint?: string;
  code?: string;
}): string {
  return [
    error.message,
    error.details,
    error.hint,
    error.code ? `Code: ${error.code}` : undefined,
  ]
    .filter((part): part is string => Boolean(part))
    .join(" ");
}

export async function getMembers(userId: string): Promise<GetMembersResult> {
  if (!userId) throw new Error("User ID is required.");

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("getMembers", {
    p_user_id: userId,
  });

  if (error) {
    console.error("Get members error:", error);
    throw new Error(getRpcErrorMessage(error));
  }

  if (data === null) {
    return { members: [], groups: [] };
  }

  const result = parseGetMembersResult(data);
  const members = await Promise.all(
    result.members.map(async (member) => {
      const path = member.profile_image;
      if (!path || /^https?:\/\//i.test(path)) return member;

      const { data: signedUrl, error: signedUrlError } = await supabase.storage
        .from(GROUP_LOGO_BUCKET)
        .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);

      if (signedUrlError) {
        console.error("Could not create a member profile image URL:", signedUrlError);
        throw new Error(
          `Could not load the profile image for "${member.full_name || member.email || "Member"}": ${signedUrlError.message}`
        );
      }

      return { ...member, profile_image: signedUrl.signedUrl };
    })
  );
  const groups = await Promise.all(
    result.groups.map(async (group) => {
      const path = group.group_logo;
      if (!path || /^https?:\/\//i.test(path)) return group;

      const { data: signedUrl, error: signedUrlError } = await supabase.storage
        .from(GROUP_LOGO_BUCKET)
        .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);

      if (signedUrlError) {
        console.error("Could not create a group logo URL:", signedUrlError);
        throw new Error(
          `Could not load the logo for "${group.name}": ${signedUrlError.message}`
        );
      }

      return { ...group, group_logo: signedUrl.signedUrl };
    })
  );

  return { ...result, members, groups };
}
