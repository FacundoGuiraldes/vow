// Fotos reales de los productos del Drop 00 (WebP, ~750x1000). Una galería por producto y color.
const base = '/img/productos/';
const f = (nombre) => `${base}${nombre}.webp`;

// La ropa (remera, bermuda, musculosa) suma sus fotos acá, por color, cuando estén: { remera: { washed: [f('remera-washed-1')] } }
export const FOTOS = {
  gorra: {
    negra: [f('gorra-negra-frente'), f('gorra-negra-atras')],
    beige: [f('gorra-beige-frente'), f('gorra-beige-atras')]
  },
  shaker: {
    negro: [f('shaker-negro-1'), f('shaker-negro-2')],
    claro: [f('shaker-claro-1'), f('shaker-claro-2')]
  },
  // Las medias vienen en negro, hueso (blancas) y beige (crema)
  medias: {
    negro: [f('medias-negro-1'), f('medias-negro-2')],
    hueso: [f('medias-hueso-1'), f('medias-hueso-2')],
    beige: [f('medias-beige-1'), f('medias-beige-2')]
  }
};

export const ALT = {
  remera: (c) => `Remera VOW ${c}`,
  bermuda: (c) => `Bermuda baggy VOW ${c}`,
  musculosa: (c) => `Musculosa VOW ${c}`,
  gorra: (c) => `Gorra VOW ${c}`,
  shaker: (c) => `Shaker VOW ${c}`,
  medias: (c) => `Medias VOW ${c}`
};

// Foto principal de un grupo y color; si no hay, null
export const fotoDe = (grupo, color) => FOTOS[grupo]?.[color]?.[0] ?? null;

// Fotos para la galería de una tarjeta: pide = grupos del producto (['gorra'], ['gorra', 'medias']...), colores = { grupo: color }.
// Un producto solo muestra todas las fotos de su color. Un pack empieza con una diapositiva del conjunto
// (la portada de cada producto juntas) y sigue con todas las fotos de cada producto.
export function diapositivas(pide, colores) {
  const porGrupo = pide.map((grupo) => ({ grupo, color: colores[grupo], fotos: FOTOS[grupo]?.[colores[grupo]] ?? [] }));
  const fotos = porGrupo.flatMap(({ grupo, color, fotos: lista }) => lista.map((src, i) => ({ tipo: 'foto', src, alt: `${ALT[grupo](color)} (foto ${i + 1})` })));
  if (pide.length < 2) return fotos;
  const portadas = porGrupo.map((g) => g.fotos[0]).filter(Boolean);
  if (!portadas.length) return fotos;
  return [{ tipo: 'conjunto', fotos: portadas, alt: `Conjunto: ${porGrupo.map((g) => ALT[g.grupo](g.color)).join(' + ')}` }, ...fotos];
}
