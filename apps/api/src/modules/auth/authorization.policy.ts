export function hasRequiredPermissions(
  grantedPermissions: readonly string[],
  requiredPermissions: readonly string[]
): boolean {
  return requiredPermissions.every((permission) => grantedPermissions.includes(permission));
}
