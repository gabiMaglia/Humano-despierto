// T-120 ronda 3 · ADR-019 · Una ruta de archivo retirada no vuelve a adjuntarse nunca (0084).
//
// POR QUE EXISTE (D4, patron ABA). El reemplazo escribe la ruta nueva condicionado a la anterior y
// despues borra el objeto anterior. Ese compare-and-set mira el VALOR de `file_path`, no su historia:
// un reintento de la confirmacion vieja (T1 -> T0) pasaba entre el UPDATE y el borrado de la nueva, y
// las dos terminaban ok con el bloque en T0 y sin T0 ni T1 en Storage. La base recuerda toda ruta que
// dejo de valer (`lesson_file_retired`) y rechaza volver a escribirla, tambien a service_role.

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { bootDatabase, asService, asUser, asAnon, attempt } from '../harness/db.mjs';
import { seed, ID } from './seed.mjs';

const RETIRADA = '55000';
const L1 = '61210000-0000-4000-8000-000000000001';
const L2 = '61210000-0000-4000-8000-000000000002';
const LPUB = '61210000-0000-4000-8000-000000000003';
const CURSO_X = '41210000-0000-4000-8000-00000000000a';
const MODULO_X = '51210000-0000-4000-8000-00000000000a';
const LX = '61210000-0000-4000-8000-00000000000a';

let n = 0;
const uuid = () => `${(++n).toString(16).padStart(8, '0')}-0000-4000-8000-000000000000`;
const ruta = (leccion, curso = ID.courseA) => `lessons/${curso}/${leccion}/${uuid()}.pdf`;

const comoOwner = async (db, sql, params = []) => {
  await db.exec('reset role;');
  return db.query(sql, params);
};
const srv = (db, sql, params) => asService(db, () => attempt(db, sql, params));

let pos = 10;
const bloquePdf = async (db, leccion, path = null, curso = ID.courseA) =>
  (
    await comoOwner(
      db,
      `insert into public.lesson_blocks (course_id, lesson_id, position, type, file_path, file_name, size_bytes)
       values ($1, $2, $3, 'pdf', $4, $5, $6) returning id`,
      [curso, leccion, ++pos, path, path ? 'Apunte.pdf' : null, path ? 1000 : null],
    )
  ).rows[0].id;
const mover = (db, id, path) =>
  srv(db, `update public.lesson_blocks set file_path = $1, size_bytes = 1000, file_name = 'Apunte.pdf' where id = $2 returning id`, [path, id]);
const retirada = async (db, path) =>
  (await comoOwner(db, `select object_removed_at from public.lesson_file_retired where path = $1`, [path])).rows;

const sembrar = async (db) => {
  await seed(db);
  await comoOwner(
    db,
    `insert into public.lessons (id, course_id, module_id, position, title) values
       ($1, $4, $5, 30, 'Uno'), ($2, $4, $5, 31, 'Dos'), ($3, $4, $5, 32, 'Publicada sin video')`,
    [L1, L2, LPUB, ID.courseA, ID.moduleA],
  );
  await comoOwner(
    db,
    `insert into public.courses (id, slug, title, discipline, level, teacher_id) values ($1, 'curso-x', 'Curso X', 'tarot', 'iniciacion', $2)`,
    [CURSO_X, ID.teacherA],
  );
  await comoOwner(db, `insert into public.course_modules (id, course_id, position, title) values ($1, $2, 1, 'M')`, [MODULO_X, CURSO_X]);
  await comoOwner(db, `insert into public.lessons (id, course_id, module_id, position, title) values ($1, $2, $3, 1, 'X')`, [LX, CURSO_X, MODULO_X]);
};

describe('T-120 r3 · una ruta que deja de valer queda retirada', () => {
  let db;
  before(async () => {
    ({ db } = await bootDatabase());
    await sembrar(db);
  });
  after(async () => db?.close());

  test('UPDATE a otra ruta retira la anterior (sin marca de borrado)', async () => {
    const t0 = ruta(L1);
    const id = await bloquePdf(db, L1, t0);
    assert.deepEqual(await retirada(db, t0), []);
    const r = await mover(db, id, ruta(L1));
    assert.equal(r.rows?.length, 1, r.message);
    assert.deepEqual(await retirada(db, t0), [{ object_removed_at: null }]);
  });

  test('UPDATE a null retira la ruta', async () => {
    const t0 = ruta(L1);
    const id = await bloquePdf(db, L1, t0);
    const r = await srv(db, `update public.lesson_blocks set file_path = null, file_name = null, size_bytes = null where id = $1 returning id`, [id]);
    assert.equal(r.rows?.length, 1, r.message);
    assert.equal((await retirada(db, t0)).length, 1);
  });

  test('reescribir la MISMA ruta no la retira', async () => {
    const t0 = ruta(L1);
    const id = await bloquePdf(db, L1, t0);
    const r = await mover(db, id, t0);
    assert.equal(r.rows?.length, 1, r.message);
    assert.deepEqual(await retirada(db, t0), []);
  });

  test('DELETE de la fila (la duena, con su sesion) retira la ruta', async () => {
    const t0 = ruta(L1);
    const id = await bloquePdf(db, L1, t0);
    const r = await asUser(db, { sub: ID.teacherA, userRole: 'teacher' }, () =>
      attempt(db, `delete from public.lesson_blocks where id = $1 returning id`, [id]));
    assert.equal(r.rows?.length, 1, r.message);
    assert.equal((await retirada(db, t0)).length, 1);
  });

  test('borrar la leccion (cascada) retira las rutas de sus bloques', async () => {
    const t0 = ruta(L2);
    const t1 = ruta(L2);
    await bloquePdf(db, L2, t0);
    await bloquePdf(db, L2, t1);
    await comoOwner(db, `delete from public.lessons where id = $1`, [L2]);
    assert.equal((await retirada(db, t0)).length, 1);
    assert.equal((await retirada(db, t1)).length, 1);
  });

  test('borrar el curso (cascada) retira las rutas de sus bloques', async () => {
    const t0 = ruta(LX, CURSO_X);
    await bloquePdf(db, LX, t0, CURSO_X);
    await comoOwner(db, `delete from public.courses where id = $1`, [CURSO_X]);
    assert.equal((await retirada(db, t0)).length, 1);
  });

  test('D4 · el reintento de la confirmacion vieja (T1 -> T0) se rechaza, tambien a service_role', async () => {
    const t0 = ruta(L1);
    const t1 = ruta(L1);
    const id = await bloquePdf(db, L1, t0);
    // #1: T0 -> T1 condicionado a T0.
    const uno = await srv(db, `update public.lesson_blocks set file_path = $1 where id = $2 and file_path = $3 returning id`, [t1, id, t0]);
    assert.equal(uno.rows?.length, 1, uno.message);
    // #2: lee T1 y escribe T0 condicionado a T1. Antes de 0084 r3 esto pasaba.
    const dos = await srv(db, `update public.lesson_blocks set file_path = $1 where id = $2 and file_path = $3 returning id`, [t0, id, t1]);
    assert.equal(dos.code, RETIRADA, `T0 volvio a adjuntarse: ${dos.message}`);
    assert.match(dos.message, /lesson_file_retired/);
  });

  test('una ruta retirada no se adjunta a OTRO bloque (UPDATE) ni a uno nuevo (INSERT)', async () => {
    const t0 = ruta(L1);
    const id = await bloquePdf(db, L1, t0);
    await mover(db, id, ruta(L1));
    const otro = await bloquePdf(db, L1);
    const r = await mover(db, otro, t0);
    assert.equal(r.code, RETIRADA, r.message);
    const nuevo = await srv(
      db,
      `insert into public.lesson_blocks (course_id, lesson_id, position, type, file_path, file_name, size_bytes)
       values ($1, $2, 99, 'pdf', $3, 'A.pdf', 10) returning id`,
      [ID.courseA, L1, t0],
    );
    assert.equal(nuevo.code, RETIRADA, nuevo.message);
  });

  test('ni el owner de la base la readjunta: no hay bypass', async () => {
    const t0 = ruta(L1);
    const id = await bloquePdf(db, L1, t0);
    await mover(db, id, ruta(L1));
    await db.exec('reset role;');
    const r = await attempt(db, `update public.lesson_blocks set file_path = $1 where id = $2`, [t0, id]);
    assert.equal(r.code, RETIRADA, r.message);
  });

  test('reemplazar el unico PDF de una leccion publicada sin video sigue pasando', async () => {
    const t0 = ruta(LPUB);
    const id = await bloquePdf(db, LPUB, t0);
    const pub = await srv(db, `update public.lessons set is_published = true where id = $1 returning has_reading`, [LPUB]);
    assert.deepEqual(pub.rows, [{ has_reading: true }], pub.message);
    const r = await mover(db, id, ruta(LPUB));
    assert.equal(r.rows?.length, 1, r.message);
    assert.equal((await retirada(db, t0)).length, 1);
  });

  test('los dos triggers toman el candado consultivo de la ruta (serializa entre filas distintas)', async () => {
    const t0 = ruta(L1);
    const id = await bloquePdf(db, L1, t0);
    await db.exec('begin;');
    await asService(db, () => db.query(`update public.lesson_blocks set file_path = $1 where id = $2`, [ruta(L1), id]));
    const locks = (await db.query(`select count(*)::int as n from pg_locks where locktype = 'advisory' and classid = 1201`)).rows[0].n;
    await db.exec('rollback;');
    // Uno por la ruta vieja y otro por la nueva.
    assert.equal(locks, 2);
  });
});

describe('T-120 r3 · lesson_file_retired es solo de service_role', () => {
  let db;
  before(async () => {
    ({ db } = await bootDatabase());
    await sembrar(db);
    const id = await bloquePdf(db, L1, ruta(L1));
    await mover(db, id, ruta(L1));
  });
  after(async () => db?.close());

  const roles = [
    ['la duena', (fn) => asUser(db, { sub: ID.teacherA, userRole: 'teacher' }, fn)],
    ['la alumna', (fn) => asUser(db, { sub: ID.student, userRole: 'student' }, fn)],
    ['anon', (fn) => asAnon(db, fn)],
  ];
  for (const [quien, como] of roles) {
    test(`${quien} no lee, no inserta, no actualiza ni borra (42501)`, async () => {
      for (const sql of [
        `select path from public.lesson_file_retired`,
        `insert into public.lesson_file_retired (path) values ('lessons/x')`,
        `update public.lesson_file_retired set object_removed_at = now()`,
        `delete from public.lesson_file_retired`,
      ]) {
        const r = await como(() => attempt(db, sql));
        assert.equal(r.code, '42501', `${quien}: ${sql} -> ${r.message ?? 'paso'}`);
      }
    });
  }

  test('service_role lee y marca object_removed_at, y nada mas', async () => {
    const lee = await srv(db, `select path, retired_at, object_removed_at from public.lesson_file_retired`);
    assert.equal(lee.rows?.length, 1, lee.message);
    const marca = await srv(db, `update public.lesson_file_retired set object_removed_at = now() returning path`);
    assert.equal(marca.rows?.length, 1, marca.message);
    for (const sql of [
      `insert into public.lesson_file_retired (path) values ('lessons/x')`,
      `update public.lesson_file_retired set path = 'lessons/y'`,
      `update public.lesson_file_retired set retired_at = now()`,
      `delete from public.lesson_file_retired`,
    ]) {
      const r = await srv(db, sql);
      assert.equal(r.code, '42501', `service_role: ${sql} -> ${r.message ?? 'paso'}`);
    }
  });

  // T-121, deuda D-T120-4 (QA T-120 E14): la tabla es la garantia de que una ruta no vuelve. Un
  // TRUNCATE la vaciaria de un golpe; ningun rol de cliente ni service_role puede hacerlo.
  test('nadie trunca ni borra filas: TRUNCATE y DELETE negados a service_role, authenticated y anon', async () => {
    const tr = await srv(db, `truncate public.lesson_file_retired`);
    assert.equal(tr.code, '42501', `service_role trunco: ${tr.message ?? 'paso'}`);
    for (const [quien, como] of roles) {
      const r = await como(() => attempt(db, `truncate public.lesson_file_retired`));
      assert.equal(r.code, '42501', `${quien} trunco: ${r.message ?? 'paso'}`);
    }
    const priv = (
      await db.query(`
        select r.rol, p.priv, has_table_privilege(r.rol, 'public.lesson_file_retired', p.priv) as ok
          from (values ('service_role'), ('authenticated'), ('anon')) r(rol)
          cross join (values ('TRUNCATE'), ('DELETE')) p(priv)`)
    ).rows.filter((x) => x.ok);
    assert.deepEqual(priv, []);
    assert.equal((await srv(db, `select count(*)::int as n from public.lesson_file_retired`)).rows[0].n, 1);
  });

  test('RLS activada, sin policies', async () => {
    const r = (
      await db.query(`
        select (select relrowsecurity from pg_class where oid = 'public.lesson_file_retired'::regclass) as rls,
               (select count(*)::int from pg_policies where tablename = 'lesson_file_retired') as policies`)
    ).rows[0];
    assert.deepEqual(r, { rls: true, policies: 0 });
  });
});

describe('T-120 r3 · controles de mutacion', () => {
  const conMutacion = async (sqls) => {
    const { db } = await bootDatabase({ afterMigrations: sqls });
    await sembrar(db);
    return db;
  };

  test('sin el trigger que rechaza, D4 vuelve: T0 se readjunta', async () => {
    const db = await conMutacion([`drop trigger lesson_blocks_file_path_not_retired on public.lesson_blocks;`]);
    const t0 = ruta(L1);
    const id = await bloquePdf(db, L1, t0);
    await mover(db, id, ruta(L1));
    const r = await mover(db, id, t0);
    assert.equal(r.rows?.length, 1, `no era ese trigger lo que lo cortaba: ${r.message}`);
    await db.close();
  });

  test('sin el trigger que retira, la ruta vieja no queda anotada y se readjunta', async () => {
    const db = await conMutacion([`drop trigger lesson_blocks_retire_file_path on public.lesson_blocks;`]);
    const t0 = ruta(L1);
    const id = await bloquePdf(db, L1, t0);
    await mover(db, id, ruta(L1));
    assert.deepEqual(await retirada(db, t0), []);
    const r = await mover(db, id, t0);
    assert.equal(r.rows?.length, 1, r.message);
    await db.close();
  });

  test('D-T120-4 · con TRUNCATE concedido a service_role, el truncado pasa (el test de arriba lo veria)', async () => {
    const db = await conMutacion([`grant truncate on public.lesson_file_retired to service_role;`]);
    const id = await bloquePdf(db, L1, ruta(L1));
    await mover(db, id, ruta(L1));
    const r = await srv(db, `truncate public.lesson_file_retired`);
    assert.equal(r.ok, true, `la mutacion no abrio el truncado: ${r.message}`);
    await db.close();
  });

  test('sin el candado consultivo, el UPDATE no toma ninguno', async () => {
    const db = await conMutacion([
      `create or replace function public.lock_lesson_file_paths(p_a text, p_b text) returns void
         language sql security definer set search_path = '' as $$ select $$;`,
    ]);
    const id = await bloquePdf(db, L1, ruta(L1));
    await db.exec('begin;');
    await asService(db, () => db.query(`update public.lesson_blocks set file_path = $1 where id = $2`, [ruta(L1), id]));
    const locks = (await db.query(`select count(*)::int as n from pg_locks where locktype = 'advisory' and classid = 1201`)).rows[0].n;
    await db.exec('rollback;');
    assert.equal(locks, 0);
    await db.close();
  });
});
