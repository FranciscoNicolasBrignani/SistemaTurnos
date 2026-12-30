import {
  STORAGE_RECORDATORIOS_KEY,
  STORAGE_SESION_KEY,
} from '../constants/agenda';
import type { RegistroRecordatorio, UsuarioSesion } from '../types';

export const leerSesionStorage = (): UsuarioSesion | null => {
  try {
    const raw = window.localStorage.getItem(STORAGE_SESION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && parsed.token && parsed.nombre ? parsed : null;
  } catch {
    return null;
  }
};

export const guardarSesionStorage = (sesion: UsuarioSesion | null): void => {
  try {
    if (sesion) {
      window.localStorage.setItem(STORAGE_SESION_KEY, JSON.stringify(sesion));
    } else {
      window.localStorage.removeItem(STORAGE_SESION_KEY);
    }
  } catch (error) {
    console.error('Error al guardar sesión:', error);
  }
};

export const leerRecordatoriosStorage = (): Record<string, RegistroRecordatorio> => {
  try {
    const raw = window.localStorage.getItem(STORAGE_RECORDATORIOS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

export const guardarRecordatoriosStorage = (
  data: Record<string, RegistroRecordatorio>
): void => {
  try {
    window.localStorage.setItem(STORAGE_RECORDATORIOS_KEY, JSON.stringify(data));
  } catch (error) {
    console.error('No se pudieron guardar los recordatorios en localStorage:', error);
  }
};
