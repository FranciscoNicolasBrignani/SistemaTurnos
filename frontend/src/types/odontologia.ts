export type CaraDiente = 'top' | 'bottom' | 'left' | 'right' | 'center';
export type EstadoCara = '' | 'caries' | 'arreglado' | 'ausente';

export interface FichaClinica {
  odontograma: Record<string, Partial<Record<CaraDiente, EstadoCara>>>;
  diagnostico: string;
  notas_doctor: string;
  matricula: string;
  fecha_ficha: string;
}
