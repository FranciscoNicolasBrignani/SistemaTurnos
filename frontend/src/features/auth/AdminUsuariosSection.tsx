import React, { useCallback, useEffect, useState } from 'react';
import { authService } from '../../services/authService';
import type { UsuarioSistema } from '../../types';

interface AdminUsuariosSectionProps {
  token: string;
  currentUserId: number;
  onCerrarSesion: () => void;
}

export const AdminUsuariosSection: React.FC<AdminUsuariosSectionProps> = ({
  token,
  currentUserId,
  onCerrarSesion,
}) => {
  const [usuarios, setUsuarios] = useState<UsuarioSistema[]>([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargarUsuarios = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const lista = await authService.listarUsuariosAdmin(token, onCerrarSesion);
      setUsuarios(lista);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar los usuarios.');
    } finally {
      setCargando(false);
    }
  }, [onCerrarSesion, token]);

  useEffect(() => {
    void cargarUsuarios();
  }, [cargarUsuarios]);

  const ejecutarAccion = async (
    userId: number,
    accion: 'aprobar' | 'rechazar' | 'eliminar'
  ) => {
    setCargando(true);
    setError(null);
    try {
      await authService.gestionarUsuarioAdmin(userId, accion, token, onCerrarSesion);
      await cargarUsuarios();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el usuario.');
    } finally {
      setCargando(false);
    }
  };

  const pendientes = usuarios.filter((u) => u.estado_aprobacion === 'pendiente').length;

  return (
    <section className="seccion-profesionales no-print">
      <div className="seccion-turnos-header">
        <h2>Autorización de usuarios ({pendientes} pendientes)</h2>
        <button
          type="button"
          className="btn-sm btn-secundario"
          disabled={cargando}
          onClick={() => void cargarUsuarios()}
        >
          {cargando ? 'Actualizando...' : 'Refrescar lista'}
        </button>
      </div>

      {error && <div className="mensaje-error" role="alert">{error}</div>}

      <div className="tabla-wrapper">
        <table className="tabla-turnos">
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Email</th>
              <th>Rol</th>
              <th>Estado</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {usuarios.length === 0 ? (
              <tr>
                <td colSpan={5} className="celda-vacia-filtro">
                  {cargando ? 'Cargando usuarios...' : 'No hay usuarios registrados.'}
                </td>
              </tr>
            ) : (
              usuarios.map((u) => {
                const estado = u.estado_aprobacion || 'aprobado';
                const esPropio = u.id === currentUserId;
                return (
                  <tr key={u.id}>
                    <td><strong>{u.nombre}</strong></td>
                    <td>{u.email}</td>
                    <td>{u.rol}</td>
                    <td>
                      <span className={`badge estado-${estado === 'aprobado' ? 'pago' : 'falta-pagar'}`}>
                        {estado}
                      </span>
                    </td>
                    <td className="celda-acciones">
                      <div className="celda-acciones-inner">
                        {estado !== 'aprobado' && (
                          <button
                            type="button"
                            className="btn-sm btn-agendar-slot"
                            disabled={cargando}
                            onClick={() => void ejecutarAccion(u.id, 'aprobar')}
                          >
                            Aprobar
                          </button>
                        )}
                        {estado !== 'rechazado' && !esPropio && (
                          <button
                            type="button"
                            className="btn-sm btn-editar"
                            disabled={cargando}
                            onClick={() => void ejecutarAccion(u.id, 'rechazar')}
                          >
                            Rechazar
                          </button>
                        )}
                        {!esPropio && (
                          <button
                            type="button"
                            className="btn-sm btn-eliminar"
                            disabled={cargando}
                            onClick={() => void ejecutarAccion(u.id, 'eliminar')}
                          >
                            Eliminar
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
