# Drop 00 · stock inicial de accesorios

**Estado:** pedidos hechos, nada llegó todavía. Llegada estimada de los tres productos: entre el 2 y el 4/11/2026 (las gorras, el 04/11).

El **Drop 00** es una tanda chica de accesorios hechos en Argentina para vender y presentar la marca antes del Drop 01. El **Drop 01** es la ropa que llegó en diciembre de 2026 (ver más abajo). Los 7 productos en estado concepto de `src/data/drop-01.js` son un catálogo viejo que ya no refleja el Drop 01 real.

## Reglas mientras no lleguen

- **No hay fotos de producto.** Los mockups son diseños para el proveedor: no se presentan como fotos en la landing, en Instagram ni en el catálogo. Tampoco se generan imágenes con IA.
- `imagen` queda en `null` hasta que Facundo saque las fotos reales (luz natural, producto real, sin filtros fuertes).
- Escasez solo si es real: el stock es el de este archivo.
- Venta por Instagram (@vow_ar). No hay carrito ni pago online, y no se construye un checkout.

## Productos

Todo es producción argentina: no pasa por Aduana. Facundo factura como monotributista.

### Gorras · CapShop, pedido #568 (20/10/2026)

| Dato | Valor |
|---|---|
| Modelo del proveedor | GP60162 (tipo dad hat, aspecto lavado) |
| Cantidad | 20: 10 negras y 10 beige |
| Negra | Isotipo VOW bordado al frente y "VOW" bordado en el lateral izquierdo, hilo blanco |
| Beige | Isotipo VOW bordado al frente y "VOW" bordado en el lateral izquierdo, hilo negro |
| Costo | $14.400 por unidad con bordados; 20 u = $288.000 + envío Correo Argentino $18.500 = **$306.500** (**$15.325 por gorra**) |
| Pago | Seña de $153.250 acreditada. Saldo de $153.250 pendiente |
| Entrega estimada | 04/11/2026 |

### Medias · MarfayTextil

| Dato | Valor |
|---|---|
| Cantidad | 11 docenas = 132 pares |
| Costo | $32.500 la docena = **$357.500** (**$2.708 por par**, envío incluido) |
| Pago | Anticipo de $178.750. Saldo de $178.750 pendiente |
| Diseño | Caña 3/4. Isotipo y "VOW" tejidos juntos en el lateral externo superior (isotipo ~55% del ancho de la caña, VOW ~65%). Planta lisa |
| Talles | Grande (37-40) y Súper (41-44) |
| Entrega | **Por confirmar** |

| Estilo | Base | Isotipo y texto |
|---|---|---|
| 1 · Negro Profundo | `#0A0A0A` | Hueso `#ECE8E1` |
| 2 · Hueso | `#ECE8E1` | Negro Profundo `#0A0A0A` |
| 3 · Beige Orgánico | `#CDBFA6` | Negro Profundo `#0A0A0A` |

**Reparto por color y talle: por confirmar.** Lo anotado es 5 docenas de Negro (30 pares por talle), 3 de Hueso (18 por talle) y 3 de Beige (18 por talle), pero una docena puede haber quedado de un solo talle. No usarlo en el catálogo hasta que Facundo lo confirme.

### Shakers · Faurear

| Dato | Valor |
|---|---|
| Cantidad | 20: 10 negros con logo claro y 10 claros (hueso/crema) con logo negro. Ambos con tapa negra |
| Logo | Isotipo con "VOW" debajo |
| Costo | **$125.400** ($6.270 por unidad) |
| Calidad | Facundo vio la muestra: es buena |
| Ficha del proveedor (Faurear) | Capacidad de **700 ml**, resorte mezclador de acero inoxidable, tapa con pico rebatible, logo personalizado |
| Material del vaso y método del logo | **Por confirmar** (la ficha no lo dice). No afirmar "libre de BPA" sin confirmarlo |
| Medidas y peso | **Por medir** con el producto en mano (necesario para Envío Nube y el packaging) |
| Entrega | **Por confirmar** |
| Pago | **Por confirmar** si está completo |

## Inversión

| Producto | Cantidad | Costo por unidad | Total |
|---|---|---|---|
| Gorras | 20 | $15.325 (con envío) | $306.500 |
| Medias | 132 pares | $2.708 por par | $357.500 |
| Shakers | 20 | $6.270 | $125.400 |
| **Total** | | | **$789.400** |

## Stock real del Drop 00 (contado el 24/11/2026)

| Producto | Cantidad |
|---|---|
| Gorra negra | 9 |
| Gorra beige | 9 |
| Shaker negro | 10 |
| Shaker transparente (en el sistema: "claro") | 10 |
| Medias negras (Grande 37-40 / Súper 41-44) | 30 / 30 |
| Medias hueso (Grande / Súper) | 18 / 18 |
| Medias beige (Grande / Súper) | 17 / 18 (Facundo se queda un par Grande) |

El sistema carga este stock una sola vez al arrancar (`src/programacion/stock-inicial.js`).

## Precios y packs (definidos para el Drop 00)

Costos por unidad: gorra $15.325, medias $2.708, shaker $6.270. Precios pensados para una marca que recién arranca: por debajo de las marcas grandes en lo que se compara directo, con los packs como forma de subir el ticket.

| Producto | Precio de lista |
|---|---|
| Gorra | $27.900 |
| Medias (par) | $8.900 |
| Shaker | $11.900 |

| Pack | Incluye | Precio |
|---|---|---|
| **Pledge** | Gorra + par de medias | $32.900 |
| **Kept** | Shaker + par de medias | $17.900 |
| **Oath** | Gorra + par de medias + shaker | $44.900 |
| Medias x2 (sin nombre) | 2 pares | $15.900 |
| Medias x3 (sin nombre) | 3 pares | $22.900 |

- Los nombres Pledge, Kept y Oath están decididos por Facundo. Solo se nombran los packs que combinan productos distintos.
- Con 18 gorras y 20 shakers, como mucho se arman 18 packs que lleven gorra y 20 que lleven shaker, en total entre todos.
- Las medias se eligen por color (negro, hueso, beige) y talle (Grande 37-40, Súper 41-44) en la tienda, la Caja y el bot.

## Drop 01: la ropa que llegó en diciembre de 2026

**Estado:** llegó el 4/12/2026. Se anuncia el lunes 7 o martes 8/12. **Todavía no está en la tienda**: el stock está cargado en el Almacén (`src/programacion/stock-inicial.js`, marca `stock_ropa_dic2026_v1`). Ya está en `CATALOGO` con sus precios, pero la tienda web la ofrece solo con `VENTA_ROPA=1`; las fotos ya están cargadas.

Costo total: **$1.946.000** (cada costo es por unidad, ya con todo incluido).

| Prenda | Color | Unidades | Reparto M / L / XL / XXL | Costo por unidad | Precio de venta recomendado |
|---|---|---|---|---|---|
| Remera over | washed | 20 | 3 / 7 / 7 / 3 | $14.500 | $29.900 |
| Remera over | beige | 20 | 3 / 7 / 7 / 3 | $12.600 | $24.900 |
| Bermuda baggy | negra | 20 | 3 / 7 / 7 / 3 | $22.500 | $44.900 |
| Bermuda baggy | crema | 20 | 3 / 7 / 7 / 3 | $22.500 | $44.900 |
| Musculosa | gris topo | 20 | 3 / 7 / 7 / 3 | $12.600 | $24.900 |
| Musculosa | negra | 20 | 3 / 7 / 7 / 3 | $12.600 | $24.900 |

Total: 120 unidades (las bermudas son solo negras y crema; no hay gris topo). La cantidad de bermuda crema (20) es lo que cierra con el costo total de 40 bermudas. Vendiéndolo todo a esos precios entran $3.888.000: $1.942.000 de ganancia bruta, antes de comisiones de Mercado Pago. Los precios son una recomendación, no están decididos ni publicados.

Combos pensados para subir el ticket: remera washed + bermuda $69.900 y musculosa + bermuda $64.900.

Referencias de mercado (precio minorista de lista, relevado el 4/12/2026 en tiendas propias argentinas; Mercado Libre bloquea la lectura automática y no se pudo comparar): remeras oversize $18.750 a $29.000 (mediana $25.000), musculosas $21.900 a $37.275 (mediana cerca de $29.200), bermudas baggy $30.055 a $110.000 (ORNG baggy y washed entre $42.000 y $58.500). Casi ninguna tienda publica el material y se asumió venta minorista.

### Packs de ropa (todos van a la tienda)

| Pack | Incluye | Precio con remera beige | Con remera washed |
|---|---|---|---|
| Bond | Remera + bermuda | $64.900 | $69.900 |
| Sworn | Remera + gorra | $47.900 | $52.900 |
| Creed | Remera + bermuda + gorra | $84.900 | $89.900 |
| Pact | Musculosa + bermuda + shaker | $72.900 | |
| Rite | Musculosa + shaker + medias | $39.900 | |
| Covenant | Remera + bermuda + gorra + medias + shaker | $99.900 | $104.900 |

Sueltos: remera over $24.900 (washed $29.900), bermuda baggy $44.900, musculosa $24.900. Los nombres de los packs son una propuesta.

**Cómo se abre la venta de la ropa:** la tienda web la ofrece solo con la variable `VENTA_ROPA=1` en el servidor (además de `VENTA_ABIERTA=1`). Sin ella, ni la ropa ni sus packs aparecen y el servidor rechaza esos pedidos. Las fotos de la ropa ya están cargadas en `web/src/fotos.js` (la bermuda crema usa las fotos "bermuda-blanca"). La Caja del juego todavía no vende ropa: por ahora se registra por el bot.

En el sistema cada talle es un producto distinto (por ejemplo `remera-washed-m`, `bermuda-gris-topo-xl`).

## Por confirmar

- Cuándo se abre la venta del Drop 00 y cuánto detalle se muestra. Hoy lo público es solo "Drop 00 en 2026" (el Drop 01 ya no lleva año: se adelantó), sin meses ni días.
- Shakers: material del vaso, método del logo, medidas, peso, entrega y estado del pago. La capacidad ya está (700 ml).
- Entrega de las medias.
- Composición y etiquetado de medias y gorras (composición de fibras, origen y cuidado). Las medias no llevan etiqueta tejida: ver si alcanza con un *hangtag* impreso y consultarlo con un contador.
- Precios finales de venta del Drop 00 y de la ropa de diciembre (los de la ropa están recomendados arriba, sin decidir).
- Composición, medidas por talle y etiquetado de la ropa.
