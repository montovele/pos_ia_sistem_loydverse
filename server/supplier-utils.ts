export interface SupplierInput {
  name: string;
  contact: string;
  phone: string;
  email: string;
  website: string;
  address: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
  notes: string;
}

export type SupplierInputValidation =
  | { ok: true; value: SupplierInput }
  | { ok: false; error: string };

export function mergeSupplierInput(
  payload: Record<string, unknown>,
  validated: SupplierInput,
  current: SupplierInput
): SupplierInput {
  const preserve = (field: keyof SupplierInput) =>
    payload[field] === undefined ? current[field] : validated[field];
  const addressLine1 = payload.addressLine1 === undefined
    ? payload.address === undefined ? current.addressLine1 : validated.address
    : validated.addressLine1;
  const address = payload.address === undefined
    ? payload.addressLine1 === undefined ? current.address : validated.addressLine1
    : validated.address;

  return {
    name: validated.name,
    contact: preserve("contact"),
    phone: preserve("phone"),
    email: preserve("email"),
    website: preserve("website"),
    address,
    addressLine1,
    addressLine2: preserve("addressLine2"),
    city: preserve("city"),
    region: preserve("region"),
    postalCode: preserve("postalCode"),
    country: preserve("country"),
    notes: preserve("notes")
  };
}

function optionalText(value: unknown, label: string, maxLength: number):
  | { ok: true; value: string }
  | { ok: false; error: string } {
  if (value === undefined || value === null) return { ok: true, value: "" };
  if (typeof value !== "string" || value.length > maxLength) {
    return { ok: false, error: `${label} debe ser texto de hasta ${maxLength} caracteres.` };
  }
  return { ok: true, value: value.trim() };
}

export function validateSupplierInput(payload: unknown): SupplierInputValidation {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, error: "Los datos del proveedor no son válidos." };
  }
  const input = payload as Record<string, unknown>;
  const name = optionalText(input.name, "El nombre", 100);
  if (!name.ok || name.value.length < 2) {
    return { ok: false, error: "El nombre del proveedor debe tener entre 2 y 100 caracteres." };
  }
  const contact = optionalText(input.contact, "El contacto", 120);
  if (!contact.ok) return contact;
  const phone = optionalText(input.phone, "El teléfono", 40);
  if (!phone.ok) return phone;
  const email = optionalText(input.email, "El correo electrónico", 120);
  if (!email.ok) return email;
  if (email.value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value)) {
    return { ok: false, error: "El correo electrónico del proveedor no es válido." };
  }
  const website = optionalText(input.website, "El sitio web", 200);
  if (!website.ok) return website;
  const addressLine1 = optionalText(input.addressLine1, "La dirección 1", 200);
  if (!addressLine1.ok) return addressLine1;
  const addressLine2 = optionalText(input.addressLine2, "La dirección 2", 200);
  if (!addressLine2.ok) return addressLine2;
  const city = optionalText(input.city, "La ciudad", 100);
  if (!city.ok) return city;
  const region = optionalText(input.region, "La región", 100);
  if (!region.ok) return region;
  const postalCode = optionalText(input.postalCode, "El código postal", 20);
  if (!postalCode.ok) return postalCode;
  const country = optionalText(input.country, "El país", 100);
  if (!country.ok) return country;
  const notes = optionalText(input.notes, "Las notas", 500);
  if (!notes.ok) return notes;
  const legacyAddress = optionalText(input.address, "El domicilio", 200);
  if (!legacyAddress.ok) return legacyAddress;

  return {
    ok: true,
    value: {
      name: name.value,
      contact: contact.value,
      phone: phone.value,
      email: email.value,
      website: website.value,
      address: input.address === undefined ? addressLine1.value : legacyAddress.value,
      addressLine1: addressLine1.value,
      addressLine2: addressLine2.value,
      city: city.value,
      region: region.value,
      postalCode: postalCode.value,
      country: country.value,
      notes: notes.value
    }
  };
}
