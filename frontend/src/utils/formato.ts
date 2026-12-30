export const normalizarDni = (dni?: string): string =>
  (dni || '').replace(/\D+/g, '').trim();

export const normalizarTexto = (texto?: string): string =>
  (texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

export const obtenerClavePaciente = (nombre?: string, dni?: string): string => {
  const dniNorm = normalizarDni(dni);
  if (dniNorm) return `dni:${dniNorm}`;
  const nombreNorm = normalizarTexto(nombre);
  return nombreNorm ? `nom:${nombreNorm}` : '';
};

export const slugClase = (texto: string): string =>
  texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export const formatearMoneda = (monto: number): string =>
  new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(monto) ? monto : 0);
