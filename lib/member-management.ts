import { supabase } from "@/lib/supabase";

export interface BlockMemebersParams {
  userId: string;
  memberIds: string[];
}

const userIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getMemberIds(userId: string, memberIds: string[]): string[] {
  if (!userId) {
    throw new Error("Login user ID is required.");
  }
  if (!Array.isArray(memberIds)) {
    throw new Error("Member IDs must be provided as a list.");
  }

  const ids = [...new Set(memberIds.map((id) => id.trim().toLowerCase()))];
  if (ids.some((id) => !userIdPattern.test(id))) {
    throw new Error("One or more selected member IDs are invalid.");
  }
  if (ids.includes(userId.toLowerCase())) {
    throw new Error("You cannot manage your own member link.");
  }

  return ids;
}

async function assertAuthenticatedUser(userId: string): Promise<void> {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error) {
    console.error("Could not verify the current user:", error);
    throw new Error(error.message);
  }
  if (!user || user.id !== userId) {
    throw new Error("Your session is no longer valid. Please sign in again.");
  }
}

export async function blockMemebers({
  userId,
  memberIds,
}: BlockMemebersParams): Promise<void> {
  const ids = getMemberIds(userId, memberIds);
  if (ids.length === 0) return;

  await assertAuthenticatedUser(userId);

  const { error } = await supabase.rpc("blockMemebers", {
    p_user_id: userId,
    p_member_ids: ids,
  });

  if (error) {
    console.error("Block members error:", error);
    throw new Error(error.message);
  }
}

export async function permanentlyDeleteMembers({
  userId,
  memberIds,
}: BlockMemebersParams): Promise<void> {
  const ids = getMemberIds(userId, memberIds);
  if (ids.length === 0) return;

  await assertAuthenticatedUser(userId);

  const idList = `(${ids.join(",")})`;
  const { data, error } = await supabase
    .from("links")
    .update({ deleted: true })
    .eq("block", true)
    .eq("deleted", false)
    .or(
      `and(user_id.eq.${userId},link_user_id.in.${idList}),and(link_user_id.eq.${userId},user_id.in.${idList})`
    )
    .select("user_id, link_user_id");

  if (error) {
    console.error("Could not permanently delete blocked members:", error);
    throw new Error(error.message);
  }

  const updatedMemberIds = new Set(
    (data ?? []).map((link) =>
      (
        link.user_id.toLowerCase() === userId.toLowerCase()
          ? link.link_user_id
          : link.user_id
      ).toLowerCase()
    )
  );
  const missingIds = ids.filter((id) => !updatedMemberIds.has(id));
  if (missingIds.length > 0) {
    throw new Error(
      "Some selected member links could not be marked for permanent deletion."
    );
  }
}
