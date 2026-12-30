import React, { useState } from 'react';
import { authService } from '../../services/authService';
import type { UsuarioSesion } from '../../types';

interface AuthScreenProps {
  onLoginSuccess: (sesion: UsuarioSesion) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onLoginSuccess }) => {
  const [modoAuth, setModoAuth] = useState<'login' | 'register'>('login');
  const [authNombre, setAuthNombre] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authAviso, setAuthAviso] = useState<string | null>(null);
  const [cargandoAuth, setCargandoAuth] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cargandoAuth) return;
    setAuthError(null);
    setAuthAviso(null);
    setCargandoAuth(true);

    const usuarioIngresado = authEmail.trim();

    try {
      if (modoAuth === 'register') {
        const data = await authService.register({
          nombre: authNombre.trim(),
          email: usuarioIngresado,
          password: authPassword,
          rol: 'recepcion',
        });
        setAuthAviso(
          data?.message ||
            'Solicitud enviada. El administrador debe aprobar tu cuenta antes de iniciar sesión.'
        );
        setAuthPassword('');
        setAuthNombre('');
        setModoAuth('login');
        return;
      }

      const data = await authService.login(usuarioIngresado, authPassword);

      if (!data?.access_token) {
        setAuthError(
          data?.message ||
            'Tu cuenta aún no tiene acceso habilitado. Consultá con el administrador.'
        );
        return;
      }

      onLoginSuccess({
        id: data.usuario?.id ?? 0,
        nombre: data.usuario?.nombre ?? (authNombre.trim() || usuarioIngresado),
        email: data.usuario?.email ?? usuarioIngresado,
        rol: data.usuario?.rol === 'admin' ? 'admin' : 'recepcion',
        token: data.access_token,
      });
      setAuthPassword('');
      setAuthNombre('');
    } catch (error) {
      const mensaje =
        error instanceof Error
          ? error.message
          : 'No se pudo iniciar sesión o registrar. Revisá los datos.';
      setAuthError(mensaje);
    } finally {
      setCargandoAuth(false);
    }
  };

  return (
    <div className="app-container">
      <section className="seccion-profesionales">
        <div className="seccion-turnos-header">
          <h2>
            {modoAuth === 'login'
              ? 'Iniciar sesión en la agenda'
              : 'Solicitar acceso a la agenda'}
          </h2>
        </div>

        <form onSubmit={handleSubmit} className="formulario">
          {modoAuth === 'register' && (
            <div className="campo">
              <label htmlFor="authNombre">Nombre y apellido</label>
              <input
                id="authNombre"
                type="text"
                placeholder="Ej: Lucía Fernández"
                value={authNombre}
                onChange={(e) => setAuthNombre(e.target.value)}
                disabled={cargandoAuth}
                required
              />
            </div>
          )}

          <div className="campo">
            <label htmlFor="authEmail">
              {modoAuth === 'login'
                ? 'Usuario o correo electrónico'
                : 'Correo electrónico'}
            </label>
            <input
              id="authEmail"
              type={modoAuth === 'login' ? 'text' : 'email'}
              placeholder={
                modoAuth === 'login'
                  ? 'admin o recepcion@clinica.com'
                  : 'recepcion@clinica.com'
              }
              value={authEmail}
              onChange={(e) => setAuthEmail(e.target.value)}
              disabled={cargandoAuth}
              required
            />
          </div>

          <div className="campo">
            <label htmlFor="authPassword">Contraseña</label>
            <input
              id="authPassword"
              type="password"
              placeholder="Ingresá tu contraseña"
              value={authPassword}
              onChange={(e) => setAuthPassword(e.target.value)}
              disabled={cargandoAuth}
              required
            />
          </div>

          {authAviso && (
            <div className="mensaje-exito" role="status">
              {authAviso}
            </div>
          )}

          {authError && (
            <div className="mensaje-error" role="alert">
              {authError}
            </div>
          )}

          <button type="submit" className="btn_reservar" disabled={cargandoAuth}>
            {cargandoAuth
              ? 'Procesando...'
              : modoAuth === 'login'
                ? 'Ingresar'
                : 'Enviar solicitud'}
          </button>
        </form>

        <div className="prof-acciones-form">
          <button
            type="button"
            className="btn-sm btn-secundario"
            disabled={cargandoAuth}
            onClick={() => {
              setAuthError(null);
              setAuthAviso(null);
              setModoAuth(modoAuth === 'login' ? 'register' : 'login');
            }}
          >
            {modoAuth === 'login'
              ? '¿No tenés cuenta? Solicitá aprobación'
              : '¿Ya tenés cuenta aprobada? Iniciá sesión'}
          </button>
        </div>
      </section>
    </div>
  );
};
