// El mensaje que sale por WhatsApp tiene que reflejar el carrito tal cual: productos, opciones, total y entrega.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { negocio } from "../../web/src/negocio.js";
import { MENSAJE_CONSULTA, descripcionOpciones, mensajePedido, precioConDescuento, totalProductos } from "../../web/src/pedido-whatsapp.js";

const lineas = [
  { nombre: "Gorra", precio: 27900, cantidad: 1, gorra: "negra" },
  { nombre: "Medias (par)", precio: 8900, cantidad: 2, medias: "hueso", talle: "super" },
];

describe("pedido por WhatsApp", () => {
  test("describe colores y talle", () => {
    assert.equal(descripcionOpciones(lineas[0]), " (gorra negra)");
    assert.equal(descripcionOpciones(lineas[1]), " (medias hueso, talle súper)");
    assert.equal(descripcionOpciones({ nombre: "X" }), "");
  });

  test("calcula el total con y sin descuento", () => {
    assert.equal(totalProductos(lineas), 27900 + 2 * 8900);
    assert.equal(precioConDescuento(8900, 10), 8010);
    assert.equal(totalProductos(lineas, 10), 25110 + 2 * 8010);
  });

  test("arma el mensaje con retiro y nombre", () => {
    const m = mensajePedido({ lineas, nombre: " Ana " });
    assert.match(m, /• 1 × Gorra \(gorra negra\)/);
    assert.match(m, /• 2 × Medias \(par\) \(medias hueso, talle súper\)/);
    assert.match(m, /Total estimado: \$45\.700/);
    assert.match(m, /retiro en persona \(Olivos\)/);
    assert.match(m, /Nombre: Ana/);
    assert.match(m, /¿Me confirmás stock y cómo pago\?/);
  });

  test("menciona el código solo si hay descuento aplicado y marca el envío", () => {
    const con = mensajePedido({ lineas, descuento: 10, codigo: "VOW-ABC123", entrega: "envio" });
    assert.match(con, /con el código VOW-ABC123, 10% de descuento/);
    assert.match(con, /envío a domicilio/);
    assert.doesNotMatch(con, /Nombre:/);
    const sin = mensajePedido({ lineas, descuento: 0, codigo: "VOW-ABC123" });
    assert.doesNotMatch(sin, /código/);
  });

  test("el botón fijo del HTML apunta al número oficial con el mensaje de consulta", () => {
    const html = readFileSync(new URL("../../web/index.html", import.meta.url), "utf8");
    const href = html.match(/<a href="([^"]+)" id="wa-flotante"/)?.[1];
    assert.ok(href, "falta el botón fijo de WhatsApp");
    assert.equal(href, `https://wa.me/${negocio.whatsapp.numero}?text=${encodeURIComponent(MENSAJE_CONSULTA)}`);
  });
});

test("el mensaje describe la ropa con color y talle de cada prenda", () => {
  const linea = { nombre: "Pack Creed", precio: 89900, cantidad: 1, remera: "washed", talle_remera: "m", bermuda: "gris-topo", talle_bermuda: "xl", gorra: "negra" };
  assert.match(descripcionOpciones(linea), /remera washed M/);
  assert.match(descripcionOpciones(linea), /bermuda gris topo XL/);
  assert.match(mensajePedido({ lineas: [linea] }), /Pack Creed \(.*remera washed M.*\)/);
});
