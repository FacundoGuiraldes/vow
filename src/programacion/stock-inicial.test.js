import { test } from "node:test";
import assert from "node:assert/strict";
import { crearRepositorioMemoria } from "./repositorio-memoria.js";
import { aplicarInventario, cargarStockInicial, leerInventario, ErrorInventario } from "./inventario.js";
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
  assert.deepEqual([stock["remera-washed-s"], stock["remera-washed-m"], stock["remera-washed-l"], stock["remera-washed-xl"]], [3, 7, 7, 3]);
  assert.deepEqual([stock["bermuda-crema-s"], stock["bermuda-crema-m"], stock["bermuda-crema-l"], stock["bermuda-crema-xl"]], [3, 7, 7, 3]);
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
