# SistemaTurnos

Aplicación web full-stack para la gestión y seguimiento de turnos, desarrollada con React, TypeScript y Vite en el frontend, y FastAPI con SQLite en el backend.

## Características principales

- **Gestión de turnos (CRUD):** Creación, consulta, edición y eliminación de turnos persistidos en SQLite.
- **Información operativa y contable:** Registro de paciente, teléfono, fecha, hora, profesional, prestación, valor de la consulta, pago al profesional, medio de pago, estado y aviso.
- **Reglas diferenciadas al agendar y editar:**
  - Al crear un turno, el campo **Aviso** se limita a `Confirmado` y `Por confirmar`.
  - Al editar un turno, se habilitan todos los estados y avisos disponibles para su seguimiento.
- **Validación de fecha y horario:** Control tanto en frontend como en backend para evitar asignar turnos en fechas u horarios pasados.
- **Identificación visual:** Etiquetas de colores y bordes diferenciados por estado, medio de pago y aviso, con vista previa al agendar y editar.
- **Filtros de seguimiento:** Filtrado combinado por medio de pago, estado y aviso, con contador de resultados y opción para limpiar filtros.
