import type {
  ConversationGroup,
  GetMembersResult,
  Member,
} from "@/types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isMember(value: unknown): value is Member {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.user_id === "string" &&
    (typeof value.email === "string" || value.email === null) &&
    (typeof value.full_name === "string" || value.full_name === null) &&
    (value.profile_image === undefined ||
      typeof value.profile_image === "string" ||
      value.profile_image === null) &&
    (value.phone_number === undefined ||
      typeof value.phone_number === "string" ||
      value.phone_number === null) &&
    (value.block === undefined || typeof value.block === "boolean") &&
    (value.deleted === undefined || typeof value.deleted === "boolean")
  );
}

function isConversationGroup(value: unknown): value is ConversationGroup {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.created_by === "string" &&
    (value.description === undefined ||
      typeof value.description === "string" ||
      value.description === null) &&
    (value.group_logo === undefined ||
      typeof value.group_logo === "string" ||
      value.group_logo === null) &&
    (value.created_at === undefined || typeof value.created_at === "string") &&
    (value.block === undefined || typeof value.block === "boolean") &&
    (value.deleted === undefined || typeof value.deleted === "boolean")
  );
}

function describeShape(value: unknown): string {
  if (Array.isArray(value)) return `an array with ${value.length} item(s)`;
  if (isRecord(value)) {
    return `an object with keys: ${Object.keys(value).join(", ") || "(none)"}`;
  }
  if (value === null) return "null";
  return typeof value;
}

export function parseGetMembersResult(value: unknown): GetMembersResult {
  let response = value;
  if (Array.isArray(response)) {
    if (response.length === 0) return { members: [], groups: [] };
    if (response.length === 1) response = response[0];
  }

  if (!isRecord(response)) {
    throw new Error(
      `The getMembers RPC returned ${describeShape(response)}; expected an object with members and groups arrays.`
    );
  }

  if (!Array.isArray(response.members) || !Array.isArray(response.groups)) {
    throw new Error(
      `The getMembers RPC returned an invalid response (${describeShape(response)}); expected members and groups arrays.`
    );
  }

  const invalidMemberIndex = response.members.findIndex(
    (member) => !isMember(member)
  );
  if (invalidMemberIndex !== -1) {
    throw new Error(
      `The getMembers RPC returned invalid member data at members[${invalidMemberIndex}] (${describeShape(response.members[invalidMemberIndex])}).`
    );
  }

  const invalidGroupIndex = response.groups.findIndex(
    (group) => !isConversationGroup(group)
  );
  if (invalidGroupIndex !== -1) {
    throw new Error(
      `The getMembers RPC returned invalid group data at groups[${invalidGroupIndex}] (${describeShape(response.groups[invalidGroupIndex])}).`
    );
  }

  const members = response.members.filter(isMember).map((member) => ({
    ...member,
    block: member.block === true,
    deleted: member.deleted === true,
  }));
  const groups = response.groups.filter(isConversationGroup).map((group) => ({
    ...group,
    block: group.block === true,
    deleted: group.deleted === true,
  }));
  return {
    members,
    groups,
  };
}