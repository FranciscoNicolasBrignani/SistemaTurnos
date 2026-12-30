import type { Profesional, ProfesionalPayload } from '../types';
import { apiRequest } from './apiClient';

export const profesionalesService = {
  listar(token: string, onUnauthorized?: () => void): Promise<Profesional[]> {
    return apiRequest<Profesional[]>('/profesionales', {
      token,
      onUnauthorized,
    });
  },

  crear(
    payload: ProfesionalPayload,
    token: string,
    onUnauthorized?: () => void
  ): Promise<Profesional> {
    return apiRequest<Profesional>('/profesionales', {
      method: 'POST',
      token,
      onUnauthorized,
      body: JSON.stringify(payload),
    });
  },

  actualizar(
    id: number,
    payload: ProfesionalPayload,
    token: string,
    onUnauthorized?: () => void
  ): Promise<Profesional> {
    return apiRequest<Profesional>(`/profesionales/${id}`, {
      method: 'PUT',
      token,
      onUnauthorized,
      body: JSON.stringify(payload),
    });
  },

  eliminar(id: number, token: string, onUnauthorized?: () => void): Promise<void> {
    return apiRequest<void>(`/profesionales/${id}`, {
      method: 'DELETE',
      token,
      onUnauthorized,
    });
  },
};
