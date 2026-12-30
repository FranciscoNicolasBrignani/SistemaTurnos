export type RolUsuario = 'admin' | 'recepcion';
export type EstadoAprobacion = 'pendiente' | 'aprobado' | 'rechazado';

export interface UsuarioSesion {
  id: number;
  nombre: string;
  email: string;
  rol: RolUsuario;
  token: string;
}

export interface UsuarioSistema {
  id: number;
  nombre: string;
  email: string;
  rol: RolUsuario | string;
  estado_aprobacion?: EstadoAprobacion;
  creado_en?: string;
}

export interface LoginResponse {
  access_token?: string;
  token_type?: string;
  message?: string;
  pendiente_aprobacion?: boolean;
  usuario?: {
    id: number;
    nombre: string;
    email: string;
    rol: RolUsuario | string;
    estado_aprobacion?: EstadoAprobacion;
  };
}
