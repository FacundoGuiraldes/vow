// Datos del negocio que se muestran en la web (términos, pie de página). Lo que sea null no se muestra.
// Completar CUIT, condición frente al IVA y domicilio ANTES de abrir la venta (ver docs/operacion/legal-pendientes.md).
export const negocio = {
  marca: 'VOW',
  responsable: 'Facundo Guiraldes',
  razonSocial: 'Guiraldes Facundo', // nombre o razón social que figura en ARCA (ex AFIP)
  cuit: '20-43920819-9', // CUIT
  condicionIva: 'Responsable Monotributo', // por ejemplo "Responsable Monotributo"
  domicilio: 'Gdor. Marcelino Ugarte 2257, B1636 Olivos, Provincia de Buenos Aires', // domicilio de atención (el mismo del retiro)
  email: 'vow2026ar@gmail.com',
  // Canal oficial para coordinar el retiro y las consultas de los pedidos (mismo número que en src/pagos/contacto.js)
  whatsapp: { numero: '5491122455638', visible: '+54 9 11 2245 5638' },
  instagram: 'vow_ar',
  pais: 'Argentina',
  // Punto de retiro en persona (se muestra en la tienda y en los términos)
  retiro: {
    direccion: 'Gdor. Marcelino Ugarte 2257, B1636 Olivos, Provincia de Buenos Aires',
    horario: 'de 12 a 21 hs, desde el día siguiente a la compra'
  }
};
