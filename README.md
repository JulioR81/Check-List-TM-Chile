# Check List de Apertura · Trattoria Mambrino

Aplicación web para gestionar el check list de apertura de locales (primer local: **Alto Las Condes, Santiago de Chile**).
Los datos se guardan en **Supabase** (PostgreSQL) y la app se publica en **Render** como sitio estático.

## Qué hace
- Inicio de sesión con correo y contraseña (Supabase Auth).
- Solo entran los correos autorizados, con 3 roles:
  | Rol | Puede |
  |---|---|
  | **admin** | Todo: usuarios, locales, eliminar áreas y responsables |
  | **editor** | Crear, modificar y eliminar tareas; crear/editar áreas y responsables |
  | **lector** | Solo ver y exportar |
- Crear, modificar y eliminar **tareas, subtareas, áreas, responsables y locales**.
- Fotos de evidencia por tarea (almacenamiento privado en Supabase Storage).
- **Historial** de todos los cambios (quién, cuándo, qué cambió).
- Cambios en **tiempo real** entre usuarios y control de conflictos (si dos personas editan la misma tarea, la segunda recibe aviso en vez de sobrescribir).
- Filtros, KPIs de avance, exportar a Excel (copiar) y descargar CSV.

## Base de datos

```mermaid
erDiagram
  locales ||--o{ areas : tiene
  bloques ||--o{ areas : agrupa
  areas ||--o{ tareas : contiene
  tareas ||--o{ tareas : "subtareas (padre_id)"
  responsables ||--o{ tareas : "responsable de"
  estados ||--o{ tareas : estado
  prioridades ||--o{ tareas : prioridad
  tareas ||--o{ tarea_fotos : evidencia
  usuarios_autorizados }o..o{ historial : "registra cambios"
```

| Tabla | Para qué |
|---|---|
| `locales` | Cada restaurante a abrir (código, marca, ciudad, fecha de apertura) |
| `bloques` | Operaciones · Áreas de soporte · Proyecto Chile |
| `areas` | Áreas del check list por local (orden, bloque) |
| `tareas` | Tareas y subtareas (1 nivel), responsable, fecha límite, estado, prioridad, nota |
| `responsables` | Personas o áreas responsables (nombre único) |
| `estados`, `prioridades` | Catálogos |
| `tarea_fotos` | Fotos de evidencia (ruta en Storage) |
| `usuarios_autorizados` | Lista de correos con acceso y su rol |
| `historial` | Auditoría automática de cada alta, cambio y baja |

Vistas para reportes: `v_avance_area` (avance por área) y `v_tareas_detalle` (todo en una tabla plana).

Reglas que aplica la propia base de datos (no se pueden saltar desde la app):
- Seguridad por filas (RLS) según rol.
- Solo un nivel de subtareas; la subtarea siempre hereda el área de su tarea principal.
- Al mover una tarea de área, sus subtareas la acompañan.
- Fecha de completado y "modificado por" automáticos.
- Siempre debe quedar al menos un administrador activo.
- Longitudes máximas y formatos de correo validados.

Scripts en `supabase/` (ya aplicados): `01_esquema.sql`, `02_datos_catalogos.sql` (las tareas se cargaron directo en la base, no están en el repositorio).

## Estructura
```
public/
  index.html   página
  base.css     estilos originales del check list
  app.css      estilos nuevos (login, administración)
  config.js    URL y clave pública de Supabase
  app.js       lógica de la aplicación
render.yaml    configuración de despliegue en Render
```

## Despliegue en Render
Sitio estático: *Publish directory* = `public`, *Build command* = `echo ok`. Cada push a `main` vuelve a desplegar.

## Primer uso
1. Entra a la URL de Render → **Crear cuenta** con el correo del administrador (ya autorizado).
2. Confirma tu correo con el enlace que envía Supabase.
3. Inicia sesión → **Administración → Usuarios** para autorizar a tu equipo.
