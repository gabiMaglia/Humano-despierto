// T-121 ronda 2 · La leccion tiene video ⇔ tiene su bloque video (0086, ADR-018).
//
// POR QUE EN LA BASE. Antes la app desvinculaba el video (service_role) y despues borraba el bloque
// (sesion): si el DELETE fallaba quedaba la leccion sin video y el bloque vivo (M1 del verificador), y
// adjuntar un video con 40 bloques dejaba el video sin bloque (B2v). Con dos triggers todo pasa en la
// misma sentencia: o queda hecho entero o no queda nada.
//   · borrar el bloque video ⇒ la leccion pierde el video (y si queda vacia una publicada, 23514);
//   · poner video ⇒ si no hay bloque video, se crea al final (si no entra, falla el adjunto entero);
//   · quitar el video ⇒ se borra su bloque.
// Un bloque video SIN video si puede existir: es el lugar que la docente reserva antes de pegar el link.

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { bootDatabase, asUser, asService, attempt } from '../harness/db.mjs';
import { seed, ID } from './seed.mjs';

const DUENA = { sub: ID.teacherA, userRole: 'teacher' };
const OTRA_DOCENTE = { sub: ID.teacherB, userRole: 'teacher' };
const VID = 'bQw4w9WgXcQ';
const VID2 = 'cQw4w9WgXcQ';
const CHECK = '23514';

const owner = async (db, sql, params = []) => {
  await db.exec('reset role;');
  return db.query(sql, params);
};

let seq = 0;
const leccion = async (db, { video = null, duracion = 0 } = {}) => {
  seq += 1;
  const id = `61210086-0000-4000-8000-${String(seq).padStart(12, '0')}`;
  await owner(
    db,
    `insert into public.lessons (id, course_id, module_id, position, title, video_id, duration_seconds)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [id, ID.courseA, ID.moduleA, 100 + seq, `L${seq}`, video, duracion],
  );
  return id;
};
const texto = (db, lessonId, position, body = 'Lectura') =>
  owner(
    db,
    `insert into public.lesson_blocks (course_id, lesson_id, position, type, body) values ($1, $2, $3, 'text', $4) returning id`,
    [ID.courseA, lessonId, position, body],
  ).then((r) => r.rows[0].id);
const bloques = async (db, lessonId) =>
  (await owner(db, `select id, position, type from public.lesson_blocks where lesson_id = $1 order by position`, [lessonId])).rows;
const video = async (db, lessonId) =>
  (await owner(db, `select video_id, duration_seconds, is_published from public.lessons where id = $1`, [lessonId])).rows[0];
const adjuntar = (db, lessonId, vid = VID, dur = 600) =>
  asService(db, () =>
    attempt(db, `update public.lessons set video_id = $2, duration_seconds = $3 where id = $1 returning id`, [lessonId, vid, dur]),
  );
const quitarVideo = (db, lessonId) =>
  asService(db, () =>
    attempt(db, `update public.lessons set video_id = null, duration_seconds = 0 where id = $1 returning id`, [lessonId]),
  );
const borrarBloque = (db, actor, blockId) =>
  asUser(db, actor, () => attempt(db, `delete from public.lesson_blocks where id = $1 returning id`, [blockId]));
const bloqueVideo = async (db, lessonId) => (await bloques(db, lessonId)).find((b) => b.type === 'video');
const publicar = (db, id) =>
  asService(db, () => attempt(db, `update public.lessons set is_published = true where id = $1 returning id`, [id]));

// La equivalencia, contada sobre toda la base: ninguna leccion con video sin su bloque.
const sinBloque = async (db) =>
  Number(
    (
      await owner(
        db,
        `select count(*)::int as n from public.lessons l
          where l.video_id is not null
            and not exists (select 1 from public.lesson_blocks b where b.lesson_id = l.id and b.type = 'video')`,
      )
    ).rows[0].n,
  );

describe('T-121 · 0086 · video y bloque video van juntos', () => {
  let db;
  before(async () => {
    ({ db } = await bootDatabase());
    await seed(db);
  });
  after(async () => db?.close());

  test('el seed queda con su bloque video en cada leccion con video', async () => {
    assert.equal(await sinBloque(db), 0);
  });

  test('una leccion creada con video (como el seed o una importacion) nace con su bloque', async () => {
    const L = await leccion(db, { video: VID, duracion: 60 });
    assert.deepEqual((await bloques(db, L)).map((b) => [b.position, b.type]), [[1, 'video']]);
  });

  test('adjuntar un video sin bloque video lo agrega al final, despues del ultimo (con huecos)', async () => {
    const L = await leccion(db);
    await texto(db, L, 1);
    await texto(db, L, 5);
    const r = await adjuntar(db, L);
    assert.ok(r.ok, r.message);
    assert.deepEqual((await bloques(db, L)).map((b) => [b.position, b.type]), [
      [1, 'text'],
      [5, 'text'],
      [6, 'video'],
    ]);
  });

  test('con un bloque video reservado (sin video), adjuntar usa ese y no agrega otro', async () => {
    const L = await leccion(db);
    await texto(db, L, 1);
    const reservado = (
      await asUser(db, DUENA, () =>
        attempt(db, `insert into public.lesson_blocks (course_id, lesson_id, position, type) values ($1, $2, 2, 'video') returning id`, [
          ID.courseA,
          L,
        ]),
      )
    ).rows[0].id;
    await texto(db, L, 3);
    assert.ok((await adjuntar(db, L)).ok);
    const despues = await bloques(db, L);
    assert.equal(despues.filter((b) => b.type === 'video').length, 1);
    assert.equal((await bloqueVideo(db, L)).id, reservado);
  });

  test('reemplazar el video conserva el mismo bloque', async () => {
    const L = await leccion(db);
    await adjuntar(db, L);
    const antes = await bloqueVideo(db, L);
    assert.ok((await adjuntar(db, L, VID2, 700)).ok);
    assert.equal((await bloqueVideo(db, L)).id, antes.id);
    assert.equal((await video(db, L)).video_id, VID2);
  });

  test('quitar el video (service_role) borra su bloque y deja los demas', async () => {
    const L = await leccion(db);
    const t = await texto(db, L, 1);
    await adjuntar(db, L);
    assert.ok((await quitarVideo(db, L)).ok);
    assert.deepEqual((await bloques(db, L)).map((b) => b.id), [t]);
  });

  test('la duena borra el bloque video con su sesion: la leccion pierde el video en la misma sentencia', async () => {
    const L = await leccion(db);
    await texto(db, L, 1);
    await adjuntar(db, L);
    const b = await bloqueVideo(db, L);
    const r = await borrarBloque(db, DUENA, b.id);
    assert.equal(r.rows?.length, 1, r.message);
    assert.deepEqual(await video(db, L), { video_id: null, duration_seconds: 0, is_published: false });
  });

  test('publicada con video y lectura: quitar el bloque video la deja publicada, por la lectura', async () => {
    const L = await leccion(db);
    await texto(db, L, 1);
    await adjuntar(db, L);
    assert.ok((await publicar(db, L)).ok);
    const r = await borrarBloque(db, DUENA, (await bloqueVideo(db, L)).id);
    assert.equal(r.rows?.length, 1, r.message);
    assert.deepEqual(await video(db, L), { video_id: null, duration_seconds: 0, is_published: true });
  });

  test('publicada solo con video: quitar su bloque falla con 23514 y no cambia nada', async () => {
    const L = await leccion(db);
    await adjuntar(db, L);
    assert.ok((await publicar(db, L)).ok);
    const b = await bloqueVideo(db, L);
    const r = await borrarBloque(db, DUENA, b.id);
    assert.equal(r.code, CHECK, r.message);
    assert.match(r.message, /lessons_published_needs_content/);
    assert.equal((await bloqueVideo(db, L))?.id, b.id);
    assert.deepEqual(await video(db, L), { video_id: VID, duration_seconds: 600, is_published: true });
  });

  test('publicada solo con video: quitar el video por service_role tambien falla entero', async () => {
    const L = await leccion(db);
    await adjuntar(db, L);
    await publicar(db, L);
    const r = await quitarVideo(db, L);
    assert.equal(r.code, CHECK, r.message);
    assert.ok(await bloqueVideo(db, L));
    assert.equal((await video(db, L)).video_id, VID);
  });

  test('40 bloques sin video: adjuntar falla entero con el mensaje del tope y la leccion queda sin video', async () => {
    const L = await leccion(db);
    await owner(
      db,
      `insert into public.lesson_blocks (course_id, lesson_id, position, type, body)
       select $1, $2, g, 'text', 'P' || g from generate_series(1, 40) g`,
      [ID.courseA, L],
    );
    const r = await adjuntar(db, L);
    assert.equal(r.code, CHECK, r.message);
    assert.match(r.message, /una leccion admite como maximo 40 bloques/);
    assert.equal((await video(db, L)).video_id, null);
    assert.equal((await bloques(db, L)).length, 40);
  });

  test('otra docente no borra el bloque video ajeno: 0 filas, el video sigue', async () => {
    const L = await leccion(db);
    await adjuntar(db, L);
    const r = await borrarBloque(db, OTRA_DOCENTE, (await bloqueVideo(db, L)).id);
    assert.equal(r.rows?.length, 0, r.message);
    assert.equal((await video(db, L)).video_id, VID);
  });

  test('borrar un bloque que no es video no toca el video', async () => {
    const L = await leccion(db);
    const t = await texto(db, L, 1);
    await adjuntar(db, L);
    assert.equal((await borrarBloque(db, DUENA, t)).rows?.length, 1);
    assert.equal((await video(db, L)).video_id, VID);
  });

  test('borrar la leccion o el curso entero sigue funcionando (cascada)', async () => {
    const L = await leccion(db);
    await texto(db, L, 1);
    await adjuntar(db, L);
    const r = await asUser(db, DUENA, () => attempt(db, `delete from public.lessons where id = $1 returning id`, [L]));
    assert.equal(r.rows?.length, 1, r.message);
    assert.equal((await bloques(db, L)).length, 0);
  });

  test('entrelazados del verificador, en los dos ordenes: la equivalencia se sostiene', async () => {
    // B1v: quitar el bloque video y adjuntar un video, uno despues del otro y al reves.
    const L1 = await leccion(db);
    await texto(db, L1, 1);
    await adjuntar(db, L1);
    await borrarBloque(db, DUENA, (await bloqueVideo(db, L1)).id);
    await adjuntar(db, L1, VID2);
    assert.equal((await video(db, L1)).video_id, VID2);
    assert.ok(await bloqueVideo(db, L1));

    const L2 = await leccion(db);
    await texto(db, L2, 1);
    await adjuntar(db, L2);
    const b = await bloqueVideo(db, L2);
    await adjuntar(db, L2, VID2);
    await borrarBloque(db, DUENA, b.id);
    assert.equal((await video(db, L2)).video_id, null);
    assert.equal(await bloqueVideo(db, L2), undefined);
    assert.equal(await sinBloque(db), 0);
  });

  test('barrido final: despues de todas las escrituras de este archivo, ninguna leccion con video sin bloque', async () => {
    assert.equal(await sinBloque(db), 0);
  });

  test('position entre 1 y 100000 (B3): ni 0 ni 2147483647; 100000 entra', async () => {
    const L = await leccion(db);
    for (const pos of [0, -1, 100001, 2147483647]) {
      const r = await asUser(db, DUENA, () =>
        attempt(db, `insert into public.lesson_blocks (course_id, lesson_id, position, type, body) values ($1, $2, $3, 'text', 'x')`, [
          ID.courseA,
          L,
          pos,
        ]),
      );
      assert.equal(r.code, CHECK, `${pos}: ${r.message}`);
      // 0 y negativos ya los frenaba 0083 (`lesson_blocks_position_check`); el techo es de 0086.
      assert.match(r.message, pos > 0 ? /lesson_blocks_position_range/ : /lesson_blocks_position_check/);
    }
    const ok = await asUser(db, DUENA, () =>
      attempt(db, `insert into public.lesson_blocks (course_id, lesson_id, position, type, body) values ($1, $2, 100000, 'text', 'x')`, [
        ID.courseA,
        L,
      ]),
    );
    assert.ok(ok.ok, ok.message);
    const mover = await asUser(db, DUENA, () =>
      attempt(db, `update public.lesson_blocks set position = 2147483647 where lesson_id = $1 returning id`, [L]),
    );
    assert.equal(mover.code, CHECK);
  });

  test('las dos funciones: DEFINER, search_path vacio, sin EXECUTE de clientes', async () => {
    const { rows } = await owner(
      db,
      `select p.proname, p.prosecdef, p.proconfig,
              has_function_privilege('authenticated', p.oid, 'execute') as auth,
              has_function_privilege('anon', p.oid, 'execute') as anon
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname in ('lesson_video_follows_block', 'lesson_block_follows_video')
        order by p.proname`,
    );
    assert.equal(rows.length, 2);
    for (const r of rows) {
      assert.equal(r.prosecdef, true, r.proname);
      assert.deepEqual(r.proconfig, ['search_path=""'], r.proname);
      assert.equal(r.auth, false, r.proname);
      assert.equal(r.anon, false, r.proname);
    }
  });

  test('control de mutacion: sin el trigger del bloque, borrar el bloque video deja la leccion con video', async () => {
    const L = await leccion(db);
    await texto(db, L, 1);
    await adjuntar(db, L);
    await owner(db, 'begin');
    try {
      await owner(db, 'drop trigger lesson_blocks_video_detach on public.lesson_blocks');
      await owner(db, `delete from public.lesson_blocks where lesson_id = $1 and type = 'video'`, [L]);
      assert.equal((await video(db, L)).video_id, VID);
      assert.equal(await sinBloque(db), 1);
    } finally {
      await owner(db, 'rollback');
    }
    assert.equal(await sinBloque(db), 0);
  });

  test('control de mutacion: sin el trigger de la leccion, adjuntar deja el video sin bloque', async () => {
    const L = await leccion(db);
    await owner(db, 'begin');
    try {
      await owner(db, 'drop trigger lessons_video_block on public.lessons');
      await owner(db, `update public.lessons set video_id = $2, duration_seconds = 60 where id = $1`, [L, VID]);
      assert.equal(await sinBloque(db), 1);
    } finally {
      await owner(db, 'rollback');
    }
  });
});

describe('T-121 · 0086 · relleno', () => {
  test('una leccion con video y sin bloque antes de 0086 recibe el suyo al final, sin duplicar los que ya tenian', async () => {
    const { db, applyRemaining } = await bootDatabase({ until: '20261213120000_0085_lesson_block_move.sql' });
    try {
      await seed(db);
      const L = '61210086-0000-4000-8000-0000000000ff';
      await owner(
        db,
        `insert into public.lessons (id, course_id, module_id, position, title, video_id, duration_seconds)
         values ($1, $2, $3, 99, 'Vieja', $4, 60)`,
        [L, ID.courseA, ID.moduleA, VID],
      );
      await texto(db, L, 3);
      await applyRemaining();
      assert.deepEqual((await bloques(db, L)).map((b) => [b.position, b.type]), [
        [3, 'text'],
        [4, 'video'],
      ]);
      assert.equal(await sinBloque(db), 0);
    } finally {
      await db.close();
    }
  });
});
