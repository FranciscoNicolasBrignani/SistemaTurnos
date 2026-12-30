import type { FichaClinica, Turno, TurnoPayload } from '../types';
import { apiRequest } from './apiClient';

export const turnosService = {
  listar(token: string, onUnauthorized?: () => void): Promise<Turno[]> {
    return apiRequest<Turno[]>('/turnos', {
      token,
      onUnauthorized,
    });
  },

  crear(
    payload: TurnoPayload,
    token: string,
    onUnauthorized?: () => void
  ): Promise<Turno> {
    return apiRequest<Turno>('/turnos', {
      method: 'POST',
      token,
      onUnauthorized,
      body: JSON.stringify(payload),
    });
  },

  actualizar(
    id: number,
    payload: TurnoPayload,
    token: string,
    onUnauthorized?: () => void
  ): Promise<Turno> {
    return apiRequest<Turno>(`/turnos/${id}`, {
      method: 'PUT',
      token,
      onUnauthorized,
      body: JSON.stringify(payload),
    });
  },

  eliminar(id: number, token: string, onUnauthorized?: () => void): Promise<void> {
    return apiRequest<void>(`/turnos/${id}`, {
      method: 'DELETE',
      token,
      onUnauthorized,
    });
  },

  guardarFicha(
    turnoId: number,
    ficha: FichaClinica,
    token: string,
    onUnauthorized?: () => void
  ): Promise<Turno> {
    return apiRequest<Turno>(`/turnos/${turnoId}/ficha`, {
      method: 'PUT',
      token,
      onUnauthorized,
      body: JSON.stringify(ficha),
    });
  },

  descartarRecordatorio(
    turnoId: number,
    token: string,
    onUnauthorized?: () => void
  ): Promise<Turno> {
    return apiRequest<Turno>(`/turnos/${turnoId}/recordatorio/descartar`, {
      method: 'POST',
      token,
      onUnauthorized,
    });
  },
};
