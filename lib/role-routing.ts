export function getRoleDestination(role: string | null | undefined) {
  const normalizedRole = role?.trim().toLowerCase();
  if (normalizedRole === "admin") return "/admin";
  if (normalizedRole === "user") {
    return "/user";
  }
  if (!normalizedRole || normalizedRole === "customer") return "/";
  return null;
}

export function getRoleDestinationWithUserId(
  role: string | null | undefined,
  userId: string
) {
  const destination = getRoleDestination(role);
  if (!destination || destination === "/") return destination;
  return `${destination}?id=${encodeURIComponent(userId)}`;
}
