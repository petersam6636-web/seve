import { supabase } from "@/lib/supabase";
import { TABLES } from "@/tableNames";

export interface BlockMemebersParams {
  userId: string;
  memberIds: string[];
}

export interface ManageGroupsParams {
  userId: string;
  groupIds: string[];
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

  const { data, error } = await supabase
    .from(TABLES.PROFILES)
    .update({ deleted: true })
    .eq("block", true)
    .eq("deleted", false)
    .in("user_id", ids)
    .select("user_id");

  if (error) {
    console.error("Could not permanently delete blocked members:", error);
    throw new Error(error.message);
  }

  const updatedMemberIds = new Set(
    (data ?? []).map(({ user_id }) => user_id.toLowerCase())
  );
  const missingIds = ids.filter((id) => !updatedMemberIds.has(id));
  if (missingIds.length > 0) {
    throw new Error(
      "Some selected member links could not be marked for permanent deletion."
    );
  }
}

export async function restoreMembers({
  userId,
  memberIds,
}: BlockMemebersParams): Promise<void> {
  const ids = getMemberIds(userId, memberIds);
  if (ids.length === 0) return;

  await assertAuthenticatedUser(userId);

  const { data: restoredLinks, error: linksError } = await supabase
    .from(TABLES.LINKS)
    .update({ block: false, deleted: false })
    .eq("user_id", userId)
    .in("link_user_id", ids)
    .select("link_user_id");

  if (linksError) {
    console.error("Could not restore member links:", linksError);
    throw new Error(linksError.message);
  }

  const restoredLinkIds = new Set(
    (restoredLinks ?? []).map(({ link_user_id }) => link_user_id.toLowerCase())
  );
  if (ids.some((id) => !restoredLinkIds.has(id))) {
    throw new Error("Some selected member links could not be restored.");
  }

  const { data: restoredProfiles, error: profilesError } = await supabase
    .from(TABLES.PROFILES)
    .update({ block: false, deleted: false })
    .in("user_id", ids)
    .select("user_id");

  if (profilesError) {
    console.error("Could not restore member profiles:", profilesError);
    throw new Error(profilesError.message);
  }

  const restoredProfileIds = new Set(
    (restoredProfiles ?? []).map(({ user_id }) => user_id.toLowerCase())
  );
  if (ids.some((id) => !restoredProfileIds.has(id))) {
    throw new Error("Some selected member profiles could not be restored.");
  }
}

async function updateGroupMembershipStatus(
  { userId, groupIds }: ManageGroupsParams,
  status: "block" | "delete"
): Promise<void> {
  if (!userId) {
    throw new Error("Login user ID is required.");
  }
  if (!Array.isArray(groupIds)) {
    throw new Error("Group IDs must be provided as a list.");
  }

  const ids = [...new Set(groupIds.map((id) => id.trim().toLowerCase()))];
  if (ids.some((id) => !userIdPattern.test(id))) {
    throw new Error("One or more selected group IDs are invalid.");
  }
  if (ids.length === 0) return;

  await assertAuthenticatedUser(userId);

  const update = status === "block" ? { block: true } : { deleted: true };
  const { data, error } = await supabase
    .from(TABLES.USER_GROUPS)
    .update(update)
    .eq("user_id", userId)
    .eq("block", false)
    .eq("deleted", false)
    .in("group_id", ids)
    .select("group_id");

  if (error) {
    console.error(`Could not ${status} selected groups:`, error);
    throw new Error(error.message);
  }

  const updatedGroupIds = new Set(
    (data ?? []).map(({ group_id }) => group_id.toLowerCase())
  );
  if (ids.some((id) => !updatedGroupIds.has(id))) {
    throw new Error(
      `Some selected groups could not be ${status === "block" ? "blocked" : "deleted"}.`
    );
  }
}

export async function blockGroups(
  params: ManageGroupsParams
): Promise<void> {
  await updateGroupMembershipStatus(params, "block");
}

export async function deleteGroups(
  params: ManageGroupsParams
): Promise<void> {
  await updateGroupMembershipStatus(params, "delete");
}

export async function restoreGroups({
  userId,
  groupIds,
}: ManageGroupsParams): Promise<void> {
  if (!userId) {
    throw new Error("Login user ID is required.");
  }
  if (!Array.isArray(groupIds)) {
    throw new Error("Group IDs must be provided as a list.");
  }

  const ids = [...new Set(groupIds.map((id) => id.trim().toLowerCase()))];
  if (ids.some((id) => !userIdPattern.test(id))) {
    throw new Error("One or more selected group IDs are invalid.");
  }
  if (ids.length === 0) return;

  await assertAuthenticatedUser(userId);

  const { data, error } = await supabase
    .from(TABLES.USER_GROUPS)
    .update({ block: false, deleted: false })
    .eq("user_id", userId)
    .eq("block", true)
    .eq("deleted", false)
    .in("group_id", ids)
    .select("group_id");

  if (error) {
    console.error("Could not restore blocked groups:", error);
    throw new Error(error.message);
  }

  const restoredGroupIds = new Set(
    (data ?? []).map(({ group_id }) => group_id.toLowerCase())
  );
  if (ids.some((id) => !restoredGroupIds.has(id))) {
    throw new Error("Some blocked groups could not be restored.");
  }
}
