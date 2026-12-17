// Tienda del Drop 00: aparece solo si la API dice que la venta está abierta (VENTA_ABIERTA=1 en el servidor).
// El navegador solo manda qué quiere y a dónde: el precio lo calcula el servidor, y el pago se hace en Mercado Pago.
import { negocio } from './negocio.js';
import { diapositivas } from './fotos.js';
import { GRUPOS_ROPA, ajustarCarrito, maximoParaSumar } from './stock-carrito.js';
import { MENSAJE_CONSULTA, descripcionOpciones, esPack, mensajePedido, precioDeLinea, totalProductos } from './pedido-whatsapp.js';

const enlaceWhatsApp = mensaje => `https://wa.me/${negocio.whatsapp.numero}?text=${encodeURIComponent(mensaje)}`;
const pesos = n => `$${n.toLocaleString('es-AR')}`;
const COLORES = { gorra: ['negra', 'beige'], shaker: ['negro', 'claro'], medias: ['negro', 'hueso', 'beige'], remera: ['washed', 'beige'], bermuda: ['negra', 'crema'], musculosa: ['gris-topo', 'negra'] };
const TALLES = { grande: 'Grande (37 al 40)', super: 'Súper (41 al 44)' };
// Envío gratis a Vicente López: por código postal (mismos que en src/pagos/envio.js)
const CP_ENVIO_GRATIS = ['1636', '1638', '1602', '1604', '1637', '1605', '1603', '1606', '1607'];
const ZONAS_ENVIO_GRATIS = 'todo Vicente López (Olivos, Vicente López, Florida, Florida Oeste, La Lucila, Munro, Villa Martelli, Carapachay y Villa Adelina)';
const esEnvioGratis = (cp) => CP_ENVIO_GRATIS.includes(/\d{4}/.exec(String(cp ?? ''))?.[0] ?? '');
const TALLES_ROPA = ['m', 'l', 'xl', 'xxl']; // talles reales (grilla del proveedor); no hay S
const ETIQUETAS = { gorra: 'la gorra', shaker: 'el shaker', medias: 'las medias', remera: 'la remera', bermuda: 'la bermuda', musculosa: 'la musculosa' };
// Qué talles tiene cada grupo (las medias y la ropa) y en qué campo de la línea va el talle elegido
const tallesDe = (grupo) => (grupo === 'medias' ? Object.keys(TALLES) : GRUPOS_ROPA.includes(grupo) ? TALLES_ROPA : null);
const campoTalle = (grupo) => (grupo === 'medias' ? 'talle' : `talle_${grupo}`);
const textoTalle = (grupo, t) => (grupo === 'medias' ? TALLES[t] : t.toUpperCase());
const textoColor = (c) => c.replace('-', ' ');
const NO_ES_OPCION = ['producto', 'nombre', 'precio', 'cantidad'];
const mismaOpcion = (a, b) => Object.keys({ ...a, ...b }).filter(k => !NO_ES_OPCION.includes(k)).every(k => a[k] === b[k]);
// El precio de la tarjeta: el de lista más el recargo del color elegido (la remera washed cuesta $5.000 más)
const precioDe = (p, elegido) => p.precio + Object.entries(p.recargo ?? {}).reduce((a, [grupo, porColor]) => a + (porColor[elegido[grupo]] ?? 0), 0);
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

async function pedirJson(url, opciones = {}, tiempoMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), tiempoMs);
  try {
    const res = await fetch(url, { ...opciones, signal: controller.signal });
    const datos = await res.json().catch(() => ({}));
    return { ok: res.ok, estado: res.status, datos };
  } finally {
    clearTimeout(timer);
  }
}

// La API gratuita de Render tarda cerca de un minuto en despertar: se espera con un cargador a la vista y se reintenta.
const INTENTOS_ESTADO = 4;
const ESPERA_ESTADO_MS = 20000;

// Devuelve el estado de la venta, o null si la venta está cerrada o la API no respondió.
// `alCargar(texto)` pinta el mensaje del cargador; `alTerminar(fallo)` lo apaga.
async function consultarEstado(apiUrl, { alCargar, alTerminar }) {
  alCargar('Cargando la tienda…');
  const aviso = setTimeout(() => alCargar('Está tardando un poco. Seguimos.'), 6000);
  try {
    for (let intento = 0; intento < INTENTOS_ESTADO; intento++) {
      try {
        const r = await pedirJson(`${apiUrl}/api/programacion/ventas/estado`, {}, ESPERA_ESTADO_MS);
        if (r.ok) { alTerminar(false); return r.datos.abierta ? r.datos : null; } // respondió: abierta o cerrada
      } catch { /* sin respuesta todavía: se reintenta */ }
    }
  } finally {
    clearTimeout(aviso);
  }
  alTerminar(true);
  return null;
}

export async function iniciarTienda(apiUrl, alAbrir = () => {}) {
  const seccion = document.getElementById('tienda');
  if (!seccion) return;
  mostrarResultadoDePago();

  const carga = document.getElementById('hero-carga');
  const cargaTexto = document.getElementById('hero-carga-texto');
  const cargaReintentar = document.getElementById('hero-carga-reintentar');
  const cargador = {
    alCargar: (texto) => { cargaTexto.textContent = texto; cargaReintentar.hidden = true; carga.hidden = false; carga.classList.remove('hero-carga--fallo'); },
    alTerminar: (fallo) => {
      if (!fallo) { carga.hidden = true; return; }
      cargaTexto.textContent = 'No pudimos cargar la tienda.';
      cargaReintentar.hidden = false;
      carga.classList.add('hero-carga--fallo');
    },
  };
  cargaReintentar.onclick = () => iniciarTienda(apiUrl, alAbrir);

  const estado = await consultarEstado(apiUrl, cargador);
  if (!estado) return; // venta cerrada o API caída: la sección sigue oculta

  const lista = document.getElementById('tienda-lista');
  const listaPacks = document.getElementById('tienda-packs');
  const tituloPacks = document.getElementById('tienda-packs-titulo');
  const esDeSeccionPacks = (p) => /^pack\b/i.test(p.nombre) || /\bx\d+$/i.test(p.nombre); // los packs y las medias por cantidad van en su propia sección
  const carritoEl = document.getElementById('tienda-carrito');
  const form = document.getElementById('tienda-form');
  const mensaje = document.getElementById('tienda-msg');
  const botonPagar = document.getElementById('tienda-pagar');
  const bloqueEnvio = document.getElementById('tienda-envio-datos');
  const opcionEnvio = document.getElementById('tienda-opcion-envio');
  const carrito = []; // { producto, nombre, precio, cantidad, gorra?, shaker? }
  let descuento = 0; // porcentaje del código aplicado (el servidor lo vuelve a calcular al pagar)
  let soloPacks = false; // el código público vale solo para los packs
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
  document.getElementById('tienda-envio-nota').textContent = `Envío gratis en ${ZONAS_ENVIO_GRATIS}.`;
  const notaCp = document.getElementById('tienda-envio-cp-nota');
  form.elements.cp.addEventListener('input', () => {
    notaCp.textContent = esEnvioGratis(form.elements.cp.value) ? 'Tu envío es gratis. Coordinamos el día y la hora por WhatsApp.' : '';
  });
  if (estado.codigos) codigoBloque.hidden = false;
  const consulta = document.getElementById('tienda-consulta');
  if (estado.consultaCodigo) consulta.hidden = false;

  const barra = document.getElementById('tienda-barra');
  const barraResumen = document.getElementById('tienda-barra-resumen');
  const panel = document.getElementById('tienda-panel');
  // Con el pedido vacío la barra también se ve (mientras la tienda está en pantalla), para que se encuentre dónde queda el pedido
  let tiendaEnPantalla = false;
  const abrirPanel = () => {
    if (!carrito.length) { // vacío: lleva a las prendas en vez de abrir un panel sin nada
      const reducido = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      document.getElementById('tienda-lista')?.scrollIntoView({ behavior: reducido ? 'auto' : 'smooth', block: 'start' });
      return;
    }
    if (!panel.open) panel.showModal();
  };
  const cerrarPanel = () => { if (panel.open) panel.close(); };
  document.getElementById('tienda-abrir').addEventListener('click', abrirPanel);
  document.getElementById('tienda-cerrar').addEventListener('click', cerrarPanel);
  panel.addEventListener('click', e => { if (e.target === panel) cerrarPanel(); }); // tocar afuera cierra
  panel.addEventListener('close', () => dibujarCarrito());
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => { tiendaEnPantalla = e.isIntersecting; dibujarCarrito(); }, { threshold: 0.05 }).observe(document.getElementById('tienda'));
  }

  const eleccion = {}; // `${producto}:${grupo}` -> lo que la persona eligió (se conserva aunque cambie el stock)
  const hayColor = (grupo, color) => (tallesDe(grupo) ? Object.values(estado.colores[grupo]?.[color] ?? {}).some(Boolean) : Boolean(estado.colores[grupo]?.[color]));
  const colorDe = (p, grupo) => {
    const previo = eleccion[`${p.id}:${grupo}`];
    return previo && hayColor(grupo, previo) ? previo : (COLORES[grupo].find(c => hayColor(grupo, c)) ?? COLORES[grupo][0]);
  };
  const talleDe = (p, grupo) => {
    const previo = eleccion[`${p.id}:${campoTalle(grupo)}`];
    const hay = t => Boolean(estado.colores[grupo]?.[colorDe(p, grupo)]?.[t]);
    return previo && hay(previo) ? previo : (tallesDe(grupo).find(hay) ?? tallesDe(grupo)[0]);
  };
  const eleccionesDe = (p) => Object.fromEntries(p.pide.flatMap(grupo => (tallesDe(grupo) ? [[grupo, colorDe(p, grupo)], [campoTalle(grupo), talleDe(p, grupo)]] : [[grupo, colorDe(p, grupo)]])));
  const enPedido = (id) => carrito.filter(l => l.producto === id).reduce((a, l) => a + l.cantidad, 0);

  let refrescadores = []; // uno por tarjeta: pinta la elección, la foto y el botón según stock y pedido
  function dibujarCarrito() {
    carritoEl.replaceChildren();
    if (!carrito.length) {
      carritoEl.append(el('p', { class: 'tienda__vacio' }, 'Todavía no sumaste nada.'));
      cerrarPanel();
    } else {
      const total = totalProductos(carrito, descuento, soloPacks);
      const sinDescuento = totalProductos(carrito, 0);
      carritoEl.append(
        el('ul', { class: 'tienda__lineas' }, carrito.map((l, i) => {
          const producto = estado.productos.find(p => p.id === l.producto);
          const mas = el('button', { type: 'button', class: 'tienda__paso', 'aria-label': `Sumar una unidad de ${l.nombre}`, onclick: () => {
            if (producto && maximoParaSumar(producto, l, estado.maximos, carrito, estado.productos) >= 1) { l.cantidad += 1; dibujarCarrito(); }
          } }, '+');
          return el('li', {},
            el('span', { class: 'tienda__linea-nombre' }, `${l.nombre}${descripcionOpciones(l)}`),
            el('span', { class: 'tienda__cantidad' },
              el('button', { type: 'button', class: 'tienda__paso', 'aria-label': `Quitar una unidad de ${l.nombre}`, onclick: () => { if (l.cantidad > 1) l.cantidad -= 1; else carrito.splice(i, 1); dibujarCarrito(); } }, '−'),
              el('strong', { 'aria-label': `${l.cantidad} unidades` }, String(l.cantidad)),
              mas),
            el('span', { class: 'tienda__linea-precio' }, pesos(precioDeLinea(l, descuento, soloPacks) * l.cantidad)));
        })),
        ...(descuento ? [el('p', { class: 'tienda__total' }, el('span', {}, `Descuento VOW (${descuento}%${soloPacks ? ' en packs' : ''})`), el('strong', {}, `− ${pesos(sinDescuento - total)}`))] : []),
        el('p', { class: 'tienda__total' }, el('span', {}, 'Total productos'), el('strong', {}, pesos(total))),
        el('p', { class: 'tienda__nota' }, 'El envío, si lo elegís, se suma al pagar.')
      );
    }
    botonPagar.disabled = carrito.length === 0;
    // Barra fija con el resumen: solo con algo en el pedido y con el panel cerrado
    const unidades = carrito.reduce((a, l) => a + l.cantidad, 0);
    barra.hidden = panel.open || (carrito.length === 0 && !tiendaEnPantalla);
    barra.classList.toggle('tienda__barra--vacia', carrito.length === 0);
    document.getElementById('tienda-abrir').textContent = carrito.length ? 'Ver pedido' : 'Ver prendas';
    document.body.classList.toggle('tienda-con-barra', !barra.hidden);
    barraResumen.textContent = unidades ? `${unidades} ${unidades === 1 ? 'producto' : 'productos'} · ${pesos(totalProductos(carrito, descuento, soloPacks))}` : 'Pedido vacío. Tocá Agregar en una prenda.';
    for (const refrescar of refrescadores) refrescar(); // lo que queda para sumar depende de lo que ya está en el pedido
  }

  // Una fila de botones para elegir color o talle: se pinta en el lugar (sin rearmar) para no perder el foco
  function fila(etiqueta, opciones, actual, elegir, rotulo = null) {
    const botones = opciones.map(o => el('button', { type: 'button', class: 'chip', 'data-valor': o.valor, onclick: () => elegir(o.valor) }, o.texto));
    const pintar = () => {
      const valor = actual();
      botones.forEach((b, i) => {
        const o = opciones[i];
        const hay = o.hay();
        b.setAttribute('aria-pressed', String(o.valor === valor));
        b.disabled = !hay;
        b.textContent = hay ? o.texto : `${o.texto} · agotado`;
      });
    };
    return { nodo: el('div', { class: 'tienda__fila', role: 'group', 'aria-label': etiqueta }, rotulo ? el('span', { class: 'tienda__rotulo', 'aria-hidden': 'true' }, rotulo) : null, botones), pintar };
  }

  // Galería de una tarjeta: pista con deslizamiento (scroll-snap) y miniaturas. Se rearma solo si cambian las fotos (al cambiar de color).
  function crearGaleria(p) {
    const pista = el('div', { class: 'galeria__pista', tabindex: '0', role: 'group', 'aria-label': `Fotos de ${p.nombre}` });
    const minis = el('div', { class: 'galeria__minis' });
    let firma = '';
    let lista = [];
    const ir = (i) => {
      const reducido = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      pista.scrollTo({ left: i * pista.clientWidth, behavior: reducido ? 'auto' : 'smooth' });
    };
    const marcar = () => {
      const i = pista.clientWidth ? Math.round(pista.scrollLeft / pista.clientWidth) : 0;
      [...minis.children].forEach((b, k) => b.setAttribute('aria-current', String(k === i)));
    };
    pista.addEventListener('scroll', () => { cancelAnimationFrame(pista._raf); pista._raf = requestAnimationFrame(marcar); }, { passive: true });
    const conjuntoEl = (d, clase) => el('div', { class: `${clase} galeria__conjunto galeria__conjunto--${d.fotos.length}` }, d.fotos.map(src => el('img', { src, alt: '', loading: 'lazy', decoding: 'async' })));
    return {
      nodo: el('div', { class: 'galeria' }, pista, minis),
      pintar(colores) {
        const nuevas = diapositivas(p.pide, colores);
        const f = JSON.stringify(nuevas);
        if (f === firma) return;
        firma = f; lista = nuevas;
        if (!nuevas.length) { // la ropa todavía puede no tener fotos cargadas
          pista.replaceChildren(el('div', { class: 'galeria__slide galeria__vacia' }, 'Foto próximamente'));
          minis.replaceChildren();
          return;
        }
        pista.replaceChildren(...nuevas.map((d, i) => d.tipo === 'conjunto'
          ? el('div', { class: 'galeria__slide', role: 'img', 'aria-label': d.alt }, conjuntoEl(d, 'galeria__portada'))
          : el('div', { class: 'galeria__slide' }, el('img', { src: d.src, alt: d.alt, width: '300', height: '400', loading: i === 0 ? 'eager' : 'lazy', decoding: 'async' }))));
        minis.replaceChildren(...nuevas.map((d, i) => el('button', { type: 'button', class: 'galeria__mini', 'aria-label': d.tipo === 'conjunto' ? 'Ver el conjunto completo' : `Ver ${d.alt}`, onclick: () => ir(i) },
          d.tipo === 'conjunto' ? conjuntoEl(d, 'galeria__miniconjunto') : el('img', { src: d.src, alt: '', loading: 'lazy', decoding: 'async' }))));
        marcar();
      }
    };
  }

  // Se dibuja de nuevo cada vez que llega un estado (al cargar y en vivo). Lo elegido queda en `eleccion`.
  function dibujarProductos() {
    lista.replaceChildren();
    listaPacks.replaceChildren();
    refrescadores = [];
    for (const p of estado.productos) {
      // En un pack con varias prendas hay que ver de cuál es cada color y cada talle
      const rotulo = (grupo, que) => (p.pide.length > 1 ? `${ETIQUETAS[grupo].replace(/^(la|el|las)\s+/, '')} · ${que}` : null);
      const filas = p.pide.flatMap(grupo => {
        const colores = fila(`Color de ${ETIQUETAS[grupo]}`, COLORES[grupo].map(c => ({ valor: c, texto: textoColor(c), hay: () => hayColor(grupo, c) })), () => colorDe(p, grupo), (c) => { eleccion[`${p.id}:${grupo}`] = c; refrescar(); }, rotulo(grupo, 'color'));
        const talles = tallesDe(grupo);
        if (!talles) return [colores];
        const filaTalles = fila(`Talle de ${ETIQUETAS[grupo]}`, talles.map(t => ({ valor: t, texto: textoTalle(grupo, t), hay: () => Boolean(estado.colores[grupo]?.[colorDe(p, grupo)]?.[t]) })), () => talleDe(p, grupo), (t) => { eleccion[`${p.id}:${campoTalle(grupo)}`] = t; refrescar(); }, rotulo(grupo, 'talle'));
        return [colores, filaTalles];
      });
      const galeria = crearGaleria(p);
      const enPedidoEl = el('p', { class: 'tienda__enpedido', hidden: true });
      const precioEl = el('p', { class: 'tienda__precio' }, pesos(p.precio));
      const agregar = el('button', { type: 'button', class: 'tienda__agregar', disabled: !p.disponible }, p.disponible ? 'Agregar' : 'Agotado');
      let aviso = null;
      agregar.addEventListener('click', () => {
        const colores = eleccionesDe(p);
        const tope = maximoParaSumar(p, colores, estado.maximos, carrito, estado.productos);
        if (tope < 1) { refrescar(); return; }
        const linea = { producto: p.id, nombre: p.nombre, precio: precioDe(p, colores), cantidad: 1, ...colores };
        const igual = carrito.find(l => l.producto === linea.producto && mismaOpcion(l, linea));
        if (igual) igual.cantidad += 1;
        else carrito.push(linea);
        dibujarCarrito();
        agregar.textContent = 'Agregado ✓'; // confirmación breve; después vuelve el texto según lo que quede
        clearTimeout(aviso);
        aviso = setTimeout(refrescar, 1300);
      });
      function refrescar() {
        for (const f of filas) f.pintar();
        const colores = eleccionesDe(p);
        galeria.pintar(colores);
        precioEl.textContent = pesos(precioDe(p, colores));
        const tope = maximoParaSumar(p, colores, estado.maximos, carrito, estado.productos);
        agregar.disabled = tope < 1;
        if (!aviso || agregar.textContent !== 'Agregado ✓') agregar.textContent = tope >= 1 ? 'Agregar' : (p.disponible ? 'Ya sumaste todo lo que hay' : 'Agotado');
        const n = enPedido(p.id);
        enPedidoEl.hidden = n === 0;
        enPedidoEl.textContent = n ? `En tu pedido: ${n}` : '';
      }
      refrescadores.push(refrescar);
      (esDeSeccionPacks(p) ? listaPacks : lista).append(el('li', { class: 'tienda__producto' },
        galeria.nodo,
        el('div', { class: 'tienda__info' },
          el('h3', {}, p.nombre),
          precioEl,
          filas.map(f => f.nodo),
          agregar,
          enPedidoEl)));
    }
    listaPacks.hidden = tituloPacks.hidden = !listaPacks.children.length;
  }
  dibujarProductos();
  dibujarCarrito(); // pinta las tarjetas y deja el pedido vacío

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

  codigoInput.addEventListener('input', () => { descuento = 0; soloPacks = false; codigoMsg.textContent = ''; dibujarCarrito(); });
  document.getElementById('tienda-codigo-aplicar').addEventListener('click', async () => {
    const codigo = codigoInput.value.trim();
    if (!codigo) { codigoMsg.textContent = 'Escribí tu código.'; return; }
    codigoMsg.textContent = 'Revisando…';
    try {
      const r = await pedirJson(`${apiUrl}/api/programacion/ventas/codigo`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codigo }) });
      descuento = r.ok ? Number(r.datos.porcentaje) || 0 : 0;
      soloPacks = r.ok && Boolean(r.datos.soloPacks);
      codigoMsg.textContent = r.ok ? (soloPacks && !carrito.some((l) => esPack(l.nombre)) ? `Este código da ${descuento}% en los packs. Sumá un pack al pedido para usarlo.` : `Listo: ${descuento}% de descuento ${soloPacks ? 'en los packs' : 'en los productos'}.`) : (r.datos.error || 'No pudimos revisar el código.');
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

  // Botón fijo de WhatsApp: con el carrito armado abre el chat con el pedido escrito; vacío, abre una consulta.
  // El stock y el precio de un pedido por WhatsApp los confirmamos por chat antes de cobrar.
  document.getElementById('wa-flotante')?.addEventListener('click', (e) => {
    e.currentTarget.href = enlaceWhatsApp(carrito.length
      ? mensajePedido({ lineas: carrito, descuento, soloPacks, codigo: codigoInput.value.trim(), entrega: form.elements.entrega.value, nombre: form.elements.nombre.value })
      : MENSAJE_CONSULTA);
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
      items: carrito.map(({ nombre, precio, ...resto }) => resto), // el precio lo calcula el servidor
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
