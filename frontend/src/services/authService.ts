import type { LoginResponse, UsuarioSistema } from '../types';
import { apiRequest } from './apiClient';

export interface RegisterPayload {
  nombre: string;
  email: string;
  password: string;
  rol?: 'recepcion' | 'admin';
}

export const authService = {
  login(usernameOrEmail: string, password: string): Promise<LoginResponse> {
    return apiRequest<LoginResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: usernameOrEmail, password }),
    });
  },

  register(payload: RegisterPayload): Promise<LoginResponse> {
    return apiRequest<LoginResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        rol: 'recepcion',
        ...payload,
      }),
    });
  },

  listarUsuariosAdmin(
    token: string,
    onUnauthorized?: () => void
  ): Promise<UsuarioSistema[]> {
    return apiRequest<UsuarioSistema[]>('/admin/usuarios', {
      token,
      onUnauthorized,
    });
  },

  gestionarUsuarioAdmin(
    userId: number,
    accion: 'aprobar' | 'rechazar' | 'eliminar',
    token: string,
    onUnauthorized?: () => void
  ): Promise<void> {
    const path =
      accion === 'eliminar'
        ? `/admin/usuarios/${userId}`
        : `/admin/usuarios/${userId}/${accion}`;
    const method = accion === 'eliminar' ? 'DELETE' : 'POST';

    return apiRequest<void>(path, {
      method,
      token,
      onUnauthorized,
    });
  },
};
