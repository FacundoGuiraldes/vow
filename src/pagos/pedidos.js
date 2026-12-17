// Pedidos de la venta propia. Todo se calcula acá, en el servidor: el navegador solo dice qué quiere y a dónde, nunca cuánto cuesta.
//   crearPedido   valida lo pedido, calcula el total con los precios del sistema, guarda el pedido y arma el link de pago
//   confirmarPago cuando Mercado Pago avisa que se aprobó, descuenta el stock del Almacén (una sola vez por pedido) y avisa a VOW qué mandar y a dónde
//   pedidosParaEnviar / marcarDespachado la lista de lo pagado que falta mandar y el cierre con el código de seguimiento
import { randomBytes } from "node:crypto";
import { ErrorCodigo } from "../descuentos/codigos.js";
import { CATALOGO, ErrorInventario, GRUPOS_ROPA, PRODUCTOS, aplicarInventario, leerInventario, lineaDeVenta } from "../programacion/inventario.js";
import { avisarCambioDeStock } from "../programacion/stock-eventos.js";
import { RETIRO, WHATSAPP_VISIBLE, enlaceWhatsApp } from "./contacto.js";
import { esEnvioGratis } from "./envio.js";

// Envío gratis a Vicente López: lo lleva Facundo en mano, a coordinar según la disponibilidad de ambos
const entregaEnMano = (pedido) => pedido.entrega?.tipo === "envio" && esEnvioGratis(pedido.entrega.cp);

const CLAVE = "pedidos";
const MAX_PEDIDOS = 300;
const MAX_LINEAS = 10;
// Un pedido sin pagar aparta su stock este rato: así dos personas no pagan lo último que queda
export const RESERVA_MS = 30 * 60_000;
const FORMATO_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FORMATO_CP = /^[A-Za-z]?\d{4}[A-Za-z]{0,3}$/;

export class ErrorPedido extends Error {
  constructor(mensaje, estado = 400) {
    super(mensaje);
    this.estado = estado;
  }
}

const texto = (v, largo) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, largo);

let cola = Promise.resolve();
const enCola = (trabajo) => {
  const turno = cola.then(trabajo);
  cola = turno.catch(() => {});
  return turno;
};

async function leerPedidos(repo) {
  const g = await repo.leerEstado(CLAVE);
  return g && typeof g.pedidos === "object" && g.pedidos ? g.pedidos : {};
}
async function guardarPedidos(repo, pedidos) {
  const ids = Object.keys(pedidos).sort((a, b) => pedidos[a].creado.localeCompare(pedidos[b].creado));
  for (const id of ids.slice(0, Math.max(0, ids.length - MAX_PEDIDOS))) delete pedidos[id];
  await repo.guardarEstado(CLAVE, { pedidos });
  avisarCambioDeStock();
}

// Lo que tienen apartado los pedidos pendientes que todavía no vencieron: { sku: unidades }
export function reservadoEn(pedidos, ahora = Date.now()) {
  const total = {};
  for (const p of Object.values(pedidos)) {
    if (p.estado !== "pendiente" || !(Date.parse(p.creado) + RESERVA_MS > ahora)) continue;
    for (const l of p.lineas ?? []) {
      try {
        for (const [sku, n] of Object.entries(lineaDeVenta(l).descuenta)) total[sku] = (total[sku] ?? 0) + n;
      } catch { /* una línea vieja que ya no se entiende no aparta nada */ }
    }
  }
  return total;
}

// Stock real menos lo apartado: lo que de verdad se puede ofrecer ahora. Sin cantidades negativas.
export async function stockDisponible(repo, ahora = Date.now()) {
  const inv = await leerInventario(repo);
  const apartado = reservadoEn(await leerPedidos(repo), ahora);
  return Object.fromEntries(Object.entries(inv.stock).map(([sku, n]) => [sku, Math.max(0, n - (apartado[sku] ?? 0))]));
}

export function validarComprador(c) {
  const nombre = texto(c?.nombre, 80);
  const email = texto(c?.email, 120).toLowerCase();
  const telefono = texto(c?.telefono, 30);
  if (nombre.length < 2) throw new ErrorPedido("Falta tu nombre.");
  if (!FORMATO_EMAIL.test(email)) throw new ErrorPedido("El email no tiene un formato válido.");
  if (!/^[\d\s+()-]{6,30}$/.test(telefono)) throw new ErrorPedido("Falta un teléfono de contacto válido.");
  return { nombre, email, telefono };
}

export function validarEntrega(e) {
  if (e?.tipo === "retiro") return { tipo: "retiro" };
  if (e?.tipo !== "envio") throw new ErrorPedido("Elegí si querés retirar o que te lo enviemos.");
  const entrega = { tipo: "envio", cp: texto(e.cp, 10).toUpperCase(), calle: texto(e.calle, 80), numero: texto(e.numero, 10), piso: texto(e.piso, 20), localidad: texto(e.localidad, 60), provincia: texto(e.provincia, 40) };
  if (!FORMATO_CP.test(entrega.cp)) throw new ErrorPedido("El código postal no es válido.");
  for (const [campo, nombre] of [["calle", "la calle"], ["numero", "el número"], ["localidad", "la localidad"], ["provincia", "la provincia"]]) if (!entrega[campo]) throw new ErrorPedido(`Falta ${nombre}.`);
  return entrega;
}

// cotizarEnvio({ cp, lineas }) → { costo, servicio }. Sin cotizador no se vende con envío: solo retiro.
// Los packs llevan "Pack" al principio del nombre (Pack Bond, Pack Pledge...). Las medias por cantidad no son un pack.
export const esPack = (nombre) => /^pack\b/i.test(String(nombre ?? ""));

export async function crearPedido({ repo, mp, cuerpo, ventaRopa = false, cotizarEnvio = null, codigos = null, urlPublica, urlLanding, ahora = Date.now() }) {
  const comprador = validarComprador(cuerpo?.comprador);
  const entrega = validarEntrega(cuerpo?.entrega);
  const crudos = Array.isArray(cuerpo?.items) ? cuerpo.items : [];
  if (!crudos.length) throw new ErrorPedido("El carrito está vacío.");
  if (crudos.length > MAX_LINEAS) throw new ErrorPedido("Son demasiados productos en un solo pedido.");
  let lineas;
  try {
    lineas = crudos.map(lineaDeVenta);
  } catch (error) {
    if (error instanceof ErrorInventario) throw new ErrorPedido(error.message);
    throw error;
  }
  let envio = { costo: 0, servicio: "Retiro en persona" };
  if (entrega.tipo === "envio") {
    if (!cotizarEnvio) throw new ErrorPedido("Por ahora solo hay retiro en persona: el envío todavía no está disponible.", 503);
    const cotizado = await cotizarEnvio({ cp: entrega.cp, lineas });
    if (!Number.isInteger(cotizado?.costo) || cotizado.costo < 0) throw new ErrorPedido("No pudimos calcular el envío. Probá de nuevo en un rato.", 502);
    envio = { costo: cotizado.costo, servicio: texto(cotizado.servicio, 60) };
  }

  if (!ventaRopa && crudos.some((c) => CATALOGO[String(c?.producto ?? "").toLowerCase()]?.ropa)) throw new ErrorPedido("Esos productos todavía no están a la venta.", 409);

  const id = randomBytes(12).toString("hex");
  // Aparta el stock ya, en la misma cola que los pagos: lo que otro pedido sin pagar tiene apartado no se ofrece de nuevo
  const total = {};
  for (const l of lineas) for (const [sku, n] of Object.entries(l.descuenta)) total[sku] = (total[sku] ?? 0) + n;
  const lineasGuardadas = crudos.map((c) => ({ producto: c.producto, cantidad: c.cantidad ?? 1, ...(c.gorra ? { gorra: c.gorra } : {}), ...(c.shaker ? { shaker: c.shaker } : {}), ...(c.medias ? { medias: c.medias } : {}), ...(c.talle ? { talle: c.talle } : {}), ...(c.color ? { color: c.color } : {}), ...Object.fromEntries(GRUPOS_ROPA.flatMap((g) => [c[g] ? [g, c[g]] : null, c[`talle_${g}`] ? [`talle_${g}`, c[`talle_${g}`]] : null]).filter(Boolean)) }));
  await enCola(async () => {
    const pedidos = await leerPedidos(repo);
    const inv = await leerInventario(repo);
    const apartado = reservadoEn(pedidos, ahora);
    const faltan = Object.entries(total).filter(([sku, n]) => inv.stock[sku] - (apartado[sku] ?? 0) < n).map(([sku]) => PRODUCTOS[sku].nombre.toLowerCase());
    if (faltan.length) throw new ErrorPedido(`No hay stock suficiente de: ${faltan.join(", ")}.`, 409);
    pedidos[id] = { creado: new Date(ahora).toISOString(), estado: "pendiente", comprador, entrega, envio, lineas: lineasGuardadas };
    await guardarPedidos(repo, pedidos);
  });
  const soltar = () => enCola(async () => {
    const pedidos = await leerPedidos(repo);
    if (pedidos[id]?.estado === "pendiente") {
      pedidos[id] = { ...pedidos[id], estado: "cancelado" };
      await guardarPedidos(repo, pedidos);
    }
  });
  // Código de descuento (opcional): se aparta para este pedido mientras se paga. El descuento es solo sobre los productos, no sobre el envío.
  const codigo = String(cuerpo?.codigo ?? "").trim();
  let porcentaje = 0;
  let soloPacks = false;
  if (codigo) {
    if (!codigos) throw new ErrorPedido("Los códigos de descuento todavía no están disponibles.", 503);
    try {
      ({ porcentaje, soloPacks } = await codigos.reservar(codigo, id));
      if (soloPacks && !lineas.some((l) => esPack(l.nombre))) throw new ErrorCodigo("Ese código vale solo para los packs. Sumá un pack al pedido para usarlo.");
    } catch (error) {
      await codigos.liberar(codigo, id).catch(() => {});
      await soltar();
      if (error instanceof ErrorCodigo) throw new ErrorPedido(error.message, error.estado);
      throw error;
    }
  }
  // Un código "solo packs" descuenta únicamente las líneas que son un pack
  const descuentaA = (l) => porcentaje > 0 && (!soloPacks || esPack(l.nombre));
  const precioUnitario = (l) => (descuentaA(l) ? Math.round(l.precio * (100 - porcentaje) / 100) : l.precio);
  const subtotal = lineas.reduce((a, l) => a + l.precio * l.cantidad, 0);
  const subtotalConDescuento = lineas.reduce((a, l) => a + precioUnitario(l) * l.cantidad, 0);
  const items = lineas.map((l) => ({ title: descuentaA(l) ? `${l.nombre} (${porcentaje}% off)` : l.nombre, quantity: l.cantidad, unit_price: precioUnitario(l) }));
  if (envio.costo > 0) items.push({ title: `Envío (${envio.servicio})`, quantity: 1, unit_price: envio.costo });
  let preferencia;
  try {
    preferencia = await mp.crearPreferencia({
      items,
      external_reference: id,
      payer: { name: comprador.nombre, email: comprador.email },
      back_urls: { success: `${urlLanding}/?pago=ok`, pending: `${urlLanding}/?pago=pendiente`, failure: `${urlLanding}/?pago=error` },
      auto_return: "approved",
      notification_url: `${urlPublica}/api/programacion/ventas/mercadopago`,
      statement_descriptor: "VOW",
    });
  } catch (error) {
    if (codigo) await codigos.liberar(codigo, id);
    await soltar();
    throw error;
  }
  const importe = subtotalConDescuento + envio.costo;
  await enCola(async () => {
    const pedidos = await leerPedidos(repo);
    pedidos[id] = { ...pedidos[id], importe, ...(codigo ? { codigo, descuento: { porcentaje, ahorro: subtotal - subtotalConDescuento } } : {}) };
    await guardarPedidos(repo, pedidos);
  });
  return { id, importe, envio, ...(codigo ? { descuento: { porcentaje, ahorro: subtotal - subtotalConDescuento } } : {}), link: preferencia.init_point };
}

async function avisar(avisarPedido, aviso) {
  if (!avisarPedido) return;
  try {
    await avisarPedido(aviso);
  } catch (error) {
    console.error(`No se pudo avisar del pedido por mail (el pedido igual quedó registrado): ${error.message}`);
  }
}

const pesos = (n) => `$${Number(n).toLocaleString("es-AR")}`;

// Lo que hay que preparar: "2 × Gorra negra (gorra negra)" por línea. Una línea que ya no se entiende se muestra como vino.
export function productosDelPedido(pedido) {
  return (pedido.lineas ?? []).map((l) => {
    try {
      const v = lineaDeVenta(l);
      const colores = Object.values(v.colores).map((s) => PRODUCTOS[s].nombre.toLowerCase());
      return `${v.cantidad} × ${v.nombre}${colores.length ? ` (${colores.join(", ")})` : ""}`;
    } catch {
      return `${l.cantidad ?? 1} × ${l.producto}`;
    }
  });
}

export function direccionDelPedido(entrega) {
  if (entrega?.tipo !== "envio") return "Retira en persona";
  const calle = `${entrega.calle} ${entrega.numero}${entrega.piso ? `, ${entrega.piso}` : ""}`;
  return `${calle} · ${entrega.localidad}, ${entrega.provincia} · CP ${entrega.cp}`;
}

// El mail que le llega a VOW cuando se cobra un pedido: todo lo necesario para armar el paquete sin abrir nada más
export function textoDeAvisoDePedido(id, pedido, { sinStock = false } = {}) {
  const c = pedido.comprador;
  const lineas = [
    sinStock ? `PEDIDO PAGADO SIN STOCK (${id.slice(0, 8)}): devolvé el dinero desde Mercado Pago.` : `Pedido pagado ${id.slice(0, 8)}: ${pesos(pedido.importe)}${pedido.codigo ? ` (con código de descuento ${pedido.codigo})` : ""}.`,
    "",
    ...productosDelPedido(pedido).map((p) => `· ${p}`),
    "",
    `Comprador: ${c.nombre} · ${c.email} · ${c.telefono}`,
    entregaEnMano(pedido) ? `Entregar en mano (envío gratis Vicente López): ${direccionDelPedido(pedido.entrega)}. Coordinar día y hora por WhatsApp con el comprador, lo antes posible.` : pedido.entrega?.tipo === "envio" ? `Enviar a: ${direccionDelPedido(pedido.entrega)}` : "Entrega: retira en persona en Olivos, desde el día siguiente a la compra y de 12 a 21 hs (coordinar el horario con el comprador).",
    pedido.envio?.costo ? `Envío cobrado: ${pesos(pedido.envio.costo)} (${pedido.envio.servicio})` : "",
    "",
    sinStock ? "" : entregaEnMano(pedido) ? "Cuando lo entregues, marcalo en VOW HQ (Caja → Para enviar), sin código de seguimiento." : "Cuando lo despaches, marcalo en VOW HQ (Caja → Para enviar) con el código de seguimiento.",
  ];
  return lineas.filter((l, i, a) => l !== "" || (a[i - 1] !== "" && i < a.length - 1)).join("\n").trim();
}

const escapar = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// El mail que recibe quien compró cuando se aprueba el pago: qué compró y cómo se coordina la entrega (por WhatsApp, el canal oficial)
export function armarMailComprador(id, pedido) {
  const c = pedido.comprador;
  const retira = pedido.entrega?.tipo !== "envio";
  const productos = productosDelPedido(pedido);
  const enMano = entregaEnMano(pedido);
  const enlace = enlaceWhatsApp(`Hola! Compré en VOW (pedido ${id.slice(0, 8)}) y quiero coordinar ${retira ? "el retiro" : enMano ? "la entrega" : "mi pedido"}.`);
  const textoEnMano = `Te lo llevamos nosotros a: ${enMano ? direccionDelPedido(pedido.entrega) : ""}. El envío es gratis. Coordinamos el día y la hora por WhatsApp (${WHATSAPP_VISIBLE}), según tu disponibilidad, y lo hacemos lo antes posible: ${enlace}`;
  const entrega = enMano ? textoEnMano : retira
    ? `Retiro en persona: ${RETIRO.direccion}, ${RETIRO.horario}. Para acordar el día y la hora, escribinos por WhatsApp (${WHATSAPP_VISIBLE}): ${enlace}`
    : `Te lo enviamos a: ${direccionDelPedido(pedido.entrega)}. Cuando lo despachemos te pasamos el código de seguimiento por WhatsApp (${WHATSAPP_VISIBLE}): ${enlace}`;
  const texto = [`Hola ${c.nombre}, gracias por tu compra en VOW. Recibimos tu pago de ${pesos(pedido.importe)}.`, "", "Tu pedido:", ...productos.map((p) => `· ${p}`), "", entrega, "", "VOW · Argentina"].join("\n");
  const html = `<!doctype html><html lang="es"><body style="margin:0;background:#0A0A0A;"><table role="presentation" width="100%" style="background:#0A0A0A;"><tr><td align="center" style="padding:32px 16px;"><table role="presentation" width="560" style="width:100%;max-width:560px;font-family:Arial,Helvetica,sans-serif;color:#ECE8E1;">
<tr><td style="font-size:12px;letter-spacing:3px;color:#8C8378;text-transform:uppercase;padding-bottom:14px;">VOW · Tu pedido</td></tr>
<tr><td style="font-size:26px;font-weight:bold;text-transform:uppercase;padding-bottom:18px;">Recibimos tu pago</td></tr>
<tr><td style="font-size:16px;line-height:1.6;color:#CDBFA6;padding-bottom:18px;">Hola ${escapar(c.nombre)}, gracias por tu compra. Pagaste ${escapar(pesos(pedido.importe))}.<br><br><strong style="color:#ECE8E1;">Tu pedido:</strong><br>${productos.map((p) => `· ${escapar(p)}`).join("<br>")}</td></tr>
<tr><td style="font-size:16px;line-height:1.6;color:#CDBFA6;padding-bottom:24px;">${enMano ? `<strong style="color:#ECE8E1;">Te lo llevamos nosotros a:</strong> ${escapar(direccionDelPedido(pedido.entrega))}.<br>El envío es gratis. Coordinamos el día y la hora por WhatsApp, según tu disponibilidad, y lo hacemos lo antes posible.` : retira ? `<strong style="color:#ECE8E1;">Retiro en persona:</strong> ${escapar(RETIRO.direccion)}, ${escapar(RETIRO.horario)}.<br>Para acordar el día y la hora, escribinos por WhatsApp.` : `<strong style="color:#ECE8E1;">Te lo enviamos a:</strong> ${escapar(direccionDelPedido(pedido.entrega))}.<br>Cuando lo despachemos te pasamos el código de seguimiento por WhatsApp.`}</td></tr>
<tr><td style="padding-bottom:28px;"><a href="${escapar(enlace)}" style="display:inline-block;background:#ECE8E1;color:#0A0A0A;padding:16px 28px;font-weight:bold;letter-spacing:2px;text-decoration:none;text-transform:uppercase;font-size:13px;">Escribinos por WhatsApp</a><div style="font-size:12px;color:#8C8378;padding-top:10px;">${escapar(WHATSAPP_VISIBLE)}</div></td></tr>
<tr><td style="font-size:11px;color:#8C8378;border-top:1px solid #1A1A1A;padding-top:16px;">VOW · Argentina</td></tr></table></td></tr></table></body></html>`;
  return { asunto: "VOW: recibimos tu pedido", html, texto };
}

// Pedidos pagados que todavía no se despacharon, los más viejos primero
export async function pedidosParaEnviar(repo) {
  const pedidos = await leerPedidos(repo);
  return Object.entries(pedidos)
    .filter(([, p]) => p.estado === "pagado" && p.despacho?.estado === "pendiente")
    .sort((a, b) => a[1].creado.localeCompare(b[1].creado))
    .map(([id, p]) => ({
      id,
      corto: id.slice(0, 8),
      pagado: p.pagadoEn ?? p.creado,
      comprador: p.comprador,
      envia: p.entrega?.tipo === "envio",
      direccion: direccionDelPedido(p.entrega),
      productos: productosDelPedido(p),
      importe: p.importe,
    }));
}

// Cierra un pedido: lo mandó (con seguimiento opcional) o lo entregó en mano. Solo pedidos pagados que estaban pendientes de despacho.
export function marcarDespachado({ repo, id, seguimiento = "", ahora = Date.now() }) {
  return enCola(async () => {
    const pedidos = await leerPedidos(repo);
    const pedido = pedidos[String(id)];
    if (!pedido || pedido.estado !== "pagado") throw new ErrorPedido("Ese pedido no existe o todavía no está pagado.", 404);
    if (pedido.despacho?.estado !== "pendiente") throw new ErrorPedido("Ese pedido ya figura como despachado.", 409);
    const codigo = texto(seguimiento, 40);
    pedidos[id] = { ...pedido, despacho: { estado: "despachado", en: new Date(ahora).toISOString(), ...(codigo ? { seguimiento: codigo } : {}) } };
    await guardarPedidos(repo, pedidos);
    return { id, seguimiento: codigo, comprador: pedido.comprador.nombre };
  });
}

// pago: lo que devuelve GET /v1/payments/{id}. Devuelve un texto de lo que hizo.
// avisarPedido({ asunto, texto }): se llama cuando entra un pedido pagado (un fallo al avisar nunca deshace la venta)
// avisarComprador({ para, asunto, html, texto }): el mail de confirmación a quien compró (un fallo tampoco deshace la venta)
export function confirmarPago({ repo, pago, codigos = null, avisarPedido = null, avisarComprador = null, ahora = Date.now() }) {
  return enCola(async () => {
    const id = String(pago?.external_reference ?? "");
    const pedidos = await leerPedidos(repo);
    const pedido = pedidos[id];
    if (!pedido) return "pedido desconocido";
    if (pedido.estado === "pagado") return "ya registrado";
    if (pago.status !== "approved") {
      if (["rejected", "cancelled"].includes(pago.status)) {
        pedidos[id] = { ...pedido, estado: pago.status === "rejected" ? "rechazado" : "cancelado" };
        await guardarPedidos(repo, pedidos);
        if (pedido.codigo && codigos) await codigos.liberar(pedido.codigo, id);
      }
      return `pago ${pago.status}`;
    }
    if (pago.currency_id !== "ARS" || Number(pago.transaction_amount) !== pedido.importe) {
      await repo.agregarNovedad(`Ventas: el pago ${pago.id} del pedido ${id.slice(0, 8)} no coincide con el pedido (pagó ${pago.transaction_amount} ${pago.currency_id}, debía ser ${pedido.importe} ARS). No se descontó stock: revisalo en Mercado Pago.`.slice(0, 1000));
      return "monto distinto";
    }
    const nota = `Mercado Pago ${pago.id} · ${pedido.comprador.nombre}`;
    try {
      const { id: venta } = await aplicarInventario(repo, { tipo: "venta", items: pedido.lineas, nota }, { origen: "web", ahora });
      pedidos[id] = { ...pedido, estado: "pagado", pago: String(pago.id), venta, pagadoEn: new Date(ahora).toISOString(), despacho: { estado: "pendiente" } };
      await guardarPedidos(repo, pedidos);
      if (pedido.codigo && codigos) await codigos.consumir(pedido.codigo, id);
      await avisar(avisarPedido, { asunto: `VOW: pedido pagado, hay que ${pedido.entrega?.tipo === "envio" ? "enviar" : "entregar"} (${pesos(pedido.importe)})`, texto: textoDeAvisoDePedido(id, pedidos[id]) });
      await avisar(avisarComprador, { para: pedido.comprador.email, ...armarMailComprador(id, pedidos[id]) });
      return "venta registrada";
    } catch (error) {
      if (!(error instanceof ErrorInventario)) throw error;
      // Cobró alguien que ya no tenía stock: no se descuenta, se avisa para devolver el dinero
      pedidos[id] = { ...pedido, estado: "pagado_sin_stock", pago: String(pago.id) };
      await guardarPedidos(repo, pedidos);
      if (pedido.codigo && codigos) await codigos.consumir(pedido.codigo, id);
      await repo.agregarNovedad(`Ventas: el pedido ${id.slice(0, 8)} (${pedido.comprador.nombre}, ${pedido.comprador.email}) se pagó (pago ${pago.id}) pero ya no hay stock. Hay que devolverle el dinero desde Mercado Pago.`.slice(0, 1000));
      await avisar(avisarPedido, { asunto: "VOW: pedido pagado SIN stock, hay que devolver el dinero", texto: textoDeAvisoDePedido(id, pedido, { sinStock: true }) });
      return "pagado sin stock";
    }
  });
}
