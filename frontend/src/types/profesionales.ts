export interface FranjaHoraria {
  desde: string;
  hasta: string;
}

export type DisponibilidadPorFecha = Record<string, FranjaHoraria[]>;

export interface Profesional {
  id: number;
  nombre: string;
  especialidad: string;
  telefono: string;
  disponibilidad_por_fecha: DisponibilidadPorFecha;
  dias_trabajo: string[];
}

export interface ProfesionalPayload {
  nombre: string;
  especialidad: string;
  telefono: string;
  disponibilidad_por_fecha: DisponibilidadPorFecha;
  dias_trabajo: string[];
}
