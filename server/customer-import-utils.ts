export interface CustomerImportRow {
  name: string;
  phone: string;
  email: string;
  customerCode: string;
  address: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  note: string;
}

export function validateCustomerProfile(input: unknown): CustomerImportRow {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new Error("El cliente no contiene datos válidos.");
  }
  const row = input as Record<string, unknown>;
  const text = (key: string, label: string) => {
    const value = row[key];
    if (value === undefined || value === null) return "";
    if (typeof value !== "string") throw new Error(`El campo ${label} debe ser texto.`);
    return value.trim();
  };
  const customer = {
    name: text("name", "nombre"),
    phone: text("phone", "teléfono"),
    email: text("email", "correo electrónico"),
    customerCode: text("customerCode", "código de cliente"),
    address: text("address", "domicilio"),
    city: text("city", "ciudad"),
    state: text("state", "estado"),
    postalCode: text("postalCode", "código postal"),
    country: text("country", "país"),
    note: text("note", "nota")
  };
  if (customer.name.length < 2 || customer.name.length > 80) {
    throw new Error("El nombre debe tener entre 2 y 80 caracteres.");
  }
  if (customer.phone.length > 40) {
    throw new Error("El teléfono no debe superar los 40 caracteres.");
  }
  if (customer.email.length > 120 || (customer.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email))) {
    throw new Error("El correo electrónico no es válido.");
  }
  if (customer.customerCode.length > 80) {
    throw new Error("El código de cliente no debe superar los 80 caracteres.");
  }
  if (customer.address.length > 200) {
    throw new Error("El domicilio no debe superar los 200 caracteres.");
  }
  if (customer.city.length > 80 || customer.state.length > 80 || customer.country.length > 80) {
    throw new Error("La ciudad, el estado y el país no deben superar los 80 caracteres.");
  }
  if (customer.postalCode.length > 20) {
    throw new Error("El código postal no debe superar los 20 caracteres.");
  }
  if (customer.note.length > 255) {
    throw new Error("La nota no debe superar los 255 caracteres.");
  }
  return customer;
}

export function validateCustomerImportRows(input: unknown): CustomerImportRow[] {
  if (!Array.isArray(input) || input.length === 0 || input.length > 1000) {
    throw new Error("La importación debe incluir entre 1 y 1,000 clientes.");
  }
  const phones = new Set<string>();
  const emails = new Set<string>();
  const customerCodes = new Set<string>();
  return input.map((value, index) => {
    let customer: CustomerImportRow;
    try {
      customer = validateCustomerProfile(value);
    } catch (error) {
      throw new Error(`La fila ${index + 2}: ${error instanceof Error ? error.message : "el cliente no es válido."}`);
    }
    const normalizedPhone = customer.phone.toLocaleLowerCase();
    const normalizedEmail = customer.email.toLocaleLowerCase();
    const normalizedCode = customer.customerCode.toLocaleLowerCase();
    if (
      (normalizedPhone && phones.has(normalizedPhone)) ||
      (normalizedEmail && emails.has(normalizedEmail)) ||
      (normalizedCode && customerCodes.has(normalizedCode))
    ) {
      throw new Error(`La fila ${index + 2}: el teléfono, correo o código de cliente está repetido en el archivo.`);
    }
    if (normalizedPhone) phones.add(normalizedPhone);
    if (normalizedEmail) emails.add(normalizedEmail);
    if (normalizedCode) customerCodes.add(normalizedCode);
    return customer;
  });
}
