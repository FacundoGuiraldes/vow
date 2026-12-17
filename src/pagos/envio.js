// Envío gratis a Vicente López: se decide por código postal (los 4 números, con o sin letras del formato CPA: B1636, 1636ABC).
// Villa Adelina (1607) la quiso Facundo: es una zona compartida con San Isidro, así que el código postal solo no la separa del todo.
export const ENVIO_GRATIS_CP = new Set(["1636", "1638", "1602", "1604", "1637", "1605", "1603", "1606", "1607"]);
export const ZONAS_ENVIO_GRATIS = "todo Vicente López (Olivos, Vicente López, Florida, Florida Oeste, La Lucila, Munro, Villa Martelli, Carapachay y Villa Adelina)";

export const cpBase = (cp) => /\d{4}/.exec(String(cp ?? ""))?.[0] ?? "";
export const esEnvioGratis = (cp) => ENVIO_GRATIS_CP.has(cpBase(cp));

// Devuelve el cotizador que usa crearPedido. Fuera de la zona cobra costoFijo (si hay) y, si no, no hay envío.
export function crearCotizadorEnvio({ costoFijo = 0, crearError }) {
  return async ({ cp }) => {
    if (esEnvioGratis(cp)) return { costo: 0, servicio: "Envío gratis Vicente López" };
    if (Number.isInteger(costoFijo) && costoFijo > 0) return { costo: costoFijo, servicio: "Correo Argentino" };
    throw crearError(`Por ahora el envío es gratis en ${ZONAS_ENVIO_GRATIS}. Para otras zonas, escribinos por WhatsApp o elegí el retiro en Olivos.`);
  };
}
