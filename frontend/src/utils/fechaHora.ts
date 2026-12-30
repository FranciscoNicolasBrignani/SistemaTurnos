import { DURACIONES_OPCIONES } from '../constants/agenda';
import type { DisponibilidadPorFecha, FranjaHoraria, Profesional } from '../types';

export const construirFechaISO = (anio: number, mes0: number, dia: number): string => {
  const m = String(mes0 + 1).padStart(2, '0');
  const d = String(dia).padStart(2, '0');
  return `${anio}-${m}-${d}`;
};

export const obtenerHoyISO = (): string => {
  const hoy = new Date();
  return construirFechaISO(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
};

export const horaAMinutos = (horaStr: string): number => {
  const [h, m] = horaStr.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
};

export const minutosAHora = (totalMin: number): string => {
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

export const formatearRangoHorario = (horaInicio: string, duracionMin: number): string => {
  const inicioMin = horaAMinutos(horaInicio);
  const finMin = inicioMin + (duracionMin || 30);
  return `${horaInicio} - ${minutosAHora(finMin)} hs`;
};

export const formatearDuracion = (duracionMin: number): string => {
  const mins = duracionMin || 30;
  const encontrada = DURACIONES_OPCIONES.find((op) => op.minutos === mins);
  if (encontrada) return encontrada.etiqueta;
  if (mins >= 60) {
    const horasNum = mins / 60;
    const horasFormateadas = Number.isInteger(horasNum)
      ? `${horasNum} ${horasNum === 1 ? 'hora' : 'horas'}`
      : `${horasNum.toLocaleString('es-AR', { maximumFractionDigits: 2 })} horas`;
    return `${mins} minutos (${horasFormateadas})`;
  }
  return `${mins} minutos`;
};

export const formatearFecha = (fechaISO: string): string => {
  if (!fechaISO) return '';
  const partes = fechaISO.split('-');
  if (partes.length !== 3) return fechaISO;
  const [anio, mes, dia] = partes;
  return `${dia}/${mes}/${anio}`;
};

export const calcularEdad = (fechaNac?: string): number | null => {
  if (!fechaNac) return null;
  const partes = fechaNac.split('-').map(Number);
  if (partes.length !== 3) return null;
  const [anio, mes, dia] = partes;
  if (!anio || !mes || !dia) return null;

  const hoy = new Date();
  let edad = hoy.getFullYear() - anio;
  const mesDif = hoy.getMonth() + 1 - mes;
  if (mesDif < 0 || (mesDif === 0 && hoy.getDate() < dia)) edad--;
  return edad >= 0 ? edad : null;
};

export const formatearFranjasDia = (franjas?: FranjaHoraria[]): string => {
  if (!franjas || franjas.length === 0) return 'Sin horario asignado';
  return franjas.map((f) => `${f.desde} a ${f.hasta} hs`).join(' · ');
};

export const parsearTimestampMs = (valor?: string | number | null): number | null => {
  if (typeof valor === 'number' && Number.isFinite(valor)) return valor;
  if (typeof valor === 'string' && valor.trim()) {
    const ms = Date.parse(valor);
    return Number.isNaN(ms) ? null : ms;
  }
  return null;
};

export const validarDisponibilidadPorFecha = (
  disp: DisponibilidadPorFecha
): string | null => {
  for (const [fechaISO, franjas] of Object.entries(disp)) {
    if (!franjas || franjas.length === 0) {
      return `El día ${formatearFecha(fechaISO)} no tiene franjas horarias cargadas.`;
    }
    for (const f of franjas) {
      const dMin = horaAMinutos(f.desde);
      const hMin = horaAMinutos(f.hasta);
      if (hMin <= dMin) {
        return `En el día ${formatearFecha(fechaISO)}, la hora de salida (${f.hasta}) debe ser mayor a la de inicio (${f.desde}).`;
      }
      if (dMin < 9 * 60 || hMin > 19 * 60) {
        return `En el día ${formatearFecha(fechaISO)}, los horarios deben estar entre las 09:00 y las 19:00.`;
      }
    }
  }
  return null;
};

export const validarFechaYHora = (
  fechaStr: string,
  horaStr: string,
  duracionMin: number,
  profConfig?: Profesional,
  permitirFechaPasada = false
): string | null => {
  if (!fechaStr || !horaStr) {
    return 'Debes completar la fecha y el horario.';
  }

  const [anio, mes, dia] = fechaStr.split('-').map(Number);
  const [horas, minutos] = horaStr.split(':').map(Number);
  if (!anio || !mes || !dia || Number.isNaN(horas) || Number.isNaN(minutos)) {
    return 'La fecha o el horario no son válidos.';
  }

  const fechaElegida = new Date(anio, mes - 1, dia, horas, minutos, 0, 0);
  if (!permitirFechaPasada && fechaElegida < new Date()) {
    return 'No podés asignar un turno en una fecha u horario que ya pasó.';
  }

  const inicioMin = horas * 60 + minutos;
  const finMin = inicioMin + (duracionMin || 30);
  const enManana = inicioMin >= 9 * 60 && inicioMin < 13 * 60;
  const enTarde = inicioMin >= 13 * 60 && inicioMin < 19 * 60;

  if (!enManana && !enTarde) {
    return 'El turno debe iniciar entre las 09:00 y las 13:00 (mañana) o entre las 13:00 y las 19:00 (tarde).';
  }
  if (enManana && finMin > 13 * 60) {
    return 'En el turno mañana la consulta no puede extenderse más allá de las 13:00.';
  }
  if (enTarde && finMin > 19 * 60) {
    return 'En el turno tarde la consulta no puede extenderse más allá de las 19:00 (cierre).';
  }

  if (profConfig) {
    const franjasDia = profConfig.disponibilidad_por_fecha?.[fechaStr];
    const tieneConfiguracion =
      Object.keys(profConfig.disponibilidad_por_fecha || {}).length > 0 ||
      profConfig.dias_trabajo.length > 0;

    if (tieneConfiguracion && (!franjasDia || franjasDia.length === 0)) {
      return `${profConfig.nombre} no tiene horarios asignados para el día ${formatearFecha(fechaStr)}.`;
    }

    if (franjasDia && franjasDia.length > 0) {
      const entra = franjasDia.some((f) => {
        const dMin = horaAMinutos(f.desde);
        const hMin = horaAMinutos(f.hasta);
        return inicioMin >= dMin && finMin <= hMin;
      });
      if (!entra) {
        return `${profConfig.nombre} el ${formatearFecha(fechaStr)} está disponible de: ${formatearFranjasDia(franjasDia)}.`;
      }
    }
  }

  return null;
};
