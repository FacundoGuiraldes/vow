// Códigos de descuento de un solo uso, uno por persona de la lista de espera.
//   asegurarCodigos  crea el código de cada email (si ya tenía, devuelve el mismo)
//   validar          dice si un código se puede usar y cuánto descuenta
//   reservar         lo aparta mientras alguien paga, para que dos pedidos no usen el mismo
//   consumir         lo marca como usado cuando el pago se aprueba
// El estado vive en la misma base que el resto del sistema (repo.leerEstado / guardarEstado).
import { randomInt } from "node:crypto";

const CLAVE = "descuentos";
const LETRAS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // sin I, L, O, 0, 1: no se confunden al copiarlas
const HORAS_RESERVA = 2;

export class ErrorCodigo extends Error {
  constructor(mensaje, estado = 400) {
    super(mensaje);
    this.estado = estado;
  }
}

// "vow-k7p2q9", "VOW K7P2Q9" y "K7P2Q9" son el mismo código
export const normalizarCodigo = (texto) => {
  const limpio = String(texto ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return limpio.length === 9 && limpio.startsWith("VOW") ? limpio.slice(3) : limpio;
};
export const formatoCodigo = (cuerpo) => `VOW-${cuerpo}`;
const generar = () => Array.from({ length: 6 }, () => LETRAS[randomInt(LETRAS.length)]).join("");

let cola = Promise.resolve();
const enCola = (trabajo) => {
  const turno = cola.then(trabajo);
  cola = turno.catch(() => {});
  return turno;
};

async function leer(repo) {
  const g = await repo.leerEstado(CLAVE);
  return { codigos: g && typeof g.codigos === "object" && g.codigos ? g.codigos : {} };
}
const guardar = (repo, estado) => repo.guardarEstado(CLAVE, estado);

// Cada código pertenece a un drop: el del Drop 00 deja de servir cuando se abre el siguiente. Los códigos viejos, sin drop, son del 00.
const dropDe = (c) => c.drop ?? "00";

export function crearGestorCodigos({ repo, ahora = () => Date.now(), dropActual = "00" }) {
  const delDrop = (c) => dropDe(c) === dropActual;
  return {
    dropActual,
    // emails: lista de emails. Devuelve { email: { codigo: "VOW-XXXXXX", vence } }. Los que ya tenían código lo conservan (con su vencimiento).
    asegurarCodigos: ({ emails, porcentaje, venceEn }) => enCola(async () => {
      const estado = await leer(repo);
      const porEmail = new Map(Object.entries(estado.codigos).filter(([, c]) => delDrop(c) && !c.publico).map(([cuerpo, c]) => [c.email, cuerpo]));
      const resultado = {};
      let cambio = false;
      for (const email of emails) {
        let cuerpo = porEmail.get(email);
        if (!cuerpo) {
          do cuerpo = generar(); while (estado.codigos[cuerpo]);
          estado.codigos[cuerpo] = { email, drop: dropActual, porcentaje, creado: new Date(ahora()).toISOString(), vence: venceEn ?? null };
          porEmail.set(email, cuerpo);
          cambio = true;
        }
        resultado[email] = { codigo: formatoCodigo(cuerpo), vence: estado.codigos[cuerpo].vence };
      }
      if (cambio) await guardar(repo, estado);
      return resultado;
    }),

    // Código público (el mismo para todos, con vencimiento): no se gasta al usarlo, solo cuenta cuántas veces se usó.
    // Se puede volver a llamar con otro porcentaje o vencimiento: actualiza el código sin perder el conteo de usos.
    asegurarPublico: ({ codigo, porcentaje, venceEn = null, soloPacks = false }) => enCola(async () => {
      const cuerpo = normalizarCodigo(codigo);
      if (cuerpo.length < 4 || cuerpo.length === 6) throw new ErrorCodigo("El código público tiene que tener 4 o más letras o números y no 6 (los códigos personales tienen 6).");
      const estado = await leer(repo);
      const previo = estado.codigos[cuerpo];
      if (previo && !previo.publico) throw new ErrorCodigo("Ese código ya es personal de alguien de la lista de espera.");
      estado.codigos[cuerpo] = { publico: true, drop: dropActual, porcentaje, soloPacks, vence: venceEn, usos: previo?.usos ?? 0, creado: previo?.creado ?? new Date(ahora()).toISOString() };
      await guardar(repo, estado);
      return { codigo: cuerpo, porcentaje, soloPacks, vence: venceEn };
    }),

    marcarEnviado: (email, cuando = ahora()) => enCola(async () => {
      const estado = await leer(repo);
      const cuerpo = Object.keys(estado.codigos).find((k) => estado.codigos[k].email === email && delDrop(estado.codigos[k]));
      if (!cuerpo) return;
      estado.codigos[cuerpo].enviado = new Date(cuando).toISOString();
      await guardar(repo, estado);
    }),

    // Recordatorio: renueva el vencimiento de los códigos sin usar de los emails pedidos y los marca como recordados.
    // Los usados no se tocan. Devuelve { email: { codigo, vence } } solo de los que se renovaron.
    renovar: ({ emails, venceEn }) => enCola(async () => {
      const estado = await leer(repo);
      const pedidos = new Set(emails);
      const resultado = {};
      for (const [cuerpo, c] of Object.entries(estado.codigos)) {
        if (!delDrop(c) || c.usadoPor || !pedidos.has(c.email)) continue;
        c.vence = venceEn;
        c.renovado = new Date(ahora()).toISOString();
        resultado[c.email] = { codigo: formatoCodigo(cuerpo), vence: venceEn };
      }
      if (Object.keys(resultado).length) await guardar(repo, estado);
      return resultado;
    }),

    marcarRecordado: (email, cuando = ahora()) => enCola(async () => {
      const estado = await leer(repo);
      const cuerpo = Object.keys(estado.codigos).find((k) => estado.codigos[k].email === email && delDrop(estado.codigos[k]));
      if (!cuerpo) return;
      estado.codigos[cuerpo].recordado = new Date(cuando).toISOString();
      await guardar(repo, estado);
    }),

    // Emails con código ya usado, y emails ya recordados (para no repetir el recordatorio)
    emailsUsados: async () => new Set(Object.values((await leer(repo)).codigos).filter((c) => delDrop(c) && c.usadoPor).map((c) => c.email)),
    emailsRecordados: async () => new Set(Object.values((await leer(repo)).codigos).filter((c) => delDrop(c) && c.recordado).map((c) => c.email)),

    // Cuántos hay y en qué estado, sin mostrar los códigos
    resumen: async () => {
      const { codigos } = await leer(repo);
      const lista = Object.values(codigos).filter((c) => delDrop(c) && !c.publico);
      return { total: lista.length, enviados: lista.filter((c) => c.enviado).length, usados: lista.filter((c) => c.usadoPor).length };
    },

    // Para mostrar el código sin gastarlo: { usado, porcentaje, vence }
    estadoDe: async (codigo) => {
      const c = (await leer(repo)).codigos[normalizarCodigo(codigo)];
      return c ? { usado: Boolean(c.usadoPor), porcentaje: c.porcentaje, vence: c.vence } : { usado: false, porcentaje: 0, vence: null };
    },

    emailsConEnvio: async () => {
      const { codigos } = await leer(repo);
      return new Set(Object.values(codigos).filter((c) => delDrop(c) && c.enviado).map((c) => c.email));
    },

    // Devuelve { porcentaje, soloPacks } o lanza ErrorCodigo con un mensaje para mostrarle a quien compra
    validar: async (codigo, { pedidoId = null } = {}) => {
      const cuerpo = normalizarCodigo(codigo);
      const { codigos } = await leer(repo);
      return revisar(codigos[cuerpo], ahora(), pedidoId, dropActual);
    },

    reservar: (codigo, pedidoId) => enCola(async () => {
      const cuerpo = normalizarCodigo(codigo);
      const estado = await leer(repo);
      const c = estado.codigos[cuerpo];
      const { porcentaje, soloPacks } = revisar(c, ahora(), pedidoId, dropActual);
      if (c.publico) return { porcentaje, soloPacks }; // el público no se aparta: lo pueden usar todos a la vez
      c.reservadoPor = pedidoId;
      c.reservadoHasta = new Date(ahora() + HORAS_RESERVA * 3600_000).toISOString();
      await guardar(repo, estado);
      return { porcentaje, soloPacks };
    }),

    liberar: (codigo, pedidoId) => enCola(async () => {
      const estado = await leer(repo);
      const c = estado.codigos[normalizarCodigo(codigo)];
      if (c && !c.publico && c.reservadoPor === pedidoId && !c.usadoPor) {
        delete c.reservadoPor;
        delete c.reservadoHasta;
        await guardar(repo, estado);
      }
    }),

    consumir: (codigo, pedidoId) => enCola(async () => {
      const estado = await leer(repo);
      const c = estado.codigos[normalizarCodigo(codigo)];
      if (c?.publico) {
        c.usos = (c.usos ?? 0) + 1;
        await guardar(repo, estado);
        return true;
      }
      if (!c || c.usadoPor) return false;
      c.usadoPor = pedidoId;
      c.usadoEn = new Date(ahora()).toISOString();
      delete c.reservadoPor;
      delete c.reservadoHasta;
      await guardar(repo, estado);
      return true;
    }),
  };
}

function revisar(c, ahoraMs, pedidoId, dropActual) {
  if (!c) throw new ErrorCodigo("Ese código no existe. Revisá que esté bien escrito.");
  if (dropDe(c) !== dropActual) throw new ErrorCodigo(`Ese código era para el Drop ${dropDe(c)} y ya no se puede usar.`);
  if (c.vence && Date.parse(c.vence) < ahoraMs) throw new ErrorCodigo("Ese código venció.");
  if (c.publico) return { porcentaje: c.porcentaje, soloPacks: Boolean(c.soloPacks) };
  if (c.usadoPor) throw new ErrorCodigo("Ese código ya se usó.");
  if (c.reservadoPor && c.reservadoPor !== pedidoId && Date.parse(c.reservadoHasta) > ahoraMs) throw new ErrorCodigo("Ese código se está usando en otro pedido. Probá de nuevo en un rato.", 409);
  return { porcentaje: c.porcentaje, soloPacks: false };
}
