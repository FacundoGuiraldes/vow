// Lo que la web puede ofrecer según el stock que queda: qué se puede sumar y cuánto como máximo. Sin cantidades exactas por encima del tope.
import { CATALOGO, COLORES_MEDIAS, GRUPOS_ROPA, PRENDAS, TALLES_MEDIAS, TALLES_ROPA } from "../programacion/inventario.js";

export const TOPE_POR_COMPRA = 5; // unidades de un mismo producto por línea del carrito
// Del stock de cada SKU se informa hasta acá: alcanza para cualquier línea (5 × lo más que usa un producto, 3 pares) y no revela cuánto hay por encima
const TOPE_INFORMADO = TOPE_POR_COMPRA * 3;

// stock: { sku: unidades } ya descontado lo que otros pedidos sin pagar tienen apartado
// ropa: false deja afuera la ropa y sus packs (la tienda web los ofrece recién con VENTA_ROPA=1)
export function disponibilidadDe(stock, { ropa = false } = {}) {
  const hay = (sku) => (stock[sku] ?? 0) > 0;
  const deGrupo = (grupo) => Object.entries(stock).filter(([sku]) => sku.startsWith(grupo)).reduce((a, [, c]) => a + c, 0);
  return {
    // Qué colores hay (sí o no) para cada cosa que pide color
    colores: { gorra: { negra: hay("gorra-negra"), beige: hay("gorra-beige") }, shaker: { negro: hay("shaker-negro"), claro: hay("shaker-claro") },
      medias: Object.fromEntries(COLORES_MEDIAS.map((c) => [c, Object.fromEntries(Object.keys(TALLES_MEDIAS).map((t) => [t, hay(`medias-${c}-${t}`)]))])),
      // Ropa: por color y talle, igual que las medias
      ...(ropa ? Object.fromEntries(GRUPOS_ROPA.map((g) => [g, Object.fromEntries(Object.keys(PRENDAS[g].colores).map((c) => [c, Object.fromEntries(TALLES_ROPA.map((t) => [t.toLowerCase(), hay(`${g}-${c}-${t.toLowerCase()}`)]))]))])) : {}) },
    // Unidades de cada SKU que la web puede usar (con tope): nunca deja pedir más (el servidor lo vuelve a revisar al pagar)
    maximos: Object.fromEntries(Object.entries(stock).map(([sku, n]) => [sku, Math.max(0, Math.min(TOPE_INFORMADO, n))])),
    // La ropa y sus packs van primero; después los accesorios (cada grupo conserva el orden del catálogo)
    productos: Object.entries(CATALOGO).filter(([, p]) => ropa || !p.ropa).sort(([, a], [, b]) => Number(Boolean(b.ropa)) - Number(Boolean(a.ropa))).map(([id, p]) => ({
      id, nombre: p.nombre, precio: p.precio,
      ...(p.recargo ? { recargo: p.recargo } : {}),
      pide: p.usa.map(([g]) => g),
      usa: p.usa, // [grupo, unidades por cada uno]
      disponible: p.usa.every(([grupo, n]) => deGrupo(grupo) >= n),
    })),
  };
}
