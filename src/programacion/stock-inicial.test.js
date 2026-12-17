import { test } from "node:test";
import assert from "node:assert/strict";
import { crearRepositorioMemoria } from "./repositorio-memoria.js";
import { aplicarInventario, cargarStockInicial, leerInventario, migrarTallesRopa, ErrorInventario } from "./inventario.js";
import { MARCA_STOCK_INICIAL, MARCA_STOCK_ROPA, STOCK_INICIAL, STOCK_ROPA } from "./stock-inicial.js";
import { CATALOGO, PRODUCTOS, vistaInventario } from "./inventario.js";

test("el stock inicial se carga una sola vez y deja cada talle y color en su cantidad", async () => {
  const repo = crearRepositorioMemoria();
  assert.ok(await cargarStockInicial(repo, STOCK_INICIAL, { marca: MARCA_STOCK_INICIAL }));
  const inv = await leerInventario(repo);
  assert.equal(inv.stock["medias-beige-grande"], 17);
  assert.equal(inv.stock["gorra-negra"], 9);
  // Una venta baja el stock; reiniciar el servicio no vuelve a pisarlo
  await aplicarInventario(repo, { tipo: "venta", items: [{ producto: "medias", cantidad: 2, medias: "negro", talle: "super" }] });
  assert.equal(await cargarStockInicial(repo, STOCK_INICIAL, { marca: MARCA_STOCK_INICIAL }), null);
  assert.equal((await leerInventario(repo)).stock["medias-negro-super"], 28);
});

test("las medias piden color y talle, y el talle súper acepta tilde", async () => {
  const repo = crearRepositorioMemoria();
  await cargarStockInicial(repo, STOCK_INICIAL, { marca: MARCA_STOCK_INICIAL });
  await assert.rejects(aplicarInventario(repo, { tipo: "venta", items: [{ producto: "medias", cantidad: 1, medias: "negro" }] }), ErrorInventario);
  await assert.rejects(aplicarInventario(repo, { tipo: "venta", items: [{ producto: "medias", cantidad: 1, talle: "grande" }] }), ErrorInventario);
  await aplicarInventario(repo, { tipo: "venta", items: [{ producto: "pledge", cantidad: 1, gorra: "beige", medias: "hueso", talle: "Súper" }] });
  const { stock } = await leerInventario(repo);
  assert.equal(stock["medias-hueso-super"], 17);
  assert.equal(stock["gorra-beige"], 8);
});

test("la ropa se carga con las unidades que llegaron y sin pisar el stock del Drop 00", async () => {
  const repo = crearRepositorioMemoria();
  await cargarStockInicial(repo, STOCK_INICIAL, { marca: MARCA_STOCK_INICIAL });
  assert.ok(await cargarStockInicial(repo, STOCK_ROPA, { marca: MARCA_STOCK_ROPA, titulo: "Llegó la ropa" }));
  const { stock } = await leerInventario(repo);
  const suma = (prefijo) => Object.entries(stock).filter(([sku]) => sku.startsWith(prefijo)).reduce((a, [, n]) => a + n, 0);
  assert.equal(suma("remera-washed-"), 20);
  assert.equal(suma("remera-beige-"), 20);
  assert.equal(suma("bermuda-negra-"), 20);
  assert.equal(suma("bermuda-crema-"), 20);
  assert.equal(suma("bermuda-beige-"), 0);
  assert.equal(suma("bermuda-gris-topo-"), 0);
  assert.equal(suma("musculosa-gris-topo-"), 20);
  assert.equal(suma("musculosa-negra-"), 20);
  assert.deepEqual([stock["remera-washed-m"], stock["remera-washed-l"], stock["remera-washed-xl"], stock["remera-washed-xxl"]], [3, 7, 7, 3]);
  assert.deepEqual([stock["bermuda-crema-m"], stock["bermuda-crema-l"], stock["bermuda-crema-xl"], stock["bermuda-crema-xxl"]], [3, 7, 7, 3]);
  assert.equal(stock["gorra-negra"], 9);
  assert.equal(Object.keys(STOCK_ROPA).length, 24);
  // Se carga una sola vez
  assert.equal(await cargarStockInicial(repo, STOCK_ROPA, { marca: MARCA_STOCK_ROPA }), null);
});

test("la ropa no está en la tienda hasta que se anuncie: no aparece en el catálogo que ve la web", async () => {
  const repo = crearRepositorioMemoria();
  await cargarStockInicial(repo, STOCK_ROPA, { marca: MARCA_STOCK_ROPA });
  const vista = vistaInventario(await leerInventario(repo));
  assert.deepEqual(Object.keys(vista.catalogo), Object.keys(CATALOGO).filter((k) => !CATALOGO[k].ropa)); // el juego no la ofrece en la Caja hasta que la web la venda
  for (const c of Object.values(vista.catalogo)) assert.ok(c.pide.every((g) => !["remera", "bermuda", "musculosa"].includes(g)));
  assert.ok(Object.values(PRODUCTOS).some((p) => p.grupo === "remera"));
});

test("la migración de talles sube cada talle de la ropa un lugar, una sola vez, y no toca lo demás", async () => {
  const repo = crearRepositorioMemoria();
  // Estado como quedó en producción: talles viejos (S/M/L/XL) con el stock inicial y una venta
  await repo.guardarEstado("inventario", {
    stock: { "remera-washed-s": 3, "remera-washed-m": 7, "remera-washed-l": 7, "remera-washed-xl": 3, "bermuda-negra-m": 5, "gorra-negra": 9, "medias-negro-grande": 30 },
    ventas: { v1: { en: "2026-12-10T12:00:00.000Z", fecha: "2026-12-10", origen: "web", nota: "", importe: 24900, anulada: false, items: [{ producto: "remera", cantidad: 1, precio: 24900, colores: { remera: "remera-washed-m" }, descuenta: { "remera-washed-m": 1, "gorra-negra": 1 } }] } },
    movimientos: [],
  });
  await repo.guardarEstado(MARCA_STOCK_ROPA, { en: "2026-12-07T00:00:00.000Z" });
  assert.equal(await migrarTallesRopa(repo), true);
  const crudo = await repo.leerEstado("inventario");
  assert.deepEqual([crudo.stock["remera-washed-m"], crudo.stock["remera-washed-l"], crudo.stock["remera-washed-xl"], crudo.stock["remera-washed-xxl"]], [3, 7, 7, 3]);
  assert.equal(crudo.stock["remera-washed-s"], undefined);
  assert.equal(crudo.stock["bermuda-negra-l"], 5);
  assert.equal(crudo.stock["gorra-negra"], 9);
  assert.equal(crudo.stock["medias-negro-grande"], 30);
  assert.deepEqual(crudo.ventas.v1.items[0].descuenta, { "remera-washed-l": 1, "gorra-negra": 1 });
  assert.ok(crudo.movimientos.at(-1).texto.includes("Talles de la ropa corregidos"));
  const inv = await leerInventario(repo);
  assert.equal(inv.stock["remera-washed-xxl"], 3);
  // Una segunda vez no hace nada (si no, correría los talles otro lugar)
  assert.equal(await migrarTallesRopa(repo), false);
  assert.equal((await repo.leerEstado("inventario")).stock["remera-washed-xxl"], 3);
});

test("en una base nueva la migración no cambia nada y el stock de ropa se carga con los talles reales", async () => {
  const repo = crearRepositorioMemoria();
  assert.equal(await migrarTallesRopa(repo), false);
  assert.ok(await cargarStockInicial(repo, STOCK_ROPA, { marca: MARCA_STOCK_ROPA }));
  assert.equal(await migrarTallesRopa(repo), false);
  const { stock } = await leerInventario(repo);
  assert.equal(stock["remera-washed-xxl"], 3);
  assert.equal(stock["remera-washed-s"], undefined);
});
