// Canal oficial para coordinar el retiro y las consultas de los pedidos: WhatsApp de VOW.
// Mismo número que en web/src/negocio.js (la web y los mails tienen que decir lo mismo).
export const WHATSAPP = "5491122455638"; // formato wa.me: código de país + número, sin + ni espacios
export const WHATSAPP_VISIBLE = "+54 9 11 2245 5638";
export const RETIRO = { direccion: "Gdor. Marcelino Ugarte 2257, B1636 Olivos, Provincia de Buenos Aires", horario: "de 12 a 21 hs, desde el día siguiente a la compra" };
export const enlaceWhatsApp = (mensaje) => `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(mensaje)}`;
