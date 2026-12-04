// Stock real del Drop 00 contado por Facundo (24/11/2026). Se carga una sola vez al arrancar el servicio; después el stock lo mueven la Caja, el Almacén y las ventas.
// Si hay que volver a cargarlo, se cambia la marca (por ejemplo "stock_inicial_drop00_v2").
export const MARCA_STOCK_INICIAL = "stock_inicial_drop00_v1";
export const STOCK_INICIAL = {
  "gorra-negra": 9,
  "gorra-beige": 9,
  "shaker-negro": 10,
  "shaker-claro": 10, // los shakers transparentes
  "medias-negro-grande": 30,
  "medias-negro-super": 30,
  "medias-hueso-grande": 18,
  "medias-hueso-super": 18,
  "medias-beige-grande": 17, // 18 menos un par que se queda Facundo
  "medias-beige-super": 18,
};

// Ropa que llegó en diciembre de 2026 (se anuncia el 7 u 8/12). Se carga una sola vez, aparte del Drop 00, y todavía no está en la tienda (no figura en CATALOGO).
// Cada línea de 20 u. se reparte 3 S / 7 M / 7 L / 3 XL; las dos bermudas de 10 u. (beige y gris topo), 2 S / 3 M / 3 L / 2 XL.
export const MARCA_STOCK_ROPA = "stock_ropa_dic2026_v1";
const reparto = (s, m, l, xl) => ({ s, m, l, xl });
const LINEAS_ROPA = {
  "remera-washed": reparto(3, 7, 7, 3),
  "remera-beige": reparto(3, 7, 7, 3),
  "bermuda-negra": reparto(3, 7, 7, 3),
  "bermuda-beige": reparto(2, 3, 3, 2),
  "bermuda-gris-topo": reparto(2, 3, 3, 2),
  "musculosa-gris-topo": reparto(3, 7, 7, 3),
  "musculosa-negra": reparto(3, 7, 7, 3),
};
export const STOCK_ROPA = Object.fromEntries(Object.entries(LINEAS_ROPA).flatMap(([linea, talles]) => Object.entries(talles).map(([t, n]) => [`${linea}-${t}`, n])));
