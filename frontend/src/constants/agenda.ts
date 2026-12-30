export const MEDIOS_PAGO = [
  'Efectivo',
  'Debito',
  'Transferencia',
  'QR',
  'Tarjeta',
  'Fava',
] as const;

export const ESTADOS = [
  'Pago',
  'Falta pagar',
  'Completar pago',
  'Reprogramar',
  'Turno libre',
  'Prevencion',
] as const;

export const AVISOS_ALTA = ['Confirmado', 'Por confirmar'] as const;

export const AVISOS_TODOS = [
  'Confirmado',
  'Por confirmar',
  'No responde',
  'Presupuesto',
  'Mandar seguimiento',
  'Seguimiento enviado',
  'Fava',
  'Consulta',
  'Mandar recordatorio',
  'Prox turno',
  'Recordatorio enviado',
  'Reagendado',
  'Confirmo',
  'Falto',
  'Reagendar',
] as const;

export const DURACIONES_OPCIONES = [
  { minutos: 15, etiqueta: '15 minutos' },
  { minutos: 20, etiqueta: '20 minutos' },
  { minutos: 30, etiqueta: '30 minutos' },
  { minutos: 45, etiqueta: '45 minutos' },
  { minutos: 60, etiqueta: '1 hora' },
  { minutos: 90, etiqueta: '1 hora y media' },
  { minutos: 75, etiqueta: '1 hora y cuarto' },
  { minutos: 120, etiqueta: '2 horas' },
] as const;

export const DIAS_SEMANA_CORTOS = [
  'Lun',
  'Mar',
  'Mié',
  'Jue',
  'Vie',
  'Sáb',
  'Dom',
] as const;

export const MESES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

export const SLOTS_MANANA = [
  '09:00',
  '09:30',
  '10:00',
  '10:30',
  '11:00',
  '11:30',
  '12:00',
  '12:30',
] as const;

export const SLOTS_TARDE = [
  '13:00',
  '13:30',
  '14:00',
  '14:30',
  '15:00',
  '15:30',
  '16:00',
  '16:30',
  '17:00',
  '17:30',
  '18:00',
  '18:30',
] as const;

export const DIENTES_ADULTOS_SUP_DER = ['18', '17', '16', '15', '14', '13', '12', '11'];
export const DIENTES_ADULTOS_SUP_IZQ = ['21', '22', '23', '24', '25', '26', '27', '28'];
export const DIENTES_ADULTOS_INF_DER = ['48', '47', '46', '45', '44', '43', '42', '41'];
export const DIENTES_ADULTOS_INF_IZQ = ['31', '32', '33', '34', '35', '36', '37', '38'];

export const DIENTES_NINOS_SUP_DER = ['55', '54', '53', '52', '51'];
export const DIENTES_NINOS_SUP_IZQ = ['61', '62', '63', '64', '65'];
export const DIENTES_NINOS_INF_DER = ['85', '84', '83', '82', '81'];
export const DIENTES_NINOS_INF_IZQ = ['71', '72', '73', '74', '75'];

export const RAW_API_URL =
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_API_URL || 'https://agenda-consultorio-api-9hcl.onrender.com';

export const API_BASE = RAW_API_URL.replace(/\/+$/, '');
export const DOS_HORAS_MS = 2 * 60 * 60 * 1000;
export const INTERVALO_SYNC_HTTP_MS = 10000;
export const STORAGE_RECORDATORIOS_KEY = 'recordatorios_falta_pago_v1';
export const STORAGE_SESION_KEY = 'agenda_sesion_usuario_v1';
