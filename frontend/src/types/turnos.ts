import type {
  AVISOS_TODOS,
  ESTADOS,
  MEDIOS_PAGO,
} from '../constants/agenda';
import type { FichaClinica } from './odontologia';

export type MedioPago = (typeof MEDIOS_PAGO)[number];
export type EstadoTurno = (typeof ESTADOS)[number];
export type AvisoTurno = (typeof AVISOS_TODOS)[number];

export interface Turno {
  id: number;
  nombre: string;
  telefono: string;
  fecha: string;
  hora: string;
  duracion_minutos: number;
  profesional: string;
  prestacion: string;
  valor: number;
  pago_profesional: number;
  medio_pago: MedioPago;
  estado: EstadoTurno;
  aviso: AvisoTurno;
  observaciones?: string;
  dni?: string;
  fecha_nacimiento?: string;
  edad?: number | null;
  tiene_obra_social?: boolean;
  obra_social?: string | null;
  plan?: string | null;
  nro_afiliado?: string | null;
  direccion_obra_social?: string | null;
  ficha_clinica?: FichaClinica | null;
  creado_por_id?: number | null;
  creado_por_nombre?: string | null;
  creado_en?: string | null;
  editado_por_nombre?: string | null;
  recordatorio_no_pago_desde?: string | number | null;
  recordatorio_no_pago_descartado?: boolean;
}

export interface TurnoPayload {
  nombre: string;
  telefono: string;
  fecha: string;
  hora: string;
  duracion_minutos: number;
  profesional: string;
  prestacion: string;
  valor: number;
  pago_profesional: number;
  medio_pago: MedioPago;
  estado: EstadoTurno;
  aviso: AvisoTurno;
  observaciones?: string;
  dni?: string;
  fecha_nacimiento?: string;
  edad?: number | null;
  tiene_obra_social: boolean;
  obra_social?: string | null;
  plan?: string | null;
  nro_afiliado?: string | null;
  direccion_obra_social?: string | null;
  ficha_clinica?: FichaClinica | null;
  creado_por_id?: number | null;
  creado_por_nombre?: string | null;
  recordatorio_no_pago_desde?: string | number | null;
  recordatorio_no_pago_descartado?: boolean;
}

export interface RegistroRecordatorio {
  turnoId: number;
  registradoEnMs: number;
  descartado: boolean;
}

export type FilaFranja =
  | {
      tipo: 'turno';
      key: string;
      ordenMin: number;
      turno: Turno;
    }
  | {
      tipo: 'slot';
      key: string;
      ordenMin: number;
      slot: string;
      ocupadoReal: boolean;
    };
