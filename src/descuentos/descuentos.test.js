import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { ErrorCodigo, crearGestorCodigos, normalizarCodigo } from "./codigos.js";
import { armarMail } from "./correo.js";
import { crearEnvioDescuentos } from "./lista-espera.js";
import { crearPedido, confirmarPago, ErrorPedido } from "../pagos/pedidos.js";
import { aplicarInventario, leerInventario } from "../programacion/inventario.js";
import { crearRepositorioMemoria } from "../programacion/repositorio-memoria.js";

const COMPRADOR = { nombre: "Ana Pérez", email: "ana@mail.com", telefono: "11 5555-1234" };
const base = { urlPublica: "https://api.vow.test", urlLanding: "https://vow.test" };
let reloj = Date.parse("2026-11-01T12:00:00Z");
const ahora = () => reloj;

async function armar() {
  const repo = crearRepositorioMemoria();
  await aplicarInventario(repo, { tipo: "entrada", sku: "shaker-negro", cantidad: 5 });
  const preferencias = [];
  const mp = { crearPreferencia: async (p) => { preferencias.push(p); return { init_point: `https://mp.test/${p.external_reference}` }; } };
  return { repo, mp, preferencias, codigos: crearGestorCodigos({ repo, ahora }) };
}
const pedir = (ctx, extra = {}) => crearPedido({ repo: ctx.repo, mp: ctx.mp, codigos: ctx.codigos, ...base, cuerpo: { items: [{ producto: "shaker", cantidad: 2, shaker: "negro" }], comprador: COMPRADOR, entrega: { tipo: "retiro" }, ...extra } });

describe("códigos de descuento", () => {
  test("un código por persona, estable, con formato legible y sin letras confusas", async () => {
    const { codigos } = await armar();
    const a = await codigos.asegurarCodigos({ emails: ["a@x.com", "b@x.com"], porcentaje: 10, venceEn: "2026-11-15T00:00:00Z" });
    assert.match(a["a@x.com"].codigo, /^VOW-[A-HJKMNP-Z2-9]{6}$/);
    assert.notEqual(a["a@x.com"].codigo, a["b@x.com"].codigo);
    const otra = await codigos.asegurarCodigos({ emails: ["a@x.com"], porcentaje: 99, venceEn: "2030-01-01T00:00:00Z" });
    assert.deepEqual(otra["a@x.com"], a["a@x.com"]); // no se pisa ni cambia el vencimiento
  });

  test("se aceptan minúsculas, espacios y sin el VOW", async () => {
    const { codigos } = await armar();
    const { "a@x.com": { codigo } } = await codigos.asegurarCodigos({ emails: ["a@x.com"], porcentaje: 10, venceEn: null });
    for (const variante of [codigo, codigo.toLowerCase(), codigo.replace("-", " "), codigo.slice(4)]) assert.equal((await codigos.validar(variante)).porcentaje, 10);
    assert.equal(normalizarCodigo("vow-abc234"), "ABC234");
  });

  test("rechaza inexistente, vencido, usado y apartado por otro pedido", async () => {
    const { codigos } = await armar();
    const { "a@x.com": { codigo } } = await codigos.asegurarCodigos({ emails: ["a@x.com"], porcentaje: 10, venceEn: new Date(reloj + 3600_000).toISOString() });
    await assert.rejects(codigos.validar("VOW-ZZZZZZ"), /no existe/);
    await codigos.reservar(codigo, "pedido1");
    await assert.rejects(codigos.reservar(codigo, "pedido2"), (e) => e instanceof ErrorCodigo && /otro pedido/.test(e.message));
    await codigos.consumir(codigo, "pedido1");
    await assert.rejects(codigos.validar(codigo), /ya se usó/);
    const { "b@x.com": { codigo: vencido } } = await codigos.asegurarCodigos({ emails: ["b@x.com"], porcentaje: 10, venceEn: new Date(reloj - 1000).toISOString() });
    await assert.rejects(codigos.validar(vencido), /venció/);
  });
});

describe("pedido con código", () => {
  test("descuenta solo los productos (no el envío), lo aparta y se gasta al pagar", async () => {
    const ctx = await armar();
    const { "a@x.com": { codigo } } = await ctx.codigos.asegurarCodigos({ emails: ["a@x.com"], porcentaje: 10, venceEn: null });
    const r = await pedir(ctx, { codigo: codigo.toLowerCase() });
    assert.equal(r.importe, 2 * 10710); // 11.900 − 10%
    assert.deepEqual(r.descuento, { porcentaje: 10, ahorro: 2 * 1190 });
    assert.equal(ctx.preferencias[0].items[0].unit_price, 10710);
    await assert.rejects(pedir(ctx, { codigo }), /otro pedido/); // apartado mientras se paga
    const pago = { id: 9, external_reference: r.id, status: "approved", currency_id: "ARS", transaction_amount: r.importe };
    assert.equal(await confirmarPago({ repo: ctx.repo, pago, codigos: ctx.codigos }), "venta registrada");
    assert.equal((await leerInventario(ctx.repo)).stock["shaker-negro"], 3);
    await assert.rejects(pedir(ctx, { codigo }), /ya se usó/);
  });

  test("si el pago se rechaza el código vuelve a quedar disponible", async () => {
    const ctx = await armar();
    const { "a@x.com": { codigo } } = await ctx.codigos.asegurarCodigos({ emails: ["a@x.com"], porcentaje: 10, venceEn: null });
    const r = await pedir(ctx, { codigo });
    await confirmarPago({ repo: ctx.repo, pago: { id: 1, external_reference: r.id, status: "rejected" }, codigos: ctx.codigos });
    assert.equal((await ctx.codigos.validar(codigo)).porcentaje, 10);
  });

  test("si falla Mercado Pago al armar el link, el código se libera", async () => {
    const ctx = await armar();
    const { "a@x.com": { codigo } } = await ctx.codigos.asegurarCodigos({ emails: ["a@x.com"], porcentaje: 10, venceEn: null });
    const roto = { ...ctx, mp: { crearPreferencia: async () => { throw new Error("caído"); } } };
    await assert.rejects(pedir(roto, { codigo }), /caído/);
    assert.equal((await ctx.codigos.validar(codigo)).porcentaje, 10);
  });

  test("un código inventado o sin sistema de códigos no baja el precio", async () => {
    const ctx = await armar();
    await assert.rejects(pedir(ctx, { codigo: "VOW-AAAAAA" }), (e) => e instanceof ErrorPedido && /no existe/.test(e.message));
    await assert.rejects(pedir({ ...ctx, codigos: null }, { codigo: "VOW-AAAAAA" }), /no están disponibles/);
    assert.equal((await pedir(ctx)).importe, 2 * 11900); // sin código, precio completo
  });
});

describe("mail y envío", () => {
  test("el mail lleva el código, el porcentaje, el vencimiento y la baja; escapa lo que corresponde", () => {
    const m = armarMail({ codigo: "VOW-K7P2Q9", porcentaje: 15, vence: "2026-11-15T12:00:00Z", urlLanding: "https://vow.test/", contacto: "vow@gmail.com" });
    assert.equal(m.asunto, "Ya abrió VOW: tu código para el Drop 00");
    assert.match(m.texto, /Hoy lanzamos VOW/);
    assert.match(m.html, /Ya abrió<br>el Drop 00/);
    assert.ok(!/display:\s*none|fonts\.googleapis/.test(m.html), "sin texto oculto ni fuentes externas");
    for (const parte of ["VOW-K7P2Q9", "15% de descuento", "15 de noviembre", "mailto:vow@gmail.com", "https://vow.test/#tienda", "https://vow.test/assets/logo-mail.png"]) assert.ok(m.html.includes(parte), parte);
    assert.ok(m.texto.includes("VOW-K7P2Q9"));
    const prueba = armarMail({ codigo: "X", porcentaje: 10, vence: null, urlLanding: "https://v.t", contacto: "a@b.c", prueba: true });
    assert.match(prueba.html, /Esto es una prueba/);
    assert.doesNotMatch(armarMail({ codigo: "X", porcentaje: 10, vence: null, urlLanding: "https://v.t", contacto: "a@b.c" }).html, /Esto es una prueba/);
  });

  test("envía solo a quien falta, en tandas, y no repite", async () => {
    const { codigos } = await armar();
    const enviados = [];
    let falla = "c@x.com";
    const correo = { contacto: "vow@gmail.com", enviar: async ({ para, texto }) => { if (para === falla) throw new Error("rechazado"); enviados.push({ para, texto }); } };
    const emails = ["a@x.com", "b@x.com", "c@x.com"];
    const envio = crearEnvioDescuentos({ codigos, listarEmails: async () => emails, correo, porcentaje: 10, urlLanding: "https://vow.test", ahora, pausaMs: 0, dormir: async () => {} });
    assert.deepEqual(await envio.estado(), { anotados: 3, pendientes: 3, enviados: 0, usados: 0, porRecordar: 3, porcentaje: 10, dias: 14 });
    await assert.rejects(envio.enviar({ esperados: 2 }), /Hay 3 personas/); // cantidad vieja: no manda nada
    assert.equal(enviados.length, 0);
    const r = await envio.enviar({ esperados: 3 });
    assert.equal(r.enviados, 2);
    assert.equal(r.fallidos.length, 1);
    assert.equal(r.quedan, 1);
    assert.ok(enviados.every((e) => /VOW-[A-Z0-9]{6}/.test(e.texto)));
    falla = null;
    const r2 = await envio.enviar({ esperados: 1 }); // reintento: solo a quien faltaba
    assert.equal(r2.enviados, 1);
    assert.equal(enviados.length, 3);
    assert.equal((await envio.enviar({ esperados: 0 })).enviados, 0);
  });

  test("la prueba manda el ejemplo con un código que no sirve", async () => {
    const { codigos } = await armar();
    const enviados = [];
    const envio = crearEnvioDescuentos({ codigos, listarEmails: async () => ["a@x.com"], correo: { contacto: "v@g.com", enviar: async (m) => enviados.push(m) }, porcentaje: 10, urlLanding: "https://vow.test", ahora });
    await envio.prueba("yo@mail.com");
    assert.equal(enviados[0].para, "yo@mail.com");
    assert.match(enviados[0].html, /Esto es una prueba/);
    await assert.rejects(codigos.validar("VOW-EJEMPL"), /no existe/);
    await assert.rejects(envio.prueba("no-es-mail"), /no es válido/);
    assert.equal((await envio.estado()).enviados, 0);
  });
});

describe("errores de correo", () => {
  test("se explican en criollo", async () => {
    const { explicarErrorDeCorreo } = await import("./correo.js");
    assert.match(explicarErrorDeCorreo({ code: "EAUTH" }), /contraseña de aplicación/);
    assert.match(explicarErrorDeCorreo({ code: "ETIMEDOUT" }), /No se pudo conectar con Gmail/);
    assert.match(explicarErrorDeCorreo(new Error("otra cosa")), /otra cosa/);
  });
});

describe("Gmail por API", () => {
  test("pide el token, manda el mail armado en base64url y reutiliza el token", async () => {
    const { crearTransporteGmailApi } = await import("./correo.js");
    const llamadas = [];
    const fetchFn = async (url, opciones) => {
      llamadas.push({ url: String(url), opciones });
      if (String(url).includes("oauth2")) return { ok: true, status: 200, json: async () => ({ access_token: "tok", expires_in: 3600 }) };
      return { ok: true, status: 200, json: async () => ({ id: "m1" }) };
    };
    const t = crearTransporteGmailApi({ usuario: "vow@gmail.com", clientId: "id", clientSecret: "sec", refreshToken: "ref", fetchFn, ahora: () => 1_000 });
    await t.enviar({ para: "ana@mail.com", asunto: "Tu 10% off", html: "<p>Hola ñandú</p>", texto: "Hola" });
    await t.enviar({ para: "bea@mail.com", asunto: "Tu 10% off", html: "<p>Hola</p>", texto: "Hola" });
    assert.equal(llamadas.filter((l) => l.url.includes("oauth2")).length, 1); // un solo token para los dos
    const envio = llamadas.find((l) => l.url.includes("messages/send"));
    assert.equal(envio.opciones.headers.Authorization, "Bearer tok");
    const crudo = Buffer.from(JSON.parse(envio.opciones.body).raw, "base64url").toString("utf8");
    assert.match(crudo, /^From: VOW <vow@gmail.com>/m);
    assert.match(crudo, /^To: ana@mail.com/m);
    assert.match(crudo, /List-Unsubscribe: <mailto:vow@gmail.com\?subject=Baja>/);
  });

  test("explica si Google rechaza el permiso o el mail", async () => {
    const { crearTransporteGmailApi } = await import("./correo.js");
    const sinPermiso = crearTransporteGmailApi({ usuario: "v@g.com", clientId: "i", clientSecret: "s", refreshToken: "r", fetchFn: async () => ({ ok: false, status: 400, json: async () => ({ error: "invalid_grant" }) }) });
    await assert.rejects(sinPermiso.enviar({ para: "a@b.co", asunto: "x", html: "x", texto: "x" }), /invalid_grant.*refresh token/);
    const rechazo = crearTransporteGmailApi({ usuario: "v@g.com", clientId: "i", clientSecret: "s", refreshToken: "r", fetchFn: async (u) => String(u).includes("oauth2") ? { ok: true, json: async () => ({ access_token: "t" }) } : { ok: false, status: 403, json: async () => ({ error: { message: "Insufficient Permission" } }) } });
    await assert.rejects(rechazo.enviar({ para: "a@b.co", asunto: "x", html: "x", texto: "x" }), /403.*Insufficient/);
    assert.throws(() => crearTransporteGmailApi({ usuario: "v@g.com" }), /Faltan/);
  });
});

describe("consultá tu código", () => {
  test("da el código a quien está en la lista, el mismo siempre, y rechaza al resto", async () => {
    const { crearConsultaCodigo } = await import("./lista-espera.js");
    const { codigos } = await armar();
    const lista = new Set(["ana@mail.com"]);
    const consulta = crearConsultaCodigo({ codigos, existeEmail: async (e) => lista.has(e), porcentaje: 10, dias: 14, ahora });
    const a = await consulta.consultar("  ANA@mail.com ");
    assert.match(a.codigo, /^VOW-[A-Z0-9]{6}$/);
    assert.equal(a.porcentaje, 10);
    assert.equal((await consulta.consultar("ana@mail.com")).codigo, a.codigo);
    await assert.rejects(consulta.consultar("otra@mail.com"), (e) => e.estado === 404 && /No encontramos ese mail/.test(e.message));
    await assert.rejects(consulta.consultar("no-es-mail"), /Escribí el mail/);
    await codigos.consumir(a.codigo, "pedido-1");
    await assert.rejects(consulta.consultar("ana@mail.com"), /ya se usó/);
  });

  test("la ruta solo responde con la venta abierta y limita los intentos", async () => {
    const express = (await import("express")).default;
    const { crearRutasVentas } = await import("../pagos/rutas.js");
    const ctx = await armar();
    const { crearConsultaCodigo } = await import("./lista-espera.js");
    const consultaCodigo = crearConsultaCodigo({ codigos: ctx.codigos, existeEmail: async (e) => e === "ana@mail.com", porcentaje: 10, ahora });
    const levantar = async (ventaAbierta) => {
      const app = express();
      app.use(express.json());
      app.use("/v", crearRutasVentas({ repo: ctx.repo, mp: ctx.mp, secretoWebhook: "s", ventaAbierta, codigos: ctx.codigos, consultaCodigo, ...base }));
      const servidor = await new Promise((r) => { const i = app.listen(0, "127.0.0.1", () => r(i)); });
      return { servidor, url: `http://127.0.0.1:${servidor.address().port}/v` };
    };
    const post = (url, email) => fetch(`${url}/mi-codigo`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
    const cerrada = await levantar(false);
    assert.equal((await post(cerrada.url, "ana@mail.com")).status, 503);
    cerrada.servidor.closeAllConnections(); cerrada.servidor.close();
    const abierta = await levantar(true);
    assert.equal((await (await fetch(`${abierta.url}/estado`)).json()).consultaCodigo, true);
    const ok = await post(abierta.url, "ana@mail.com");
    assert.equal(ok.status, 200);
    assert.match((await ok.json()).codigo, /^VOW-/);
    assert.equal((await post(abierta.url, "x@mail.com")).status, 404);
    for (let i = 0; i < 4; i++) await post(abierta.url, "x@mail.com");
    assert.equal((await post(abierta.url, "x@mail.com")).status, 429); // 5 por minuto
    abierta.servidor.closeAllConnections(); abierta.servidor.close();
  });
});

describe("códigos por drop", () => {
  test("el código del Drop 00 no sirve en el Drop 01, y en el 01 cada persona recibe uno nuevo", async () => {
    const repo = crearRepositorioMemoria();
    const d00 = crearGestorCodigos({ repo, ahora });
    const d01 = crearGestorCodigos({ repo, ahora, dropActual: "01" });
    const { "a@x.com": viejo } = await d00.asegurarCodigos({ emails: ["a@x.com"], porcentaje: 10, venceEn: null });
    assert.equal((await d00.validar(viejo.codigo)).porcentaje, 10);
    await assert.rejects(() => d01.validar(viejo.codigo), /era para el Drop 00/);
    const { "a@x.com": nuevo } = await d01.asegurarCodigos({ emails: ["a@x.com"], porcentaje: 10, venceEn: null });
    assert.notEqual(nuevo.codigo, viejo.codigo);
    assert.equal((await d01.validar(nuevo.codigo)).porcentaje, 10);
    await assert.rejects(() => d00.validar(nuevo.codigo), /era para el Drop 01/);
    // pedidos y envíos de cada drop se cuentan aparte
    await d00.marcarEnviado("a@x.com");
    assert.equal((await d00.resumen()).enviados, 1);
    assert.equal((await d01.resumen()).enviados, 0);
    assert.equal((await d01.emailsConEnvio()).size, 0);
  });

  test("los códigos guardados antes de existir los drops cuentan como del Drop 00", async () => {
    const repo = crearRepositorioMemoria();
    await repo.guardarEstado("descuentos", { codigos: { ABC234: { email: "a@x.com", porcentaje: 10, creado: "2026-10-01T00:00:00Z", vence: null } } });
    assert.equal((await crearGestorCodigos({ repo, ahora }).validar("VOW-ABC234")).porcentaje, 10);
    await assert.rejects(() => crearGestorCodigos({ repo, ahora, dropActual: "01" }).validar("VOW-ABC234"), /Drop 00/);
  });

  test("el mail del Drop 01 lo dice y explica por qué lo recibe", () => {
    const m = armarMail({ codigo: "VOW-ABC234", porcentaje: 10, vence: null, urlLanding: "https://vow.test", contacto: "v@x.com", drop: "01" });
    assert.match(m.asunto, /Drop 01/);
    assert.doesNotMatch(m.texto, /Hoy lanzamos VOW/);
    assert.match(m.texto, /antes del lanzamiento del Drop 00/);
    assert.doesNotMatch(armarMail({ codigo: "VOW-ABC234", porcentaje: 10, vence: null, urlLanding: "https://vow.test", contacto: "v@x.com" }).texto, /antes del lanzamiento/);
  });
});

describe("código público de promoción (solo packs)", () => {
  const armarPromo = async () => {
    const ctx = await armar();
    await aplicarInventario(ctx.repo, { tipo: "entrada", sku: "medias-negro-grande", cantidad: 10 });
    await aplicarInventario(ctx.repo, { tipo: "entrada", sku: "shaker-claro", cantidad: 10 });
    await ctx.codigos.asegurarPublico({ codigo: "lanzamiento", porcentaje: 15, venceEn: "2026-12-14T23:59:59-03:00", soloPacks: true });
    return ctx;
  };
  const keptMasShaker = [{ producto: "kept", cantidad: 1, medias: "negro", talle: "grande", shaker: "claro" }, { producto: "shaker", cantidad: 1, shaker: "negro" }];

  test("lo usan muchas personas y descuenta solo el pack, no el shaker suelto", async () => {
    const ctx = await armarPromo();
    const ped = () => crearPedido({ repo: ctx.repo, mp: ctx.mp, codigos: ctx.codigos, ...base, cuerpo: { items: keptMasShaker, comprador: COMPRADOR, entrega: { tipo: "retiro" }, codigo: "LANZAMIENTO" } });
    const a = await ped();
    const b = await ped(); // el mismo código a la vez: no se aparta
    assert.equal(a.descuento.porcentaje, 15);
    assert.equal(a.importe, Math.round(17900 * 0.85) + 11900);
    assert.equal(a.descuento.ahorro, 17900 - Math.round(17900 * 0.85));
    assert.match(ctx.preferencias[0].items[0].title, /15% off/);
    assert.doesNotMatch(ctx.preferencias[0].items[1].title, /off/);
    assert.ok(b.link);
    await confirmarPago({ repo: ctx.repo, codigos: ctx.codigos, pago: { id: 1, status: "approved", external_reference: a.id, transaction_amount: a.importe } });
    assert.equal((await ctx.codigos.validar("lanzamiento")).porcentaje, 15); // sigue sirviendo después de un uso
  });

  test("sin un pack en el pedido se rechaza con un mensaje claro y no deja pedido apartado", async () => {
    const ctx = await armarPromo();
    await assert.rejects(pedir(ctx, { codigo: "LANZAMIENTO" }), (e) => e instanceof ErrorPedido && /solo para los packs/.test(e.message));
  });

  test("vence en la fecha puesta y no se mezcla con los códigos de la lista de espera", async () => {
    const ctx = await armarPromo();
    reloj = Date.parse("2026-12-15T12:00:00-03:00");
    await assert.rejects(ctx.codigos.validar("LANZAMIENTO"), /venció/);
    reloj = Date.parse("2026-11-01T12:00:00Z");
    assert.equal((await ctx.codigos.validar("lanzamiento")).soloPacks, true);
    const { "a@x.com": { codigo } } = await ctx.codigos.asegurarCodigos({ emails: ["a@x.com"], porcentaje: 10, venceEn: null });
    assert.equal((await ctx.codigos.validar(codigo)).soloPacks, false); // el personal sigue valiendo en todo
    assert.deepEqual(await ctx.codigos.resumen(), { total: 1, enviados: 0, usados: 0 }); // el público no cuenta como persona de la lista
    await assert.rejects(ctx.codigos.asegurarPublico({ codigo, porcentaje: 15 }), /personal|4 o más/);
    await assert.rejects(ctx.codigos.asegurarPublico({ codigo: "ABC", porcentaje: 15 }), /4 o más/);
  });

  test("un pedido admite un solo código: no se combina con el de la lista de espera", async () => {
    const ctx = await armarPromo();
    const { "a@x.com": { codigo } } = await ctx.codigos.asegurarCodigos({ emails: ["a@x.com"], porcentaje: 10, venceEn: null });
    const r = await crearPedido({ repo: ctx.repo, mp: ctx.mp, codigos: ctx.codigos, ...base, cuerpo: { items: keptMasShaker, comprador: COMPRADOR, entrega: { tipo: "retiro" }, codigo: `${codigo} LANZAMIENTO` } }).catch((e) => e);
    assert.ok(r instanceof ErrorPedido); // dos códigos juntos no existen como código
  });
});

describe("recordatorio de códigos", () => {
  const armarEnvio = async () => {
    const repo = crearRepositorioMemoria();
    const codigos = crearGestorCodigos({ repo, ahora });
    const emails = ["a@x.com", "b@x.com", "c@x.com"];
    const enviados = [];
    const correo = { contacto: "vow@x.com", enviar: async (m) => { enviados.push(m); } };
    const envio = crearEnvioDescuentos({ codigos, listarEmails: async () => emails, correo, porcentaje: 10, dias: 14, urlLanding: "https://vow.test", ahora, pausaMs: 0, dormir: async () => {} });
    return { codigos, envio, enviados };
  };

  test("renueva el vencimiento, manda el mismo código y deja afuera a quien ya lo usó", async () => {
    const { codigos, envio, enviados } = await armarEnvio();
    const viejo = await codigos.asegurarCodigos({ emails: ["a@x.com", "b@x.com", "c@x.com"], porcentaje: 10, venceEn: new Date(reloj - 86_400_000).toISOString() });
    await codigos.consumir(viejo["c@x.com"].codigo, "pedido1");
    await assert.rejects(codigos.validar(viejo["a@x.com"].codigo), /venció/);
    assert.equal((await envio.estado()).porRecordar, 2);
    await assert.rejects(envio.recordar({ esperados: 3 }), /Hay 2 personas por recordar/);
    const r = await envio.recordar({ esperados: 2 });
    assert.equal(r.enviados, 2);
    assert.equal(r.quedan, 0);
    assert.deepEqual(enviados.map((m) => m.asunto), ["Tu código de VOW sigue disponible", "Tu código de VOW sigue disponible"]);
    assert.ok(enviados[0].texto.includes(viejo["a@x.com"].codigo));
    assert.equal((await codigos.validar(viejo["a@x.com"].codigo)).porcentaje, 10); // ya no está vencido
    await assert.rejects(codigos.validar(viejo["c@x.com"].codigo), /venció/); // el usado no se renovó
    assert.equal((await envio.estado()).porRecordar, 0); // no se repite
  });

  test("quien no tiene código no recibe recordatorio y la prueba lleva un código que no sirve", async () => {
    const { codigos, envio, enviados } = await armarEnvio();
    await codigos.asegurarCodigos({ emails: ["a@x.com"], porcentaje: 10, venceEn: null });
    const r = await envio.recordar({ esperados: 3 });
    assert.equal(r.enviados, 1);
    assert.equal(r.sinCodigo, 2);
    assert.equal(enviados.length, 1);
    await envio.pruebaRecordatorio("facu@x.com");
    assert.match(enviados.at(-1).texto, /VOW-EJEMPL/);
    assert.match(enviados.at(-1).texto, /prueba/);
  });
});
