// Tienda del Drop 00: aparece solo si la API dice que la venta está abierta (VENTA_ABIERTA=1 en el servidor).
// El navegador solo manda qué quiere y a dónde: el precio lo calcula el servidor, y el pago se hace en Mercado Pago.
import { negocio } from './negocio.js';
import { fotoDe } from './fotos.js';
import { TOPE_POR_LINEA, ajustarCarrito, maximoParaSumar } from './stock-carrito.js';
import { descripcionOpciones, mensajePedido } from './pedido-whatsapp.js';

const enlaceWhatsApp = mensaje => `https://wa.me/${negocio.whatsapp.numero}?text=${encodeURIComponent(mensaje)}`;
const pesos = n => `$${n.toLocaleString('es-AR')}`;
const COLORES = { gorra: ['negra', 'beige'], shaker: ['negro', 'claro'], medias: ['negro', 'hueso', 'beige'] };
const TALLES = { grande: 'Grande (37 al 40)', super: 'Súper (41 al 44)' };
const CAMPOS = ['gorra', 'shaker', 'medias', 'talle'];
const REQUEST_TIMEOUT_MS = 15000;

function el(tag, props = {}, ...hijos) {
  const nodo = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') nodo.className = v;
    else if (k.startsWith('on')) nodo.addEventListener(k.slice(2), v);
    else if (v === true) nodo.setAttribute(k, '');
    else if (v !== false && v !== null && v !== undefined) nodo.setAttribute(k, v);
  }
  nodo.append(...hijos.flat().filter(h => h !== null && h !== undefined && h !== false));
  return nodo;
}

async function pedirJson(url, opciones = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...opciones, signal: controller.signal });
    const datos = await res.json().catch(() => ({}));
    return { ok: res.ok, estado: res.status, datos };
  } finally {
    clearTimeout(timer);
  }
}

export async function iniciarTienda(apiUrl, alAbrir = () => {}) {
  const seccion = document.getElementById('tienda');
  if (!seccion) return;
  mostrarResultadoDePago();

  let estado;
  try {
    const r = await pedirJson(`${apiUrl}/api/programacion/ventas/estado`);
    if (!r.ok || !r.datos.abierta) return; // venta cerrada o API caída: la sección sigue oculta
    estado = r.datos;
  } catch {
    return;
  }

  const lista = document.getElementById('tienda-lista');
  const carritoEl = document.getElementById('tienda-carrito');
  const form = document.getElementById('tienda-form');
  const mensaje = document.getElementById('tienda-msg');
  const botonPagar = document.getElementById('tienda-pagar');
  const botonWhatsApp = document.getElementById('tienda-whatsapp');
  const bloqueEnvio = document.getElementById('tienda-envio-datos');
  const opcionEnvio = document.getElementById('tienda-opcion-envio');
  const carrito = []; // { producto, nombre, precio, cantidad, gorra?, shaker? }
  let descuento = 0; // porcentaje del código aplicado (el servidor lo vuelve a calcular al pagar)
  const codigoBloque = document.getElementById('tienda-codigo-bloque');
  const codigoInput = document.getElementById('tienda-codigo');
  const codigoMsg = document.getElementById('tienda-codigo-msg');

  const notaRetiro = document.getElementById('tienda-retiro-nota');
  notaRetiro.replaceChildren(
    `Retirás ${negocio.retiro.horario}. Dirección: ${negocio.retiro.direccion}. El día y la hora los coordinamos por WhatsApp (${negocio.whatsapp.visible}): `,
    el('a', { href: enlaceWhatsApp('Hola! Compré en VOW y quiero coordinar el retiro.'), target: '_blank', rel: 'noopener noreferrer' }, 'escribinos'),
    '.'
  );
  if (!estado.envio) opcionEnvio.hidden = true;
  if (estado.codigos) codigoBloque.hidden = false;
  const consulta = document.getElementById('tienda-consulta');
  if (estado.consultaCodigo) consulta.hidden = false;

  let refrescadores = []; // uno por producto: ajusta cantidad máxima y botón según stock y carrito
  function dibujarCarrito() {
    carritoEl.replaceChildren();
    if (!carrito.length) {
      carritoEl.append(el('p', { class: 'tienda__vacio' }, 'Todavía no sumaste nada.'));
    } else {
      const total = carrito.reduce((a, l) => a + l.precio * l.cantidad, 0);
      carritoEl.append(
        el('ul', { class: 'tienda__lineas' }, carrito.map((l, i) => el('li', {},
          el('span', {}, `${l.cantidad} × ${l.nombre}${descripcionOpciones(l)}`),
          el('span', {}, pesos(l.precio * l.cantidad)),
          el('button', { type: 'button', class: 'tienda__quitar', 'aria-label': `Quitar ${l.nombre}`, onclick: () => { carrito.splice(i, 1); dibujarCarrito(); } }, 'Quitar')))),
        ...(descuento ? [el('p', { class: 'tienda__total' }, el('span', {}, `Descuento VOW (${descuento}%)`), el('strong', {}, `− ${pesos(total - carrito.reduce((a, l) => a + Math.round(l.precio * (100 - descuento) / 100) * l.cantidad, 0))}`))] : []),
        el('p', { class: 'tienda__total' }, el('span', {}, 'Productos'), el('strong', {}, pesos(descuento ? carrito.reduce((a, l) => a + Math.round(l.precio * (100 - descuento) / 100) * l.cantidad, 0) : total))),
        el('p', { class: 'tienda__nota' }, 'El envío, si lo elegís, se suma al pagar.')
      );
    }
    botonPagar.disabled = carrito.length === 0;
    botonWhatsApp.disabled = carrito.length === 0;
    for (const refrescar of refrescadores) refrescar(); // lo que queda para sumar depende de lo que ya está en el carrito
  }

  // Se dibuja de nuevo cada vez que llega un estado (al cargar y en vivo). Se conserva lo que la persona ya eligió.
  function dibujarProductos() {
    const elegido = {};
    for (const s of lista.querySelectorAll('select[data-producto]')) elegido[`${s.dataset.producto}:${s.name}`] = s.value;
    const cantidades = {};
    for (const c of lista.querySelectorAll('input[data-producto]')) cantidades[c.dataset.producto] = c.value;
    lista.replaceChildren();
    refrescadores = [];
    for (const p of estado.productos) {
      const selects = p.pide.flatMap(grupo => {
        const hayColor = (color) => (grupo === 'medias' ? Object.values(estado.colores.medias[color]).some(Boolean) : estado.colores[grupo][color]);
        const etiqueta = { gorra: 'la gorra', shaker: 'el shaker', medias: 'las medias' }[grupo];
        const select = el('select', { 'aria-label': `Color de ${etiqueta}`, name: grupo, 'data-producto': p.id },
          COLORES[grupo].map(color => el('option', { value: color, disabled: !hayColor(color) }, hayColor(color) ? color : `${color} (agotado)`)));
        const primero = COLORES[grupo].find(hayColor);
        if (primero) select.value = primero;
        const previo = elegido[`${p.id}:${grupo}`];
        if (previo && hayColor(previo)) select.value = previo;
        if (grupo !== 'medias') return [select];
        // Talle: solo los que quedan en el color elegido
        const talle = el('select', { 'aria-label': 'Talle de las medias', name: 'talle', 'data-producto': p.id });
        const dibujarTalles = () => {
          const previoTalle = talle.value || elegido[`${p.id}:talle`];
          talle.replaceChildren(...Object.keys(TALLES).map(t => {
            const hay = Boolean(estado.colores.medias[select.value]?.[t]);
            return el('option', { value: t, disabled: !hay }, hay ? TALLES[t] : `${TALLES[t]} (agotado)`);
          }));
          const libre = Object.keys(TALLES).find(t => estado.colores.medias[select.value]?.[t]);
          talle.value = previoTalle && estado.colores.medias[select.value]?.[previoTalle] ? previoTalle : (libre ?? 'grande');
        };
        dibujarTalles();
        select.addEventListener('change', () => { dibujarTalles(); talle.dispatchEvent(new Event('change')); });
        return [select, talle];
      });
      const cantidad = el('input', { type: 'number', min: '1', max: String(TOPE_POR_LINEA), value: cantidades[p.id] || '1', 'data-producto': p.id, 'aria-label': `Cantidad de ${p.nombre}` });
      const agregar = el('button', {
        type: 'button', class: 'tienda__agregar', disabled: !p.disponible,
        onclick: () => {
          const colores = Object.fromEntries(selects.map(s => [s.name, s.value]));
          const tope = maximoParaSumar(p, colores, estado.maximos, carrito, estado.productos);
          const n = Number(cantidad.value);
          if (tope < 1) { refrescar(); return; }
          if (!Number.isInteger(n) || n < 1) { cantidad.value = '1'; return; }
          const sumar = Math.min(n, tope); // nunca más de lo que queda
          const linea = { producto: p.id, nombre: p.nombre, precio: p.precio, cantidad: sumar, ...colores };
          const igual = carrito.find(l => l.producto === linea.producto && CAMPOS.every(c => l[c] === linea[c]));
          if (igual) igual.cantidad += sumar;
          else carrito.push(linea);
          dibujarCarrito();
        }
      }, p.disponible ? 'Sumar' : 'Agotado');
      // Cuánto se puede sumar ahora de este producto, con estos colores y lo que ya hay en el carrito
      function refrescar() {
        const colores = Object.fromEntries(selects.map(s => [s.name, s.value]));
        const tope = maximoParaSumar(p, colores, estado.maximos, carrito, estado.productos);
        cantidad.max = String(Math.max(1, tope));
        if (Number(cantidad.value) > tope && tope >= 1) cantidad.value = String(tope);
        agregar.disabled = tope < 1;
        agregar.textContent = tope >= 1 ? 'Sumar' : (p.disponible ? 'Ya sumaste todo lo que hay' : 'Agotado');
      }
      for (const s of selects) s.addEventListener('change', refrescar);
      refrescadores.push(refrescar);
      // Foto del producto: cambia con el color elegido (en los packs, la del primer producto)
      const grupoFoto = p.pide[0];
      const selectFoto = selects.find(s => s.name === grupoFoto);
      const foto = el('img', { class: 'tienda__foto', alt: '', width: '72', height: '96', loading: 'lazy', decoding: 'async' });
      const ponerFoto = () => { const src = fotoDe(grupoFoto, selectFoto?.value); if (src) foto.src = src; else foto.hidden = true; };
      ponerFoto();
      selectFoto?.addEventListener('change', ponerFoto);
      lista.append(el('li', { class: 'tienda__producto' },
        el('div', { class: 'tienda__titulo' }, foto, el('div', {}, el('h3', {}, p.nombre), el('p', { class: 'tienda__precio' }, pesos(p.precio)))),
        el('div', { class: 'tienda__opciones' }, selects, cantidad, agregar)));
    }
  }
  dibujarProductos();
  for (const refrescar of refrescadores) refrescar();

  // En vivo: el servidor avisa apenas cambia el stock (venta, Almacén, bot o un pedido que aparta unidades). Si se corta, el navegador reconecta solo.
  if ('EventSource' in window) {
    try {
      const vivo = new EventSource(`${apiUrl}/api/programacion/ventas/eventos`);
      vivo.addEventListener('estado', (e) => {
        try {
          const nuevo = JSON.parse(e.data);
          if (!nuevo.abierta) return;
          estado = nuevo;
          const recortado = ajustarCarrito(carrito, estado.productos, estado.maximos);
          dibujarProductos();
          dibujarCarrito();
          mensaje.textContent = recortado ? 'Cambió el stock mientras elegías: ajustamos tu carrito a lo que queda.' : mensaje.textContent;
        } catch { /* un mensaje roto no tira la tienda */ }
      });
    } catch { /* sin stream queda el estado de cuando cargó la página; al pagar el servidor revalida */ }
  }

  codigoInput.addEventListener('input', () => { descuento = 0; codigoMsg.textContent = ''; dibujarCarrito(); });
  document.getElementById('tienda-codigo-aplicar').addEventListener('click', async () => {
    const codigo = codigoInput.value.trim();
    if (!codigo) { codigoMsg.textContent = 'Escribí tu código.'; return; }
    codigoMsg.textContent = 'Revisando…';
    try {
      const r = await pedirJson(`${apiUrl}/api/programacion/ventas/codigo`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codigo }) });
      descuento = r.ok ? Number(r.datos.porcentaje) || 0 : 0;
      codigoMsg.textContent = r.ok ? `Listo: ${descuento}% de descuento en los productos.` : (r.datos.error || 'No pudimos revisar el código.');
    } catch {
      codigoMsg.textContent = 'No pudimos conectar. Probá de nuevo.';
    }
    dibujarCarrito();
  });

  // "Consultá tu código": quien se anotó ve su código acá mismo y lo aplica con un toque
  document.getElementById('tienda-consulta-ver').addEventListener('click', async () => {
    const email = document.getElementById('tienda-consulta-email').value.trim();
    const msg = document.getElementById('tienda-consulta-msg');
    if (!email) { msg.textContent = 'Escribí tu mail.'; return; }
    msg.textContent = 'Buscando…';
    try {
      const r = await pedirJson(`${apiUrl}/api/programacion/ventas/mi-codigo`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
      if (!r.ok) { msg.textContent = r.datos.error || 'No pudimos buscar tu código.'; return; }
      codigoInput.value = r.datos.codigo;
      msg.textContent = `Tu código es ${r.datos.codigo} (${r.datos.porcentaje}% de descuento). Ya lo pusimos arriba: tocá Aplicar.`;
    } catch {
      msg.textContent = 'No pudimos conectar. Probá de nuevo.';
    }
  });

  form.addEventListener('change', () => {
    const envio = form.elements.entrega.value === 'envio';
    bloqueEnvio.hidden = !envio;
    notaRetiro.hidden = envio;
  });

  // Alternativa al pago online: abre WhatsApp con el pedido ya escrito. El stock y el precio los confirmamos por chat.
  botonWhatsApp.addEventListener('click', () => {
    if (!carrito.length) return;
    const texto = mensajePedido({
      lineas: carrito,
      descuento,
      codigo: codigoInput.value.trim(),
      entrega: form.elements.entrega.value,
      nombre: form.elements.nombre.value
    });
    window.open(enlaceWhatsApp(texto), '_blank', 'noopener,noreferrer');
  });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (botonPagar.disabled || !carrito.length) return;
    // Aceptación expresa de términos, reembolsos y privacidad antes de pagar
    const aceptoTerminos = document.getElementById('tienda-consent');
    if (!aceptoTerminos.checked) {
      mensaje.textContent = 'Tildá la casilla para aceptar los términos y condiciones antes de pagar.';
      aceptoTerminos.focus();
      return;
    }
    const datos = new FormData(form);
    const envio = datos.get('entrega') === 'envio';
    const cuerpo = {
      items: carrito.map(({ producto, cantidad, gorra, shaker, medias, talle }) => ({ producto, cantidad, ...(gorra ? { gorra } : {}), ...(shaker ? { shaker } : {}), ...(medias ? { medias } : {}), ...(talle ? { talle } : {}) })),
      ...(String(datos.get('codigo') ?? '').trim() ? { codigo: String(datos.get('codigo')).trim() } : {}),
      comprador: { nombre: datos.get('nombre'), email: datos.get('email'), telefono: datos.get('telefono') },
      entrega: envio ? { tipo: 'envio', cp: datos.get('cp'), calle: datos.get('calle'), numero: datos.get('numero'), piso: datos.get('piso'), localidad: datos.get('localidad'), provincia: datos.get('provincia') } : { tipo: 'retiro' }
    };
    botonPagar.disabled = true;
    form.setAttribute('aria-busy', 'true');
    mensaje.textContent = 'Preparando el pago…';
    try {
      const r = await pedirJson(`${apiUrl}/api/programacion/ventas/pedidos`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
      if (r.ok && /^https:\/\/[^\s]+$/.test(r.datos.link ?? '')) {
        window.location.assign(r.datos.link); // el pago se hace en Mercado Pago
        return;
      }
      mensaje.textContent = r.datos.error || 'No pudimos armar el pedido. Probá de nuevo en un rato.';
    } catch {
      mensaje.textContent = 'No pudimos conectar. Revisá tu conexión y probá de nuevo.';
    }
    form.removeAttribute('aria-busy');
    botonPagar.disabled = carrito.length === 0;
  });

  dibujarCarrito();
  seccion.hidden = false;
  alAbrir();
}

// Mercado Pago devuelve al comprador a /?pago=ok|pendiente|error
function mostrarResultadoDePago() {
  const pago = new URLSearchParams(location.search).get('pago');
  const textos = {
    ok: 'Pago recibido. Te mandamos un mail con tu pedido. Para coordinar la entrega, escribinos por WhatsApp.',
    pendiente: 'Tu pago está pendiente de confirmación. Cuando se acredite, te escribimos.',
    error: 'No se pudo completar el pago. No se te cobró nada: podés intentar de nuevo.'
  };
  const aviso = document.getElementById('tienda-aviso');
  if (aviso && textos[pago]) {
    aviso.textContent = textos[pago];
    if (pago === 'ok') {
      aviso.append(' ', el('a', { href: enlaceWhatsApp('Hola! Acabo de comprar en VOW y quiero coordinar la entrega.'), target: '_blank', rel: 'noopener noreferrer' }, `Escribinos al ${negocio.whatsapp.visible}`), '.');
    }
    aviso.hidden = false;
  }
}
