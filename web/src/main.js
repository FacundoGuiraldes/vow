// Tipografías alojadas en el propio sitio (sin pedirle nada a Google: no se manda la IP de quien visita a un tercero)
import '@fontsource-variable/unbounded';
import '@fontsource/space-grotesk/latin-400.css';
import '@fontsource/space-grotesk/latin-500.css';
import '@fontsource/space-grotesk/latin-700.css';
import '@fontsource/space-mono/latin-400.css';
import '@fontsource/space-mono/latin-700.css';
import './style.css';
import { content } from './content.js';
import logoSvg from './assets/logo.svg?raw';
import Lenis from '@studio-freight/lenis';
import { gsap } from 'gsap';
import { iniciarTienda } from './tienda.js';
import { iniciarProductos } from './productos.js';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

// Sin VITE_API_URL se usa la ruta relativa (API publicada en el mismo dominio que la landing)
const API_URL = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
const HEALTH_ENDPOINT = `${API_URL}/api/salud`;

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
if (reducedMotion) document.documentElement.classList.add('no-motion');

// ---------- Contenido ----------
// Par de repeticiones: el loop con xPercent -50 solo es continuo si ambas mitades son idénticas
document.getElementById('marquee-text').textContent = content.marquee.repeat(16);
document.getElementById('marquee-sr').textContent = content.marquee.replace(/[\s·]+$/, '');
document.getElementById('hero-title').innerText = content.hero.title;

// Botón a la tienda: aparece solo si VITE_TIENDA_URL es una dirección https válida
try {
  const tiendaUrl = new URL(import.meta.env.VITE_TIENDA_URL || '');
  if (tiendaUrl.protocol === 'https:') {
    const tiendaLink = document.getElementById('hero-tienda');
    tiendaLink.href = tiendaUrl.href;
    tiendaLink.hidden = false;
  }
} catch { /* sin tienda configurada: el botón queda oculto */ }

const manifestEl = document.getElementById('manifest-text');
content.manifest.split(' ').forEach((w, i) => {
  if (i) manifestEl.append(' ');
  const span = document.createElement('span');
  span.className = 'word';
  span.textContent = w;
  manifestEl.append(span);
});
// Cierre del manifiesto ("Esta es tu promesa.") resaltado
[...manifestEl.querySelectorAll('.word')].slice(-4).forEach(w => w.classList.add('word--clave'));

// Crea un nodo con clase y texto (siempre textContent, nunca HTML)
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};

document.querySelector('.footer-logo').innerHTML = logoSvg;

// ---------- Scroll + animaciones ----------
let lenis = null;
let marqueeTween = null;
if (!reducedMotion) {
  lenis = new Lenis();
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add(time => lenis.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);

  marqueeTween = gsap.to('.marquee', { xPercent: -50, repeat: -1, duration: 20, ease: 'none' });

  // Entrada del hero: escalonada, con salida fuerte (expo.out) y corta
  gsap.from(['#hero-logo', '#hero-title', '.hero-sub', '.hero-nota'], {
    opacity: 0, y: 24, duration: 0.7, ease: 'expo.out', stagger: 0.08, delay: 0.1
  });

  // Wordmark gigante: sube desde el borde al cargar
  gsap.from('.hero-wordmark', { yPercent: 28, opacity: 0, duration: 1.1, ease: 'expo.out', delay: 0.15 });

  // Barra de avance de lectura
  gsap.to('.progreso', { scaleX: 1, ease: 'none', scrollTrigger: { start: 0, end: 'max', scrub: 0.2 } });

  // Títulos de sección: entran una sola vez
  gsap.utils.toArray('.title-large').forEach(titulo => {
    gsap.from(titulo, { opacity: 0, y: 32, duration: 0.7, ease: 'expo.out', scrollTrigger: { trigger: titulo, start: 'top 90%', once: true } });
  });

  // Imagen del Drop 01: se acerca despacio mientras se la recorre; el sello se estampa al llegar
  gsap.fromTo('.drop-feature__img', { scale: 1.12 }, { scale: 1, ease: 'none', scrollTrigger: { trigger: '.drop-feature__frame', start: 'top bottom', end: 'bottom 40%', scrub: true } });
  gsap.from('.sello', { opacity: 0, scale: 1.5, duration: 0.45, ease: 'expo.out', scrollTrigger: { trigger: '.drop-feature__frame', start: 'top 55%', once: true } });

  // Bloques que entran una sola vez al llegar a la pantalla
  gsap.utils.toArray('.drop-feature__card, .faq__lista, .drop-head').forEach(bloque => {
    gsap.from(bloque, { opacity: 0, y: 24, duration: 0.6, ease: 'expo.out', scrollTrigger: { trigger: bloque, start: 'top 88%', once: true } });
  });

  gsap.to('.word', {
    opacity: 1,
    stagger: 0.1,
    scrollTrigger: { trigger: '#sec-02', start: 'top 80%', end: 'bottom 40%', scrub: true }
  });

  // Banda outline: las dos líneas se separan levemente mientras la banda cruza la pantalla
  [['.banda__linea--1', -1], ['.banda__linea--2', 1]].forEach(([selector, direction]) => {
    gsap.fromTo(selector, { x: 0 }, {
      x: () => direction * window.innerWidth * 0.06,
      ease: 'none',
      scrollTrigger: { trigger: '.banda', start: 'top bottom', end: 'bottom top', scrub: true, invalidateOnRefresh: true }
    });
  });
}

// Scroll suave a un elemento. Antes de animar, sincroniza Lenis con la posición real: si el foco con Tab
// movió la página de forma nativa y se aprieta Enter enseguida, Lenis todavía no se enteró y calcularía
// el destino desde una posición vieja.
function scrollToElement(target, { immediate = false, onComplete = () => {} } = {}) {
  if (!lenis) {
    target.scrollIntoView();
    onComplete();
    return;
  }
  lenis.resize(); // Lenis mide el alto de la página por su cuenta y puede estar desactualizado (llegó el catálogo): sin esto recorta el destino
  lenis.scrollTo(window.scrollY, { immediate: true });
  lenis.scrollTo(target, { immediate, onComplete });
  if (immediate) onComplete();
}

// El alto de la página se sigue acomodando después de cargar (fuentes, catálogo que llega de la API). Si cambia
// mientras se llega al destino, se vuelve a posicionar, hasta que la persona se mueva sola o pasen 4 s.
let seguirReposicion = null;
const destinoObserver = new ResizeObserver(() => seguirReposicion?.());
destinoObserver.observe(document.body);
['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(ev => window.addEventListener(ev, () => { seguirReposicion = null; }, { passive: true }));
function seguirDestino(destino) {
  const reposicionar = () => {
    lenis?.resize();
    ScrollTrigger.refresh();
    scrollToElement(destino, { immediate: true, onComplete: () => {} });
  };
  seguirReposicion = reposicionar;
  setTimeout(() => { if (seguirReposicion === reposicionar) seguirReposicion = null; }, 4000);
}

// Enlaces a las preguntas frecuentes: scroll a la sección y foco en ella
const preguntasSection = document.getElementById('preguntas');
document.querySelectorAll('a[href="#preguntas"]').forEach(link =>
  link.addEventListener('click', e => {
    e.preventDefault();
    history.replaceState(null, '', '#preguntas');
    scrollToElement(preguntasSection, { onComplete: () => preguntasSection.focus({ preventScroll: true }) });
  })
);

// ---------- Índice de secciones ----------
// Scroll con el mismo helper y foco en la sección (tienen tabindex="-1").
document.querySelectorAll('.indice a').forEach(link => {
  const id = link.getAttribute('href').slice(1);
  const target = document.getElementById(id);
  link.addEventListener('click', e => {
    e.preventDefault();
    scrollToElement(target, { onComplete: () => target.focus({ preventScroll: true }) });
  });
});

// La sección activa es la que cruza el centro de la pantalla. No es una animación: funciona también con reduced-motion
const indexLinks = [...document.querySelectorAll('.indice a')];
function setActiveSection(id) {
  indexLinks.forEach(link => {
    if (link.getAttribute('href') === `#${id}`) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  });
}
indexLinks.forEach(link => {
  const id = link.getAttribute('href').slice(1);
  ScrollTrigger.create({
    trigger: `#${id}`,
    start: 'top center',
    end: 'bottom center',
    onToggle: self => { if (self.isActive) setActiveSection(id); }
  });
});

// ---------- Cursor custom (solo mouse) ----------
const cursor = document.querySelector('.cursor');
if (finePointer) {
  document.body.classList.add('has-cursor');
  const xTo = gsap.quickTo(cursor, 'x', { duration: 0.1, ease: 'power2.out' });
  const yTo = gsap.quickTo(cursor, 'y', { duration: 0.1, ease: 'power2.out' });
  document.addEventListener('mousemove', e => {
    cursor.classList.add('visible');
    xTo(e.clientX);
    yTo(e.clientY);
  });
  document.documentElement.addEventListener('mouseleave', () => cursor.classList.remove('visible'));

  const HOVER_TARGETS = 'button, a, input';
  document.addEventListener('mouseover', e => {
    cursor.classList.toggle('hover', !!e.target.closest(HOVER_TARGETS));
  });
}

// ---------- API ----------
// Aviso silencioso al cargar: despierta la API si está dormida para que el envío del formulario sea rápido
fetch(HEALTH_ENDPOINT, { cache: 'no-store' }).catch(() => {});

// ---------- Productos del Drop 00 (fotos reales) ----------
iniciarProductos(document.getElementById('prods'), reducedMotion);

// Tienda del Drop 00: solo se muestra si el servidor tiene la venta abierta
iniciarTienda(API_URL, () => {
  // Venta abierta: la tienda se anuncia como apartado propio (cinta, índice y botón del hero)
  document.body.classList.add('venta-abierta');
  const cinta = 'VENTA ABIERTA · TIENDA DROP 01 · REMERAS, BERMUDAS Y MUSCULOSAS · COMPRÁ ACÁ · ';
  document.getElementById('marquee-text').textContent = cinta.repeat(16);
  document.getElementById('marquee-sr').textContent = cinta.replace(/[\s·]+$/, '');
  document.getElementById('indice-tienda').hidden = false;
  const tiendaSeccion = document.getElementById('tienda');
  const botonTienda = document.getElementById('hero-tienda');
  botonTienda.removeAttribute('target');
  botonTienda.removeAttribute('rel');
  botonTienda.href = '#tienda';
  botonTienda.querySelector('span').textContent = 'Comprar en la tienda';
  botonTienda.hidden = false;
  for (const link of document.querySelectorAll('a[href="#tienda"]')) {
    link.addEventListener('click', e => {
      e.preventDefault();
      scrollToElement(tiendaSeccion, { onComplete: () => tiendaSeccion.focus({ preventScroll: true }) });
    });
  }
  tiendaSeccion.tabIndex = -1;
  ScrollTrigger.create({ trigger: '#tienda', start: 'top center', end: 'bottom center', onToggle: self => { if (self.isActive) setActiveSection('tienda'); } });
  ScrollTrigger.refresh();
});

// ---------- Pausa de la cinta (WCAG 2.2.2: el movimiento que dura más de 5 s se puede detener) ----------
const pausaCinta = document.getElementById('pausa-cinta');
if (!marqueeTween) {
  pausaCinta.hidden = true; // con movimiento reducido la cinta ya está quieta
} else {
  pausaCinta.addEventListener('click', () => {
    const pausada = pausaCinta.getAttribute('aria-pressed') !== 'true';
    marqueeTween.paused(pausada);
    pausaCinta.setAttribute('aria-pressed', String(pausada));
    pausaCinta.textContent = pausada ? 'Reanudar cinta' : 'Pausar cinta';
  });
}
