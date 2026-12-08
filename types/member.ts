export interface UserGroupMembership {
  group_id: string;
  user_id: string;
}

export interface AddGroupMembersParams {
  group_id: string;
  user_ids: string[];
}
