// Arma el texto del pedido para mandarlo por WhatsApp. Funciones puras: se prueban desde src/pagos.
// linea del carrito: { nombre, precio, cantidad, gorra?, shaker?, medias?, talle? }

// Mensaje del botón fijo cuando todavía no hay nada en el carrito
export const MENSAJE_CONSULTA = '¡Hola VOW! Tengo una consulta.';

const pesos = (n) => `$${n.toLocaleString('es-AR')}`;

// "(negra)", "(hueso, talle grande)"...
export function descripcionOpciones(l) {
  const partes = [l.gorra && `gorra ${l.gorra}`, l.shaker && `shaker ${l.shaker}`, l.medias && `medias ${l.medias}`].filter(Boolean);
  for (const g of ['remera', 'bermuda', 'musculosa']) if (l[g]) partes.push(`${g} ${String(l[g]).replace('-', ' ')} ${String(l[`talle_${g}`] ?? '').toUpperCase()}`.trim());
  if (l.talle) partes.push(`talle ${l.talle === 'super' ? 'súper' : l.talle}`);
  return partes.length ? ` (${partes.join(', ')})` : '';
}

// Precio unitario con el descuento (porcentaje) aplicado, redondeado igual que el carrito
export const precioConDescuento = (precio, descuento) => (descuento ? Math.round((precio * (100 - descuento)) / 100) : precio);

// Un pack lleva "Pack" al principio del nombre; las medias por cantidad no cuentan
export const esPack = (nombre) => /^pack\b/i.test(String(nombre ?? ''));

// Precio unitario de una línea: con "solo packs" el descuento solo toca los packs
export const precioDeLinea = (l, descuento, soloPacks = false) => precioConDescuento(l.precio, !soloPacks || esPack(l.nombre) ? descuento : 0);

export function totalProductos(lineas, descuento = 0, soloPacks = false) {
  return lineas.reduce((a, l) => a + precioDeLinea(l, descuento, soloPacks) * l.cantidad, 0);
}

export function mensajePedido({ lineas, descuento = 0, soloPacks = false, codigo = '', entrega = 'retiro', nombre = '' }) {
  const filas = lineas.map((l) => `• ${l.cantidad} × ${l.nombre}${descripcionOpciones(l)}`);
  const total = totalProductos(lineas, descuento, soloPacks);
  const textoTotal = descuento && codigo
    ? `Total estimado: ${pesos(total)} (con el código ${codigo}, ${descuento}% de descuento${soloPacks ? ' en los packs' : ''})`
    : `Total estimado: ${pesos(total)}`;
  const nombreLimpio = String(nombre ?? '').trim().slice(0, 80);
  return [
    '¡Hola VOW! Quiero hacer este pedido:',
    '',
    ...filas,
    '',
    textoTotal,
    `Entrega: ${entrega === 'envio' ? 'envío a domicilio (me pasás el costo)' : 'retiro en persona (Olivos)'}`,
    ...(nombreLimpio ? [`Nombre: ${nombreLimpio}`] : []),
    '',
    '¿Me confirmás stock y cómo pago?'
  ].join('\n');
}
