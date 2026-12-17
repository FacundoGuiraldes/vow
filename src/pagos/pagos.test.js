import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import express from "express";
import { firmaValida } from "./mercadopago.js";
import { armarMailComprador, confirmarPago, crearPedido, ErrorPedido, marcarDespachado, pedidosParaEnviar, RESERVA_MS, stockDisponible } from "./pedidos.js";
import { alCambiarElStock } from "../programacion/stock-eventos.js";
import { crearRutasVentas } from "./rutas.js";
import { aplicarInventario, leerInventario } from "../programacion/inventario.js";
import { crearRepositorioMemoria } from "../programacion/repositorio-memoria.js";

const SECRETO = "secreto-mp-de-prueba";
const firmar = (dataId, requestId, ts = "1700000000") => `ts=${ts},v1=${createHmac("sha256", SECRETO).update(`id:${dataId};request-id:${requestId};ts:${ts};`).digest("hex")}`;
const COMPRADOR = { nombre: "Ana Pérez", email: "ANA@mail.com", telefono: "11 5555-1234" };
const ENVIO = { tipo: "envio", cp: "1425", calle: "Salguero", numero: "100", localidad: "CABA", provincia: "Buenos Aires" };

async function armar(stock = { "gorra-negra": 5, "medias-negro-grande": 10, "shaker-claro": 3 }) {
  const repo = crearRepositorioMemoria();
  for (const [sku, cantidad] of Object.entries(stock)) await aplicarInventario(repo, { tipo: "entrada", sku, cantidad });
  const preferencias = [];
  const mp = { crearPreferencia: async (p) => { preferencias.push(p); return { init_point: `https://mp.test/pagar/${p.external_reference}` }; }, obtenerPago: async () => { throw new Error("no definido"); } };
  return { repo, mp, preferencias };
}
const base = { urlPublica: "https://api.vow.test", urlLanding: "https://vow.test" };

describe("firma de Mercado Pago", () => {
  test("acepta la firma correcta y rechaza el resto", () => {
    const firma = firmar("123", "req-1");
    assert.equal(firmaValida({ secreto: SECRETO, firma, requestId: "req-1", dataId: "123" }), true);
    assert.equal(firmaValida({ secreto: SECRETO, firma, requestId: "req-2", dataId: "123" }), false);
    assert.equal(firmaValida({ secreto: SECRETO, firma, requestId: "req-1", dataId: "124" }), false);
    assert.equal(firmaValida({ secreto: "otro", firma, requestId: "req-1", dataId: "123" }), false);
    assert.equal(firmaValida({ secreto: SECRETO, firma: "ts=1,v1=abc", requestId: "req-1", dataId: "123" }), false);
    assert.equal(firmaValida({ secreto: SECRETO, firma: undefined, requestId: "req-1", dataId: "123" }), false);
  });
});

describe("crearPedido", () => {
  test("calcula el total con los precios del sistema y suma el envío", async () => {
    const { repo, mp, preferencias } = await armar();
    const r = await crearPedido({ repo, mp, ...base, cotizarEnvio: async () => ({ costo: 5000, servicio: "Correo Argentino" }), cuerpo: { items: [{ producto: "pledge", cantidad: 1, medias: "negro", talle: "grande", gorra: "negra" }], comprador: COMPRADOR, entrega: ENVIO } });
    assert.equal(r.importe, 32900 + 5000);
    assert.match(r.link, /^https:\/\/mp\.test\/pagar\//);
    assert.deepEqual(preferencias[0].items.map((i) => i.unit_price), [32900, 5000]);
    assert.equal(preferencias[0].payer.email, "ana@mail.com");
    assert.equal(preferencias[0].external_reference, r.id);
    assert.equal((await leerInventario(repo)).stock["gorra-negra"], 5, "crear el pedido no descuenta stock");
  });

  test("el precio no se puede mandar desde el navegador", async () => {
    const { repo, mp } = await armar();
    await assert.rejects(crearPedido({ repo, mp, ...base, cuerpo: { items: [{ producto: "gorra", cantidad: 1, gorra: "negra", precio: 1 }], comprador: COMPRADOR, entrega: { tipo: "retiro" } } }), ErrorPedido);
  });

  test("rechaza lo que no alcanza, lo incompleto y el envío sin cotizador", async () => {
    const { repo, mp } = await armar();
    const pedir = (cuerpo, extra = {}) => crearPedido({ repo, mp, ...base, ...extra, cuerpo });
    await assert.rejects(pedir({ items: [{ producto: "gorra", cantidad: 9, gorra: "negra" }], comprador: COMPRADOR, entrega: { tipo: "retiro" } }), /stock suficiente/);
    await assert.rejects(pedir({ items: [], comprador: COMPRADOR, entrega: { tipo: "retiro" } }), /carrito está vacío/);
    await assert.rejects(pedir({ items: [{ producto: "medias", cantidad: 1, medias: "negro", talle: "grande" }], comprador: { ...COMPRADOR, email: "x" }, entrega: { tipo: "retiro" } }), /email/);
    await assert.rejects(pedir({ items: [{ producto: "medias", cantidad: 1, medias: "negro", talle: "grande" }], comprador: COMPRADOR, entrega: { ...ENVIO, cp: "abc" } }), /código postal/);
    await assert.rejects(pedir({ items: [{ producto: "medias", cantidad: 1, medias: "negro", talle: "grande" }], comprador: COMPRADOR, entrega: ENVIO }), /solo hay retiro/);
    await assert.rejects(pedir({ items: [{ producto: "gorra", cantidad: 1 }], comprador: COMPRADOR, entrega: { tipo: "retiro" } }), /color/);
    const r = await pedir({ items: [{ producto: "medias", cantidad: 2, medias: "negro", talle: "grande" }], comprador: COMPRADOR, entrega: { tipo: "retiro" } });
    assert.equal(r.importe, 17800);
  });
});

describe("confirmarPago", () => {
  const pagoDe = (r, extra = {}) => ({ id: 555, external_reference: r.id, status: "approved", currency_id: "ARS", transaction_amount: r.importe, ...extra });
  const pedirUno = async (repo, mp) => crearPedido({ repo, mp, ...base, cuerpo: { items: [{ producto: "kept", cantidad: 1, medias: "negro", talle: "grande", shaker: "claro" }], comprador: COMPRADOR, entrega: { tipo: "retiro" } } });

  test("un pago aprobado descuenta el stock una sola vez", async () => {
    const { repo, mp } = await armar();
    const r = await pedirUno(repo, mp);
    assert.equal(await confirmarPago({ repo, pago: pagoDe(r) }), "venta registrada");
    assert.equal(await confirmarPago({ repo, pago: pagoDe(r) }), "ya registrado");
    const inv = await leerInventario(repo);
    assert.equal(inv.stock["shaker-claro"], 2);
    assert.equal(inv.stock["medias-negro-grande"], 9);
    assert.match(Object.values(inv.ventas)[0].nota, /Mercado Pago 555/);
  });

  test("pagos pendientes, rechazados o de otro monto no descuentan", async () => {
    const { repo, mp } = await armar();
    const r = await pedirUno(repo, mp);
    assert.equal(await confirmarPago({ repo, pago: pagoDe(r, { status: "pending" }) }), "pago pending");
    assert.equal(await confirmarPago({ repo, pago: pagoDe(r, { status: "rejected" }) }), "pago rejected");
    assert.equal(await confirmarPago({ repo, pago: pagoDe(r, { status: "approved", transaction_amount: 1 }) }), "monto distinto");
    assert.equal(await confirmarPago({ repo, pago: pagoDe({ id: "no-existe", importe: 1 }) }), "pedido desconocido");
    assert.equal((await leerInventario(repo)).stock["shaker-claro"], 3);
    assert.ok((await repo.novedadesPendientes()).some((n) => /no coincide/.test(n.texto)));
  });

  test("si el stock se corrige a mano antes del pago, avisa para devolver el dinero", async () => {
    const { repo, mp } = await armar({ "shaker-claro": 1, "medias-negro-grande": 5 });
    const a = await pedirUno(repo, mp);
    await aplicarInventario(repo, { tipo: "ajuste", sku: "shaker-claro", cantidad: 0 }, { origen: "juego" });
    assert.equal(await confirmarPago({ repo, pago: pagoDe(a) }), "pagado sin stock");
    assert.equal((await leerInventario(repo)).stock["shaker-claro"], 0);
    assert.ok((await repo.novedadesPendientes()).some((n) => /devolverle el dinero/.test(n.texto)));
  });
});

describe("pedidos para enviar", () => {
  const pagoDe = (r) => ({ id: 777, external_reference: r.id, status: "approved", currency_id: "ARS", transaction_amount: r.importe });
  const conEnvio = async (repo, mp) => crearPedido({ repo, mp, ...base, cotizarEnvio: async () => ({ costo: 5000, servicio: "Correo Argentino" }), cuerpo: { items: [{ producto: "oath", cantidad: 1, medias: "negro", talle: "grande", gorra: "negra", shaker: "claro" }], comprador: COMPRADOR, entrega: ENVIO } });

  test("al cobrar avisa a VOW con qué mandar, a quién y a dónde", async () => {
    const { repo, mp } = await armar();
    const r = await conEnvio(repo, mp);
    const avisos = [];
    await confirmarPago({ repo, pago: pagoDe(r), avisarPedido: async (a) => avisos.push(a) });
    assert.equal(avisos.length, 1);
    assert.match(avisos[0].asunto, /enviar/);
    for (const parte of [/Pack Oath/, /gorra negra/, /Ana Pérez/, /ana@mail\.com/, /11 5555-1234/, /Salguero 100/, /CP 1425/, /5\.000/]) assert.match(avisos[0].texto, parte);
  });

  test("quien compró recibe la confirmación con el WhatsApp para coordinar la entrega", async () => {
    const { repo, mp } = await armar();
    const r = await conEnvio(repo, mp);
    const mails = [];
    await confirmarPago({ repo, pago: pagoDe(r), avisarComprador: async (m) => mails.push(m) });
    assert.equal(mails.length, 1);
    assert.equal(mails[0].para, "ana@mail.com");
    assert.match(mails[0].asunto, /recibimos tu pedido/);
    for (const parte of [/Ana Pérez/, /Pack Oath/, /Salguero 100/, /WhatsApp/, /\+54 9 11 2245 5638/, /https:\/\/wa\.me\/5491122455638\?text=/]) assert.match(mails[0].texto, parte);
    assert.match(mails[0].html, /wa\.me\/5491122455638/);
  });

  test("si el mail al comprador falla, la venta igual queda registrada", async () => {
    const { repo, mp } = await armar();
    const r = await conEnvio(repo, mp);
    const error = console.error;
    console.error = () => {};
    try {
      assert.equal(await confirmarPago({ repo, pago: pagoDe(r), avisarComprador: async () => { throw new Error("gmail caído"); } }), "venta registrada");
    } finally {
      console.error = error;
    }
    assert.equal((await pedidosParaEnviar(repo)).length, 1);
  });

  test("si el mail falla, la venta igual queda registrada", async () => {
    const { repo, mp } = await armar();
    const r = await conEnvio(repo, mp);
    const error = console.error;
    console.error = () => {};
    try {
      assert.equal(await confirmarPago({ repo, pago: pagoDe(r), avisarPedido: async () => { throw new Error("gmail caído"); } }), "venta registrada");
    } finally {
      console.error = error;
    }
    assert.equal((await pedidosParaEnviar(repo)).length, 1);
  });

  test("el pedido pagado aparece para enviar hasta que se marca despachado, con seguimiento", async () => {
    const { repo, mp } = await armar();
    const r = await conEnvio(repo, mp);
    assert.deepEqual(await pedidosParaEnviar(repo), []);
    await confirmarPago({ repo, pago: pagoDe(r) });
    const [p] = await pedidosParaEnviar(repo);
    assert.equal(p.id, r.id);
    assert.equal(p.envia, true);
    assert.match(p.direccion, /Salguero 100/);
    assert.ok(p.productos.some((x) => /Pack Oath/.test(x)));
    const hecho = await marcarDespachado({ repo, id: r.id, seguimiento: "  CU123456789AR ", ahora: Date.parse("2026-12-01T15:00:00Z") });
    assert.equal(hecho.seguimiento, "CU123456789AR");
    assert.deepEqual(await pedidosParaEnviar(repo), []);
    await assert.rejects(() => marcarDespachado({ repo, id: r.id }), (e) => e instanceof ErrorPedido && e.estado === 409);
  });

  test("no se despacha lo que no existe ni lo que no se pagó", async () => {
    const { repo, mp } = await armar();
    const r = await conEnvio(repo, mp);
    await assert.rejects(() => marcarDespachado({ repo, id: r.id }), (e) => e instanceof ErrorPedido && e.estado === 404);
    await assert.rejects(() => marcarDespachado({ repo, id: "no-existe" }), (e) => e instanceof ErrorPedido && e.estado === 404);
  });

  test("un pedido pagado sin stock avisa que hay que devolver el dinero y no va a la lista de envíos", async () => {
    const { repo, mp } = await armar({ "shaker-claro": 1, "medias-negro-grande": 5 });
    const r = await crearPedido({ repo, mp, ...base, cuerpo: { items: [{ producto: "kept", cantidad: 1, medias: "negro", talle: "grande", shaker: "claro" }], comprador: COMPRADOR, entrega: { tipo: "retiro" } } });
    await aplicarInventario(repo, { tipo: "ajuste", sku: "shaker-claro", cantidad: 0 }, { origen: "juego" });
    const avisos = [];
    await confirmarPago({ repo, pago: pagoDe(r), avisarPedido: async (a) => avisos.push(a) });
    assert.match(avisos[0].asunto, /SIN stock/);
    assert.deepEqual(await pedidosParaEnviar(repo), []);
  });
});

describe("reserva de stock", () => {
  const pedirUno = (repo, mp, ahora) => crearPedido({ repo, mp, ...base, ahora, cuerpo: { items: [{ producto: "kept", cantidad: 1, medias: "negro", talle: "grande", shaker: "claro" }], comprador: COMPRADOR, entrega: { tipo: "retiro" } } });

  test("un pedido sin pagar aparta el stock: el segundo no puede pedir lo último", async () => {
    const { repo, mp } = await armar({ "shaker-claro": 1, "medias-negro-grande": 5 });
    await pedirUno(repo, mp, Date.now());
    await assert.rejects(pedirUno(repo, mp, Date.now()), (e) => e instanceof ErrorPedido && e.estado === 409);
    assert.equal((await stockDisponible(repo))["shaker-claro"], 0);
    assert.equal((await leerInventario(repo)).stock["shaker-claro"], 1); // el stock real no se tocó
  });

  test("dos pedidos al mismo tiempo: solo uno se queda con la última unidad", async () => {
    const { repo, mp } = await armar({ "shaker-claro": 1, "medias-negro-grande": 5 });
    const r = await Promise.allSettled([pedirUno(repo, mp, Date.now()), pedirUno(repo, mp, Date.now())]);
    assert.equal(r.filter((x) => x.status === "fulfilled").length, 1);
  });

  test("la reserva vence a los 30 minutos y el stock vuelve a estar disponible", async () => {
    const { repo, mp } = await armar({ "shaker-claro": 1, "medias-negro-grande": 5 });
    const hace = Date.now() - RESERVA_MS - 1000;
    await pedirUno(repo, mp, hace);
    assert.equal((await stockDisponible(repo))["shaker-claro"], 1);
    await pedirUno(repo, mp, Date.now());
  });

  test("si falla Mercado Pago, la reserva se libera", async () => {
    const { repo } = await armar({ "shaker-claro": 1, "medias-negro-grande": 5 });
    const mpRoto = { crearPreferencia: async () => { throw new Error("caído"); } };
    await assert.rejects(pedirUno(repo, mpRoto, Date.now()), /caído/);
    assert.equal((await stockDisponible(repo))["shaker-claro"], 1);
  });

  test("cada cambio de stock o de pedidos avisa", async () => {
    const { repo, mp } = await armar({ "shaker-claro": 3, "medias-negro-grande": 5 });
    let avisos = 0;
    const dejar = alCambiarElStock(() => avisos++);
    await pedirUno(repo, mp, Date.now());
    await aplicarInventario(repo, { tipo: "entrada", sku: "medias-negro-grande", cantidad: 1 });
    dejar();
    assert.ok(avisos >= 2);
  });
});

describe("rutas de ventas", () => {
  let servidor;
  let url;
  let repo;
  let pagos;
  const levantar = async (opciones) => {
    const armado = await armar();
    repo = armado.repo;
    pagos = {};
    const mp = { crearPreferencia: armado.mp.crearPreferencia, obtenerPago: async (id) => pagos[id] };
    const app = express();
    app.use(express.json());
    app.use("/ventas", crearRutasVentas({ repo, mp, secretoWebhook: SECRETO, ...base, ...opciones }));
    servidor = await new Promise((r) => { const i = app.listen(0, "127.0.0.1", () => r(i)); });
    url = `http://127.0.0.1:${servidor.address().port}/ventas`;
  };
  after(() => { servidor?.closeAllConnections(); servidor?.close(); });

  test("con la venta cerrada no se pueden crear pedidos", async () => {
    await levantar({ ventaAbierta: false });
    assert.deepEqual(await (await fetch(`${url}/estado`)).json(), { abierta: false });
    const r = await fetch(`${url}/pedidos`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    assert.equal(r.status, 503);
    servidor.closeAllConnections(); servidor.close();
  });

  test("en vivo: manda el estado al conectarse y de nuevo cuando cambia el stock", async () => {
    await levantar({ ventaAbierta: true, intervaloEventosMs: 60_000 });
    const control = new AbortController();
    const r = await fetch(`${url}/eventos`, { signal: control.signal });
    assert.match(r.headers.get("content-type"), /text\/event-stream/);
    const lector = r.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    const proximoEstado = async () => {
      for (;;) {
        const m = buffer.match(/event: estado\ndata: (.*)\n\n/);
        if (m) { buffer = buffer.slice(m.index + m[0].length); return JSON.parse(m[1]); }
        const { value, done } = await lector.read();
        if (done) throw new Error("se cerró el stream");
        buffer += decoder.decode(value);
      }
    };
    const primero = await proximoEstado();
    assert.deepEqual(primero.colores.gorra, { negra: true, beige: false });
    assert.ok(!JSON.stringify(primero).includes("stock"));
    await aplicarInventario(repo, { tipo: "entrada", sku: "gorra-beige", cantidad: 2 }, { origen: "juego" });
    const segundo = await proximoEstado();
    assert.deepEqual(segundo.colores.gorra, { negra: true, beige: true });
    // Un pedido que aparta lo último de un color también se nota en vivo
    await aplicarInventario(repo, { tipo: "ajuste", sku: "gorra-negra", cantidad: 0 }, { origen: "bot" });
    assert.deepEqual((await proximoEstado()).colores.gorra, { negra: false, beige: true });
    control.abort();
    servidor.closeAllConnections(); servidor.close();
  });

  test("con la venta abierta: pedido, aviso firmado y stock descontado", async () => {
    await levantar({ ventaAbierta: true });
    const estado = await (await fetch(`${url}/estado`)).json();
    assert.equal(estado.abierta, true);
    assert.equal(estado.productos.find((p) => p.id === "gorra").precio, 27900);
    assert.ok(!JSON.stringify(estado).includes("stock"));
    assert.deepEqual(estado.productos.find((p) => p.id === "oath").pide, ["gorra", "medias", "shaker"]);
    assert.deepEqual(estado.colores.gorra, { negra: true, beige: false });
    assert.deepEqual(estado.colores.shaker, { negro: false, claro: true });
    const r = await fetch(`${url}/pedidos`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: [{ producto: "medias", cantidad: 1, medias: "negro", talle: "grande" }], comprador: COMPRADOR, entrega: { tipo: "retiro" } }) });
    assert.equal(r.status, 201);
    const pedido = await r.json();
    pagos["777"] = { id: 777, external_reference: pedido.id, status: "approved", currency_id: "ARS", transaction_amount: pedido.importe };
    const aviso = (firma) => fetch(`${url}/mercadopago?data.id=777&type=payment`, { method: "POST", headers: { "Content-Type": "application/json", "x-request-id": "r-9", "x-signature": firma }, body: JSON.stringify({ type: "payment", data: { id: "777" } }) });
    assert.equal((await aviso("ts=1,v1=" + "0".repeat(64))).status, 401);
    assert.equal((await leerInventario(repo)).stock["medias-negro-grande"], 10);
    const ok = await aviso(firmar("777", "r-9"));
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).resultado, "venta registrada");
    assert.equal((await leerInventario(repo)).stock["medias-negro-grande"], 9);
    // Un aviso firmado de un pago que no existe (como la simulación del panel) se ignora: no devuelve 500 ni se reintenta
    const inexistente = await fetch(`${url}/mercadopago?data.id=123456&type=payment`, { method: "POST", headers: { "Content-Type": "application/json", "x-request-id": "r-10", "x-signature": firmar("123456", "r-10") }, body: JSON.stringify({ type: "payment", data: { id: "123456" } }) });
    assert.equal(inexistente.status, 200);
    assert.equal((await inexistente.json()).resultado, "ignorado");
  });

  test("el cliente devuelve null si Mercado Pago dice 404 y falla con otros errores", async () => {
    const { crearClienteMercadoPago } = await import("./mercadopago.js");
    const con = (status) => crearClienteMercadoPago({ accessToken: "t", fetchFn: async () => ({ ok: status < 300, status, json: async () => ({ id: 1 }) }) });
    assert.equal(await con(404).obtenerPago("1"), null);
    await assert.rejects(con(500).obtenerPago("1"), /500/);
    assert.deepEqual(await con(200).obtenerPago("1"), { id: 1 });
  });
});

describe("estado de la venta sin configurar", () => {
  test("la landing recibe abierta:false en vez de un 404", async () => {
    const { crearApp } = await import("../api/servidor.js");
    const servidor = await new Promise((r) => { const i = crearApp({ pool: null }).listen(0, "127.0.0.1", () => r(i)); });
    try {
      const r = await fetch(`http://127.0.0.1:${servidor.address().port}/api/programacion/ventas/estado`);
      assert.equal(r.status, 200);
      assert.deepEqual(await r.json(), { abierta: false });
    } finally {
      servidor.closeAllConnections();
      servidor.close();
    }
  });
});

describe("envío gratis a Vicente López", () => {
  test("es gratis por código postal, con o sin letras, y fuera de la zona cobra el costo fijo si hay", async () => {
    const { crearCotizadorEnvio, esEnvioGratis } = await import("./envio.js");
    for (const cp of ["1636", "B1636", "B1636ABC", "1638", "1602", "1604", "1637", "1605", "1603", "1606", "1607"]) assert.equal(esEnvioGratis(cp), true, cp);
    for (const cp of ["1425", "1640", "1642", "", undefined]) assert.equal(esEnvioGratis(cp), false, String(cp));
    const conCosto = crearCotizadorEnvio({ costoFijo: 5000, crearError: (m) => new ErrorPedido(m) });
    assert.deepEqual(await conCosto({ cp: "B1636" }), { costo: 0, servicio: "Envío gratis Vicente López" });
    assert.deepEqual(await conCosto({ cp: "1425" }), { costo: 5000, servicio: "Correo Argentino" });
    const sinCosto = crearCotizadorEnvio({ costoFijo: NaN, crearError: (m) => new ErrorPedido(m) });
    await assert.rejects(sinCosto({ cp: "1425" }), (e) => e instanceof ErrorPedido && /envío es gratis en todo Vicente López/.test(e.message));
  });

  test("un pedido con envío a Olivos no suma costo de envío", async () => {
    const { crearCotizadorEnvio } = await import("./envio.js");
    const repo = crearRepositorioMemoria();
    await aplicarInventario(repo, { tipo: "entrada", sku: "shaker-negro", cantidad: 5 });
    const preferencias = [];
    const mp = { crearPreferencia: async (p) => { preferencias.push(p); return { init_point: `https://mp.test/${p.external_reference}` }; } };
    const r = await crearPedido({ repo, mp, ...base, cotizarEnvio: crearCotizadorEnvio({ costoFijo: 5000, crearError: (m) => new ErrorPedido(m) }), cuerpo: { items: [{ producto: "shaker", cantidad: 1, shaker: "negro" }], comprador: COMPRADOR, entrega: { tipo: "envio", cp: "B1636", calle: "Calle", numero: "1", localidad: "Olivos", provincia: "Buenos Aires" } } });
    assert.equal(r.envio.costo, 0);
    assert.equal(r.importe, 11900);
    assert.ok(!preferencias[0].items.some((i) => /Envío/.test(i.title)));
  });
});

describe("mail de confirmación con entrega en mano", () => {
  const pedidoBase = { comprador: COMPRADOR, importe: 11900, lineas: [{ producto: "shaker", cantidad: 1, shaker: "negro", nombre: "Shaker" }], envio: { costo: 0, servicio: "Envío gratis Vicente López" } };
  test("en Vicente López dice que se coordina la entrega y no habla de seguimiento", () => {
    const m = armarMailComprador("abcd1234efgh", { ...pedidoBase, entrega: { tipo: "envio", cp: "B1636", calle: "Calle", numero: "1", localidad: "Olivos", provincia: "Buenos Aires" } });
    assert.match(m.texto, /Te lo llevamos nosotros/);
    assert.match(m.texto, /según tu disponibilidad/);
    assert.doesNotMatch(m.texto, /seguimiento/);
    assert.doesNotMatch(m.html, /seguimiento/);
  });
  test("fuera de la zona sigue con el código de seguimiento", () => {
    const m = armarMailComprador("abcd1234efgh", { ...pedidoBase, entrega: { tipo: "envio", cp: "1425", calle: "Salguero", numero: "100", localidad: "CABA", provincia: "Buenos Aires" } });
    assert.match(m.texto, /código de seguimiento/);
  });
});
