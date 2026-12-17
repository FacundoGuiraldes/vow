// El mail con el código de descuento, con el diseño de VOW (negro, hueso y beige; tipografía de la marca con respaldo para los programas de mail).
// Se manda desde la cuenta de Gmail de VOW por SMTP. Los programas de mail no leen CSS externo ni SVG: todo va en línea y el logo es un PNG de la landing.
import nodemailer from "nodemailer";

const escapar = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const FECHA = new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "long", timeZone: "America/Argentina/Buenos_Aires" });

export function armarMail({ codigo, porcentaje, vence, urlLanding, contacto, prueba = false, drop = "00", recordatorio = false }) {
  const hasta = vence ? FECHA.format(new Date(vence)) : null;
  const url = `${urlLanding.replace(/\/$/, "")}/#tienda`;
  const logo = `${urlLanding.replace(/\/$/, "")}/assets/logo-mail.png`;
  const lanzamiento = drop === "00"; // el mail del Drop 00 también anuncia el lanzamiento de VOW
  const asunto = recordatorio ? "Tu código de VOW sigue disponible" : lanzamiento ? "Ya abrió VOW: tu código para el Drop 00" : `Tu código para el Drop ${drop} de VOW`;
  // Del segundo drop en adelante el beneficio es para quienes estaban en la lista antes del primero
  const motivo = drop === "00" ? "Te anotaste en la lista de espera de VOW" : "Te anotaste en la lista de espera de VOW antes del lanzamiento del Drop 00";
  const titulo = "'Unbounded','Arial Black',Arial,Helvetica,sans-serif";
  const cuerpo = "'Space Grotesk',Arial,Helvetica,sans-serif";
  const mono = "'Space Mono','Courier New',monospace";
  const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title>${escapar(asunto)}</title></head>
<body style="margin:0;padding:0;background:#0A0A0A;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#0A0A0A;"><tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="560" cellspacing="0" cellpadding="0" style="width:100%;max-width:560px;background:#0A0A0A;">
${prueba ? `<tr><td style="font-family:${mono};font-size:12px;color:#CDBFA6;border:1px dashed #8C8378;padding:10px 12px;">Esto es una prueba: el código de abajo es de muestra y no sirve para comprar.</td></tr><tr><td style="height:20px;"></td></tr>` : ""}
<tr><td style="padding:0 0 28px 0;"><img src="${escapar(logo)}" width="72" height="72" alt="VOW" style="display:block;border:0;border-radius:14px;"></td></tr>
<tr><td style="font-family:${mono};font-size:12px;letter-spacing:3px;color:#8C8378;padding-bottom:14px;text-transform:uppercase;">${recordatorio ? "Lista de espera" : lanzamiento ? "Lanzamiento de VOW" : `Drop ${drop} · lista de espera`}</td></tr>
<tr><td style="font-family:${titulo};font-weight:900;font-size:32px;line-height:1.1;color:#ECE8E1;padding-bottom:20px;text-transform:uppercase;">${recordatorio ? "Tu código<br>sigue<br>disponible" : lanzamiento ? "Ya abrió<br>el Drop 00" : `Tu código<br>para el<br>Drop ${drop}`}</td></tr>
<tr><td style="font-family:${cuerpo};font-size:16px;line-height:1.6;color:#CDBFA6;padding-bottom:28px;">${recordatorio ? `Te anotaste en la lista de espera de VOW y todavía no usaste tu código personal. Es el mismo que ya recibiste, y sigue vigente. Te da un <strong style="color:#ECE8E1;">${porcentaje}% de descuento</strong> en tu compra.<br><br>Este es tu código:` : `${lanzamiento ? `Hoy lanzamos VOW. El Drop 00, nuestro primer drop, ya está disponible en la tienda: gorras, medias y shakers.<br><br>` : ""}${motivo}, y por eso tenés un <strong style="color:#ECE8E1;">${porcentaje}% de descuento</strong> en tu compra del Drop ${drop}. Este es tu código:`}</td></tr>
<tr><td style="padding-bottom:28px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #ECE8E1;"><tr><td align="center" style="padding:22px 12px;">
<div style="font-family:${mono};font-size:11px;letter-spacing:3px;color:#8C8378;padding-bottom:10px;text-transform:uppercase;">Tu código</div>
<div style="font-family:${mono};font-weight:700;font-size:30px;letter-spacing:4px;color:#ECE8E1;">${escapar(codigo)}</div>
</td></tr></table></td></tr>
<tr><td style="padding-bottom:30px;"><table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="background:#ECE8E1;"><a href="${escapar(url)}" style="display:inline-block;padding:16px 28px;font-family:${titulo};font-weight:800;font-size:13px;letter-spacing:2px;color:#0A0A0A;text-decoration:none;text-transform:uppercase;">Ir a la tienda</a></td></tr></table></td></tr>
<tr><td style="font-family:${cuerpo};font-size:14px;line-height:1.7;color:#CDBFA6;padding-bottom:24px;border-top:1px solid #1A1A1A;padding-top:24px;">
<strong style="color:#ECE8E1;">Cómo usarlo:</strong> armá tu pedido en la tienda, pegá el código en el campo <em>Código de descuento</em> y vas a ver el precio final antes de pagar.<br><br>
Es personal y de un solo uso${hasta ? `, y vale hasta el <strong style="color:#ECE8E1;">${escapar(hasta)}</strong>` : ""}. El descuento aplica a los productos; el envío no lleva descuento.</td></tr>
<tr><td style="font-family:${mono};font-size:11px;line-height:1.7;color:#8C8378;border-top:1px solid #1A1A1A;padding-top:20px;">Recibís este mail porque te anotaste en la lista de espera de VOW. Si no querés recibir más, escribinos a <a href="mailto:${escapar(contacto)}?subject=Baja" style="color:#CDBFA6;">${escapar(contacto)}</a> y te damos de baja.<br><br>VOW · Argentina</td></tr>
</table></td></tr></table></body></html>`;
  const texto = [
    ...(prueba ? ["Esto es una prueba: el código de abajo es de muestra y no sirve para comprar.", ""] : []),
    recordatorio ? "VOW · Tu código sigue disponible" : lanzamiento ? "VOW · Ya abrió el Drop 00" : `VOW · Drop ${drop}`,
    ``,
    ...(recordatorio ? ["Te anotaste en la lista de espera de VOW y todavía no usaste tu código personal. Es el mismo que ya recibiste, y sigue vigente." + ` Te da un ${porcentaje}% de descuento en tu compra.`, ""] : []),
    ...(lanzamiento && !recordatorio ? ["Hoy lanzamos VOW. El Drop 00, nuestro primer drop, ya está disponible en la tienda: gorras, medias y shakers.", ""] : []),
    ...(recordatorio ? [] : [`${motivo}. Por eso tenés un ${porcentaje}% de descuento en tu compra del Drop ${drop}.`, ``]),
    `Tu código: ${codigo}`,
    ``,
    `Cómo usarlo: armá tu pedido en ${url}, pegá el código en el campo "Código de descuento" y vas a ver el precio final antes de pagar.`,
    `Es personal y de un solo uso${hasta ? `, y vale hasta el ${hasta}` : ""}. El descuento aplica a los productos; el envío no lleva descuento.`,
    ``,
    `Recibís este mail porque te anotaste en la lista de espera de VOW. Si no querés recibir más, escribinos a ${contacto} y te damos de baja.`,
  ].join("\n");
  return { asunto, html, texto };
}

// Cuenta de Gmail con "contraseña de aplicación" (no la contraseña normal)
export function crearTransporteGmail({ usuario, clave }) {
  if (!usuario || !clave) throw new Error("Faltan MAIL_USUARIO o MAIL_CLAVE_APP.");
  // Con tiempos de espera cortos: si el servidor no puede llegar a Gmail (por ejemplo, el hosting bloquea el puerto de correo) falla en segundos con un motivo claro, en vez de quedar colgado
  const transporte = nodemailer.createTransport({ service: "gmail", auth: { user: usuario, pass: clave }, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 });
  return {
    desde: `VOW <${usuario}>`,
    contacto: usuario,
    enviar: async ({ para, asunto, html, texto }) => {
      try {
        return await transporte.sendMail({ from: `VOW <${usuario}>`, to: para, subject: asunto, html, text: texto, headers: { "List-Unsubscribe": `<mailto:${usuario}?subject=Baja>` } });
      } catch (error) {
        throw new Error(explicarErrorDeCorreo(error));
      }
    },
  };
}

// Gmail por la API de Google (internet normal, puerto 443): sale igual desde la cuenta de Gmail de VOW, pero funciona en hostings que bloquean el correo saliente (SMTP).
// Necesita un cliente OAuth de Google Cloud y un "refresh token" con permiso solo para enviar (gmail.send).
export function crearTransporteGmailApi({ usuario, clientId, clientSecret, refreshToken, fetchFn = fetch, ahora = () => Date.now() }) {
  if (!usuario || !clientId || !clientSecret || !refreshToken) throw new Error("Faltan MAIL_USUARIO, GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET o GMAIL_REFRESH_TOKEN.");
  const armador = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: "unix" });
  let acceso = { token: null, vence: 0 };

  async function tokenDeAcceso() {
    if (acceso.token && acceso.vence - 60_000 > ahora()) return acceso.token;
    const r = await fetchFn("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }),
      signal: AbortSignal.timeout(15_000),
    });
    const datos = await r.json().catch(() => ({}));
    if (!r.ok || !datos.access_token) throw Object.assign(new Error(`Google no dio permiso para enviar (${datos.error ?? r.status}). Hay que generar de nuevo el refresh token.`), { sinPermiso: true });
    acceso = { token: datos.access_token, vence: ahora() + (Number(datos.expires_in) || 3600) * 1000 };
    return acceso.token;
  }

  return {
    desde: `VOW <${usuario}>`,
    contacto: usuario,
    enviar: async ({ para, asunto, html, texto }) => {
      const { message } = await armador.sendMail({ from: `VOW <${usuario}>`, to: para, subject: asunto, html, text: texto, headers: { "List-Unsubscribe": `<mailto:${usuario}?subject=Baja>` } });
      const respuesta = await fetchFn("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
        method: "POST",
        headers: { Authorization: `Bearer ${await tokenDeAcceso()}`, "Content-Type": "application/json" },
        body: JSON.stringify({ raw: message.toString("base64url") }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!respuesta.ok) {
        const detalle = await respuesta.json().catch(() => ({}));
        throw new Error(`Gmail no aceptó el mail (${respuesta.status}${detalle?.error?.message ? `: ${String(detalle.error.message).slice(0, 100)}` : ""}).`);
      }
      return respuesta.json();
    },
  };
}

// Traduce los errores de nodemailer a algo que se pueda actuar sobre
export function explicarErrorDeCorreo(error) {
  const codigo = error?.code ?? "";
  if (codigo === "EAUTH" || error?.responseCode === 535) return "Gmail rechazó el usuario o la contraseña de aplicación (revisá MAIL_USUARIO y MAIL_CLAVE_APP, sin espacios).";
  if (["ETIMEDOUT", "ECONNECTION", "ESOCKET", "ECONNREFUSED", "ENETUNREACH", "EHOSTUNREACH"].includes(codigo)) return "No se pudo conectar con Gmail desde el servidor (¿el hosting bloquea el correo saliente?). Código: " + codigo;
  return String(error?.message ?? error).slice(0, 160);
}
