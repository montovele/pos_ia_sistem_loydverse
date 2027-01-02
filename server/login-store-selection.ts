export function shouldRequireLoginStoreSelection(
  isSuperadmin: boolean,
  requestedStoreId: number | null,
  accessibleStoreCount: number
) {
  return !isSuperadmin && requestedStoreId === null && accessibleStoreCount > 1;
}
