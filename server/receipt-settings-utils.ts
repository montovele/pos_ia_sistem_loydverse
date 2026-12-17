export type ReceiptSettingsInput = {
  storeId: number;
  header: string;
  footer: string;
  showCustomer: boolean;
  showNotes: boolean;
  showQr: boolean;
  language: "es" | "en";
};

export function validateReceiptSettingsInput(value: unknown):
  | { ok:true; value:ReceiptSettingsInput }
  | { ok:false; error:string } {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok:false, error:"La configuración del recibo no es válida." };
  }
  const input = value as Record<string, unknown>;
  if (!Number.isSafeInteger(input.storeId) || Number(input.storeId) <= 0) {
    return { ok:false, error:"La sucursal seleccionada no es válida." };
  }
  if (typeof input.header !== "string" || typeof input.footer !== "string" ||
      input.header.length > 500 || input.footer.length > 500) {
    return { ok:false, error:"La cabecera y el pie deben tener como máximo 500 caracteres." };
  }
  if (typeof input.showCustomer !== "boolean" ||
      typeof input.showNotes !== "boolean" ||
      typeof input.showQr !== "boolean" ||
      (input.language !== "es" && input.language !== "en")) {
    return { ok:false, error:"La configuración del recibo no es válida." };
  }
  return {
    ok:true,
    value:{
      storeId:Number(input.storeId),
      header:input.header.trim(),
      footer:input.footer.trim(),
      showCustomer:input.showCustomer,
      showNotes:input.showNotes,
      showQr:input.showQr,
      language:input.language
    }
  };
}
