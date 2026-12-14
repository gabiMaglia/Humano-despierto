// T-121 · Mover un bloque de leccion (0085, `move_lesson_block`).
//
// POR QUE UNA FUNCION. Reordenar como `moveLessonAction` son tres sentencias por PostgREST
// (A -> temporal, B -> lugar de A, A -> lugar de B): un corte entre la primera y la tercera deja el
// bloque en la posicion temporal, un hueco que la docente no puede arreglar. La funcion intercambia
// las dos posiciones en UNA sentencia (el UNIQUE es diferible: se valida al final de la sentencia),
// con la sesion de la docente: la RLS de `lesson_blocks` decide quien mueve.

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { bootDatabase, asUser, asAnon, attempt } from '../harness/db.mjs';
import { seed, ID } from './seed.mjs';

const DUENA = { sub: ID.teacherA, userRole: 'teacher' };
const OTRA_DOCENTE = { sub: ID.teacherB, userRole: 'teacher' };
const ALUMNA = { sub: ID.student, userRole: 'student' };
const ADMIN = { sub: ID.admin, userRole: 'admin' };

const L = '61211000-0000-4000-8000-000000000001';
const LB = '61211000-0000-4000-8000-000000000002';
const MODULO_B = '51211000-0000-4000-8000-000000000002';

const owner = async (db, sql, params = []) => {
  await db.exec('reset role;');
  return db.query(sql, params);
};

const mover = (db, actor, curso, bloque, dir) =>
  asUser(db, actor, () => attempt(db, `select public.move_lesson_block($1, $2, $3) as r`, [curso, bloque, dir]));

const orden = async (db, leccion = L) =>
  (await owner(db, `select id, position from public.lesson_blocks where lesson_id = $1 order by position`, [leccion])).rows;

// Tres bloques con huecos a proposito (1, 3, 7): el vecino es el siguiente en orden, no position +- 1.
let A, B, C;
const reset = async (db) => {
  await owner(db, `delete from public.lesson_blocks where lesson_id = $1`, [L]);
  const ins = async (pos, body) =>
    (
      await owner(
        db,
        `insert into public.lesson_blocks (course_id, lesson_id, position, type, body) values ($1, $2, $3, 'text', $4) returning id`,
        [ID.courseA, L, pos, body],
      )
    ).rows[0].id;
  A = await ins(1, 'a');
  B = await ins(3, 'b');
  C = await ins(7, 'c');
};

describe('T-121 · move_lesson_block', () => {
  let db;
  before(async () => {
    ({ db } = await bootDatabase());
    await seed(db);
    await owner(db, `insert into public.lessons (id, course_id, module_id, position, title) values ($1, $2, $3, 40, 'Bloques')`, [
      L,
      ID.courseA,
      ID.moduleA,
    ]);
    await owner(db, `insert into public.course_modules (id, course_id, position, title) values ($1, $2, 1, 'MB')`, [MODULO_B, ID.courseB]);
    await owner(db, `insert into public.lessons (id, course_id, module_id, position, title) values ($1, $2, $3, 1, 'B')`, [
      LB,
      ID.courseB,
      MODULO_B,
    ]);
  });
  after(async () => db?.close());

  test('la duena baja el primero: intercambia con el vecino, mismas posiciones, sin huecos nuevos', async () => {
    await reset(db);
    const r = await mover(db, DUENA, ID.courseA, A, 'down');
    assert.equal(r.rows?.[0]?.r, 1, r.message);
    assert.deepEqual(await orden(db), [
      { id: B, position: 1 },
      { id: A, position: 3 },
      { id: C, position: 7 },
    ]);
  });

  test('la duena sube el ultimo: salta el hueco hasta su vecino', async () => {
    await reset(db);
    const r = await mover(db, DUENA, ID.courseA, C, 'up');
    assert.equal(r.rows?.[0]?.r, 1, r.message);
    assert.deepEqual(await orden(db), [
      { id: A, position: 1 },
      { id: C, position: 3 },
      { id: B, position: 7 },
    ]);
  });

  test('bordes: subir el primero o bajar el ultimo no cambia nada (0)', async () => {
    await reset(db);
    const antes = await orden(db);
    assert.equal((await mover(db, DUENA, ID.courseA, A, 'up')).rows?.[0]?.r, 0);
    assert.equal((await mover(db, DUENA, ID.courseA, C, 'down')).rows?.[0]?.r, 0);
    assert.deepEqual(await orden(db), antes);
  });

  test('ida y vuelta deja todo como estaba', async () => {
    await reset(db);
    const antes = await orden(db);
    await mover(db, DUENA, ID.courseA, B, 'up');
    await mover(db, DUENA, ID.courseA, B, 'down');
    assert.deepEqual(await orden(db), antes);
  });

  test('direccion invalida: error de argumento, nada cambia', async () => {
    await reset(db);
    const antes = await orden(db);
    const r = await mover(db, DUENA, ID.courseA, A, 'left');
    assert.equal(r.code, '22023');
    assert.deepEqual(await orden(db), antes);
  });

  test('un bloque de otro curso con el courseId propio: -1, nada cambia', async () => {
    await reset(db);
    const otro = (
      await owner(
        db,
        `insert into public.lesson_blocks (course_id, lesson_id, position, type, body) values ($1, $2, 1, 'text', 'x'), ($1, $2, 2, 'text', 'y') returning id`,
        [ID.courseB, LB],
      )
    ).rows[0].id;
    const r = await mover(db, DUENA, ID.courseA, otro, 'down');
    assert.equal(r.rows?.[0]?.r, -1, r.message);
    assert.deepEqual(
      (await orden(db, LB)).map((x) => x.position),
      [1, 2],
    );
    assert.equal((await orden(db, LB))[0].id, otro);
  });

  // O3 (QA T-121): la RLS no la frena (es la duena de los dos cursos); solo el filtro por course_id.
  test('la misma duena: un bloque de su SEGUNDO curso con el courseId del primero: -1, nada cambia', async () => {
    await reset(db);
    const C2 = '41211000-0000-4000-8000-000000000003';
    const M2 = '51211000-0000-4000-8000-000000000003';
    const L2 = '61211000-0000-4000-8000-000000000003';
    await owner(db, `delete from public.courses where id = $1`, [C2]);
    await owner(
      db,
      `insert into public.courses (id, slug, title, discipline, level, price_cents, teacher_id, status) values ($1, 'segundo-curso-t121', 'Segundo', 'tarot', 'iniciacion', 1000, $2, 'draft')`,
      [C2, ID.teacherA],
    );
    await owner(db, `insert into public.course_modules (id, course_id, position, title) values ($1, $2, 1, 'M2')`, [M2, C2]);
    await owner(db, `insert into public.lessons (id, course_id, module_id, position, title) values ($1, $2, $3, 1, 'L2')`, [L2, C2, M2]);
    const ids = (
      await owner(
        db,
        `insert into public.lesson_blocks (course_id, lesson_id, position, type, body) values ($1, $2, 1, 'text', 'x'), ($1, $2, 2, 'text', 'y') returning id`,
        [C2, L2],
      )
    ).rows.map((r) => r.id);
    for (const [bloque, dir] of [[ids[0], 'down'], [ids[1], 'up']]) {
      const r = await mover(db, DUENA, ID.courseA, bloque, dir);
      assert.equal(r.rows?.[0]?.r, -1, r.message);
    }
    assert.deepEqual((await orden(db, L2)).map((x) => x.id), ids);
    // Con el curso correcto si se mueve: la prueba no pasa por un permiso que falte.
    assert.equal((await mover(db, DUENA, C2, ids[0], 'down')).rows?.[0]?.r, 1);
  });

  test('otra docente, con el curso real: -1 (no ve el bloque), nada cambia', async () => {
    await reset(db);
    const antes = await orden(db);
    const r = await mover(db, OTRA_DOCENTE, ID.courseA, A, 'down');
    assert.equal(r.rows?.[0]?.r, -1, r.message);
    assert.deepEqual(await orden(db), antes);
  });

  test('docente degradada (rol student en profiles): -1, nada cambia', async () => {
    await reset(db);
    const antes = await orden(db);
    await owner(db, `update public.profiles set role = 'student' where id = $1`, [ID.teacherA]);
    try {
      const r = await mover(db, { sub: ID.teacherA, userRole: 'teacher' }, ID.courseA, A, 'down');
      assert.equal(r.rows?.[0]?.r, -1, r.message);
    } finally {
      await owner(db, `update public.profiles set role = 'teacher' where id = $1`, [ID.teacherA]);
    }
    assert.deepEqual(await orden(db), antes);
  });

  test('alumna inscripta (leccion en borrador, no ve los bloques): -1', async () => {
    await reset(db);
    const r = await mover(db, ALUMNA, ID.courseA, A, 'down');
    assert.equal(r.rows?.[0]?.r, -1, r.message);
  });

  test('admin lee los bloques pero no los escribe: rechazo 42501 y nada cambia', async () => {
    await reset(db);
    const antes = await orden(db);
    const r = await mover(db, ADMIN, ID.courseA, A, 'down');
    assert.equal(r.code, '42501', r.message);
    assert.deepEqual(await orden(db), antes);
  });

  test('anon no tiene EXECUTE', async () => {
    await reset(db);
    const r = await asAnon(db, () => attempt(db, `select public.move_lesson_block($1, $2, 'down')`, [ID.courseA, A]));
    assert.equal(r.code, '42501');
  });

  test('EXECUTE: authenticated si; anon y public no', async () => {
    const q = async (rol) =>
      (
        await owner(db, `select has_function_privilege($1, 'public.move_lesson_block(uuid, uuid, text)', 'execute') as ok`, [rol])
      ).rows[0].ok;
    assert.equal(await q('authenticated'), true);
    assert.equal(await q('anon'), false);
  });

  test('INVOKER y search_path vacio', async () => {
    const r = (
      await owner(
        db,
        `select prosecdef, proconfig from pg_proc where oid = 'public.move_lesson_block(uuid, uuid, text)'::regprocedure`,
      )
    ).rows[0];
    assert.equal(r.prosecdef, false);
    assert.deepEqual(r.proconfig, ['search_path=""']);
  });

  test('control de mutacion: una funcion que mueve a position +- 1 deja duplicados o falla con huecos', async () => {
    await reset(db);
    const { rows } = await owner(db, `select pg_get_functiondef('public.move_lesson_block(uuid, uuid, text)'::regprocedure) as def`);
    try {
      await owner(
        db,
        `create or replace function public.move_lesson_block(p_course_id uuid, p_block_id uuid, p_direction text)
         returns integer language plpgsql set search_path = '' as $f$
         begin
           update public.lesson_blocks set position = position + case when p_direction = 'down' then 1 else -1 end
            where id = p_block_id and course_id = p_course_id;
           return 1;
         end $f$`,
      );
      await mover(db, DUENA, ID.courseA, A, 'down');
      const ids = (await orden(db)).map((x) => x.id);
      assert.notDeepEqual(ids, [B, A, C], 'la mutacion no deberia producir el intercambio correcto');
    } finally {
      await owner(db, rows[0].def);
    }
  });
});
