-- T-121 · Lecciones por bloques, pieza 3: mover un bloque en una sola sentencia.
--
-- POR QUE. `moveLessonAction` reordena con tres sentencias por PostgREST (A a una posicion temporal,
-- B al lugar de A, A al lugar de B). Un corte entre la primera y la tercera deja el bloque en la
-- posicion temporal: un hueco en la pila que la docente no puede arreglar desde el panel. Aca el
-- intercambio es UN UPDATE: `lesson_blocks_position_key` es DEFERRABLE (0083), asi que el UNIQUE se
-- valida al final de la sentencia y no fila por fila.
--
-- QUIEN. SECURITY INVOKER: corre con la sesion de la docente y decide la RLS de `lesson_blocks`
-- (leer: `can_read_lesson_blocks`; escribir: `owns_course` y `can_author`). Sin bypass nuevo.
--   ·  1  movido
--   ·  0  ya estaba en el borde
--   · -1  el bloque no existe, es de otro curso o la sesion no lo ve
-- Si la sesion lo ve pero no puede escribirlo (admin), el UPDATE alcanza 0 filas y se rechaza con
-- 42501: un intercambio a medias no puede quedar.
--
-- CARRERA. Antes de elegir el vecino se bloquean las filas de la leccion en orden de posicion: dos
-- movimientos simultaneos de la misma pila se serializan y el segundo relee la posicion.

create or replace function public.move_lesson_block(p_course_id uuid, p_block_id uuid, p_direction text)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_lesson   uuid;
  v_pos      integer;
  v_other    uuid;
  v_other_pos integer;
  v_count    integer;
begin
  if p_direction is null or p_direction not in ('up', 'down') then
    raise exception 'move_lesson_block: direccion invalida' using errcode = '22023';
  end if;

  select b.lesson_id into v_lesson
    from public.lesson_blocks b
   where b.id = p_block_id and b.course_id = p_course_id;
  if not found then
    return -1;
  end if;

  perform 1 from public.lesson_blocks b where b.lesson_id = v_lesson order by b.position for update;

  select b.position into v_pos from public.lesson_blocks b where b.id = p_block_id and b.course_id = p_course_id;
  if not found then
    -- La fila no paso el USING de UPDATE (lee pero no escribe) o la borraron mientras esperaba.
    if exists (select 1 from public.lesson_blocks b where b.id = p_block_id) then
      raise exception 'move_lesson_block: sin permiso para mover este bloque' using errcode = '42501';
    end if;
    return -1;
  end if;

  if p_direction = 'up' then
    select b.id, b.position into v_other, v_other_pos
      from public.lesson_blocks b
     where b.lesson_id = v_lesson and b.position < v_pos
     order by b.position desc
     limit 1;
  else
    select b.id, b.position into v_other, v_other_pos
      from public.lesson_blocks b
     where b.lesson_id = v_lesson and b.position > v_pos
     order by b.position asc
     limit 1;
  end if;
  if v_other is null then
    return 0;
  end if;

  update public.lesson_blocks b
     set position = case when b.id = p_block_id then v_other_pos else v_pos end
   where b.id in (p_block_id, v_other);
  get diagnostics v_count = row_count;
  if v_count <> 2 then
    raise exception 'move_lesson_block: sin permiso para mover este bloque' using errcode = '42501';
  end if;
  return 1;
end;
$$;

-- Regla de 0005:153: ninguna funcion nueva queda con EXECUTE para PUBLIC.
revoke execute on all functions in schema public from public;
revoke execute on function public.move_lesson_block(uuid, uuid, text) from anon;
grant execute on function public.move_lesson_block(uuid, uuid, text) to authenticated;
