-- Catálogos, local Alto Las Condes, 20 áreas y administrador inicial
insert into public.estados(codigo,nombre,orden,cuenta_en_avance,es_final) values
('pendiente','Pendiente',1,true,false),('proceso','En proceso',2,true,false),('ok','Completado',3,true,true),('na','No aplica',4,false,true);
insert into public.prioridades(codigo,nombre,orden) values ('alta','Alta',1),('media','Media',2),('baja','Baja',3);
insert into public.bloques(nombre,orden) values ('Operaciones',1),('Áreas de soporte',2),('Proyecto Chile',3);
insert into public.locales(codigo,marca,nombre,ciudad,pais,titulo_checklist,fecha_apertura)
values ('TM-ALC','Trattoria Mambrino','Alto Las Condes','Santiago','Chile','Check List de Apertura','2026-11-20');
insert into public.areas(local_id,bloque_id,nombre,orden,codigo_origen)
select (select id from public.locales where codigo='TM-ALC'), b.id, v.nombre, v.ord*10, 'a'||v.ord
from (values (1,'OPERACIONES','Operaciones'),(2,'USUARIOS Y CONTRASEÑAS','Operaciones'),(3,'TESORERÍA','Áreas de soporte'),(4,'LOGÍSTICA','Áreas de soporte'),(5,'CONTABILIDAD','Áreas de soporte'),(6,'BIENESTAR SOCIAL','Áreas de soporte'),(7,'SEGURIDAD Y SALUD EN EL TRABAJO','Áreas de soporte'),(8,'SISTEMAS','Áreas de soporte'),(9,'MANTENIMIENTO','Áreas de soporte'),(10,'TI – PROYECTO CHILE','Proyecto Chile'),(11,'PROCURADURÍA','Proyecto Chile'),(12,'DESARROLLO','Proyecto Chile'),(13,'MARKETING','Proyecto Chile'),(14,'RRHH','Proyecto Chile'),(15,'ENTRENAMIENTO','Proyecto Chile'),(16,'LEGAL','Proyecto Chile'),(17,'FINANZAS','Proyecto Chile'),(18,'PROYECTOS (OBRA)','Proyecto Chile'),(19,'OPERACIONES COCINA','Operaciones'),(20,'COMPRAS VARIAS','Operaciones')) v(ord,nombre,bloque)
join public.bloques b on b.nombre=v.bloque;
insert into public.usuarios_autorizados(email,nombre,rol) values ('TU_CORREO@dominio.com','Administrador','admin');
