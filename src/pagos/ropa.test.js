// Ropa y packs: precios (la remera washed suma $5.000), talles por prenda y el interruptor VENTA_ROPA de la tienda web.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { CATALOGO, ErrorInventario, lineaDeVenta } from "../programacion/inventario.js";
import { crearRepositorioMemoria } from "../programacion/repositorio-memoria.js";
import { cargarStockInicial } from "../programacion/inventario.js";
import { MARCA_STOCK_ROPA, STOCK_ROPA } from "../programacion/stock-inicial.js";
import { ErrorPedido, crearPedido } from "./pedidos.js";
import { disponibilidadDe } from "./disponibilidad.js";

const COMPRADOR = { nombre: "Ana Pérez", email: "ana@mail.com", telefono: "11 5555-1234" };
const base = { urlPublica: "https://api.vow.test", urlLanding: "https://vow.test" };
const mp = { crearPreferencia: async (p) => ({ init_point: `https://mp.test/${p.external_reference}` }) };

describe("precios", () => {
  test("cada prenda y cada pack tiene el precio acordado, con remera beige y con remera washed", () => {
    const precio = (item) => lineaDeVenta(item).precio;
    const esperado = { remera: [24900, 29900], bond: [64900, 69900], sworn: [47900, 52900], creed: [84900, 89900], covenant: [99900, 104900] };
    const resto = { talle_remera: "m", bermuda: "negra", talle_bermuda: "l", gorra: "negra", medias: "negro", talle: "grande", shaker: "negro" };
    for (const [producto, [beige, washed]] of Object.entries(esperado)) {
      assert.equal(precio({ producto, remera: "beige", color: "beige", ...resto }), beige, `${producto} con remera beige`);
      assert.equal(precio({ producto, remera: "washed", color: "washed", ...resto }), washed, `${producto} con remera washed`);
    }
    assert.equal(precio({ producto: "bermuda", color: "crema", talle: "xl" }), 44900);
    assert.equal(precio({ producto: "musculosa", color: "gris-topo", talle: "m" }), 24900);
    assert.equal(precio({ producto: "pact", musculosa: "negra", talle_musculosa: "m", bermuda: "negra", talle_bermuda: "m", shaker: "claro" }), 72900);
    assert.equal(precio({ producto: "rite", musculosa: "negra", talle_musculosa: "m", shaker: "claro", medias: "hueso", talle: "super" }), 39900);
  });

  test("ningún pack cuesta más que comprar sus productos sueltos", () => {
    for (const [id, def] of Object.entries(CATALOGO)) {
      if (def.usa.length < 2) continue;
      const sueltos = def.usa.reduce((a, [g]) => a + ({ gorra: 27900, shaker: 11900, medias: 8900, remera: 24900, bermuda: 44900, musculosa: 24900 }[g]), 0);
      assert.ok(def.precio <= sueltos, `${id}: ${def.precio} contra ${sueltos} sueltos`);
    }
  });
});

describe("talle y color de la ropa", () => {
  test("una prenda suelta acepta color y talle; un pack pide el talle de cada prenda", () => {
    const l = lineaDeVenta({ producto: "bermuda", cantidad: 2, color: "Crema", talle: "XL" });
    assert.deepEqual(l.descuenta, { "bermuda-crema-xl": 2 });
    assert.throws(() => lineaDeVenta({ producto: "bond", remera: "beige", bermuda: "negra", talle_remera: "m" }), ErrorInventario);
    assert.throws(() => lineaDeVenta({ producto: "remera", color: "gris-topo", talle: "m" }), ErrorInventario);
    assert.throws(() => lineaDeVenta({ producto: "remera", color: "beige", talle: "s" }), ErrorInventario); // el S no existe: los talles son M, L, XL y XXL
    assert.equal(lineaDeVenta({ producto: "remera", color: "beige", talle: "xxl" }).descuenta["remera-beige-xxl"], 1);
    const covenant = lineaDeVenta({ producto: "covenant", remera: "beige", talle_remera: "m", bermuda: "negra", talle_bermuda: "l", gorra: "beige", medias: "hueso", talle: "super", shaker: "claro" });
    assert.deepEqual(Object.keys(covenant.descuenta).sort(), ["bermuda-negra-l", "gorra-beige", "medias-hueso-super", "remera-beige-m", "shaker-claro"]);
  });
});

describe("la tienda web", () => {
  const stock = { "remera-washed-m": 7, "bermuda-crema-l": 7, "gorra-negra": 9, "bermuda-negra-xl": 3 };
  const completo = Object.fromEntries(Object.keys(STOCK_ROPA).map((s) => [s, STOCK_ROPA[s]]));

  test("sin VENTA_ROPA no ofrece ropa ni packs de ropa; con VENTA_ROPA sí, con talles y recargos", () => {
    const apagada = disponibilidadDe({ ...completo, "gorra-negra": 9 });
    assert.deepEqual(apagada.productos.map((p) => p.id), Object.keys(CATALOGO).filter((k) => !CATALOGO[k].ropa));
    assert.equal(apagada.colores.remera, undefined);
    const prendida = disponibilidadDe({ ...completo, "gorra-negra": 9 }, { ropa: true });
    assert.deepEqual(prendida.productos.map((p) => p.id), [...Object.keys(CATALOGO).filter((k) => CATALOGO[k].ropa), ...Object.keys(CATALOGO).filter((k) => !CATALOGO[k].ropa)]); // la ropa primero
    assert.equal(prendida.colores.remera.washed.m, true);
    assert.equal(prendida.colores.bermuda.crema.xl, true);
    assert.equal(prendida.productos.find((p) => p.id === "bond").recargo.remera.washed, 5000);
  });

  test("el servidor rechaza un pedido de ropa mientras está apagada, y lo acepta prendida", async () => {
    const repo = crearRepositorioMemoria();
    await cargarStockInicial(repo, { ...stock }, { marca: MARCA_STOCK_ROPA });
    const items = [{ producto: "bond", cantidad: 1, remera: "washed", talle_remera: "m", bermuda: "crema", talle_bermuda: "l" }];
    const pedir = (extra) => crearPedido({ repo, mp, ...base, ...extra, cuerpo: { items, comprador: COMPRADOR, entrega: { tipo: "retiro" } } });
    await assert.rejects(pedir({}), (e) => e instanceof ErrorPedido && e.estado === 409);
    const r = await pedir({ ventaRopa: true });
    assert.equal(r.importe, 69900);
  });
});
