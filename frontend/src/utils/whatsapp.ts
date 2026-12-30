import type { Turno } from '../types';
import { formatearFecha } from './fechaHora';
import { formatearMoneda } from './formato';

export const construirUrlWhatsApp = (telefonoRaw: string, turno: Turno): string => {
  const digitos = (telefonoRaw || '').replace(/\D+/g, '');
  const telefonoNormalizado = digitos.startsWith('549')
    ? digitos
    : digitos.startsWith('54')
      ? `549${digitos.slice(2)}`
      : digitos
        ? `549${digitos}`
        : '';

  const texto = `Hola ${turno.nombre}, te escribimos desde recepción por tu turno del ${formatearFecha(
    turno.fecha
  )} a las ${turno.hora} hs (${turno.prestacion || 'consulta'}). Vimos que figura pendiente de pago (${formatearMoneda(
    turno.valor
  )}). ¿Podés confirmarnos o enviarnos el comprobante?`;

  if (!telefonoNormalizado) {
    return `https://wa.me/?text=${encodeURIComponent(texto)}`;
  }
  return `https://wa.me/${telefonoNormalizado}?text=${encodeURIComponent(texto)}`;
};
