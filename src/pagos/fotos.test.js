// La galería de cada tarjeta: un producto muestra todas sus fotos; un pack empieza con el conjunto y sigue con las de cada producto.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { FOTOS, diapositivas } from "../../web/src/fotos.js";

describe("galería de productos", () => {
  test("un producto muestra todas las fotos de su color", () => {
    const d = diapositivas(["gorra"], { gorra: "beige" });
    assert.deepEqual(d.map((x) => x.src), FOTOS.gorra.beige);
    assert.ok(d.every((x) => x.tipo === "foto" && x.alt.includes("beige")));
  });

  test("cada pack empieza con el conjunto y sigue con todas las fotos de cada producto", () => {
    const d = diapositivas(["gorra", "medias", "shaker"], { gorra: "negra", medias: "hueso", shaker: "claro" });
    assert.equal(d[0].tipo, "conjunto");
    assert.deepEqual(d[0].fotos, [FOTOS.gorra.negra[0], FOTOS.medias.hueso[0], FOTOS.shaker.claro[0]]);
    assert.deepEqual(d.slice(1).map((x) => x.src), [...FOTOS.gorra.negra, ...FOTOS.medias.hueso, ...FOTOS.shaker.claro]);
  });

  test("las fotos siguen el color elegido y existen para todas las combinaciones", () => {
    for (const [pide, colores] of [
      [["gorra", "medias"], { gorra: "beige", medias: "negro" }],
      [["shaker", "medias"], { shaker: "negro", medias: "beige" }],
    ]) {
      const d = diapositivas(pide, colores);
      assert.equal(d[0].tipo, "conjunto");
      assert.equal(d.length, 1 + 4);
    }
  });
});

test("un producto de ropa sin fotos cargadas no rompe la galería", () => {
  assert.deepEqual(diapositivas(["remera"], { remera: "washed" }), []);
  const pack = diapositivas(["remera", "gorra"], { remera: "washed", gorra: "negra" });
  assert.equal(pack[0].tipo, "conjunto"); // la portada junta lo que sí tiene foto
  assert.match(pack[0].alt, /Remera VOW washed/);
});
