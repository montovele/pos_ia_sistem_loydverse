export function defaultLoginStoreId(stores: readonly { id: number; name: string }[]): number | null {
  const matrixStore = stores.find((store) =>
    store.name.trim().toLocaleLowerCase("es-MX").includes("matriz")
  );
  return matrixStore?.id ?? stores[0]?.id ?? null;
}
