// T-119 · ADR-018 · Lecciones por bloques: tabla `lesson_blocks`, `lessons.has_reading`, publicar sin
// video y completar confirmando la lectura (migracion 0083).
//
// Cada escenario del QUE de `engram/plans/T-119.md` tiene su bloque. Al final, los controles de
// mutacion: cada uno revierte UNA capa sobre una base nueva y exige que el ataque vuelva a pasar.
// Sin eso, un verde no distingue "protegido" de "el ataque estaba mal escrito".

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { bootDatabase, asUser, asAnon, asService, attempt } from '../harness/db.mjs';
import { seed, ID, SECRET } from './seed.mjs';

const PRIV_DENIED = '42501';
const CHECK_VIOLATION = '23514';
const UNIQUE_VIOLATION = '23505';

const ALUMNA = { sub: ID.student, userRole: 'student' };
const OTRA_ALUMNA = { sub: ID.otro, userRole: 'student' };
const DUENA = { sub: ID.teacherA, userRole: 'teacher' };
const OTRA_DOCENTE = { sub: ID.teacherB, userRole: 'teacher' };
const ADMIN = { sub: ID.admin, userRole: 'admin' };

// Lecciones de este archivo, todas en courseA / moduleA (posiciones 3+; el seed usa 1 y 2).
const L = {
  lectura: '61190000-0000-4000-8000-000000000001', // publicada, texto + imagen + pdf
  mixta: '61190000-0000-4000-8000-000000000002', // publicada, video + texto
  borrador: '61190000-0000-4000-8000-000000000003', // sin publicar, un texto
  sola: '61190000-0000-4000-8000-000000000004', // publicada, un unico texto
  vacia: '61190000-0000-4000-8000-000000000005', // sin bloques
  tope: '61190000-0000-4000-8000-000000000006', // para el tope de 40
  hr: '61190000-0000-4000-8000-000000000007', // para has_reading
};
const VIDEO_MIXTA = 'mQw4w9WgXcQ';
const DURACION_MIXTA = 600;
const RUTA = (leccion, nombre) => `lessons/${ID.courseA}/${leccion}/${nombre}`;

const comoOwner = async (db, sql, params = []) => {
  await db.exec('reset role;');
  return db.query(sql, params);
};

const nuevaLeccion = (db, id, posicion, extra = {}) =>
  comoOwner(
    db,
    `insert into public.lessons (id, course_id, module_id, position, title, video_id, duration_seconds)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [id, ID.courseA, ID.moduleA, posicion, `Leccion ${posicion}`, extra.video ?? null, extra.duracion ?? 0],
  );

const publicar = (db, id) =>
  asService(db, () => attempt(db, `update public.lessons set is_published = true where id = $1 returning id`, [id]));

const bloque = (db, leccion, posicion, cols) => {
  const nombres = ['course_id', 'lesson_id', 'position', ...Object.keys(cols)];
  const valores = [ID.courseA, leccion, posicion, ...Object.values(cols)];
  return comoOwner(
    db,
    `insert into public.lesson_blocks (${nombres.join(', ')})
     values (${valores.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
    valores,
  ).then((r) => r.rows[0].id);
};

const hasReading = async (db, leccion) =>
  (await comoOwner(db, `select has_reading from public.lessons where id = $1`, [leccion])).rows[0].has_reading;

const progreso = async (db, user, leccion) =>
  (
    await comoOwner(
      db,
      `select seconds_watched, completed, completed_at, read_confirmed_at
         from public.lesson_progress where user_id = $1 and lesson_id = $2`,
      [user, leccion],
    )
  ).rows[0];

// Desacopla un caso del tope de reloj de 0009 (mismo helper que insert-guards): retrasa la ultima
// escritura con el trigger apagado SOLO para la preparacion.
const retrasarReloj = async (db, user, leccion, segundos) => {
  await db.exec(`reset role; alter table public.lesson_progress disable trigger lesson_progress_monotonic;`);
  try {
    await db.query(
      `update public.lesson_progress set last_seen_at = now() - ($1 || ' seconds')::interval
        where user_id = $2 and lesson_id = $3`,
      [segundos, user, leccion],
    );
  } finally {
    await db.exec(`alter table public.lesson_progress enable trigger lesson_progress_monotonic;`);
  }
};

const inscribir = (db, user, curso = ID.courseA) =>
  comoOwner(
    db,
    `insert into public.enrollments (user_id, course_id, status, granted_by) values ($1, $2, 'active', $3)
     on conflict (user_id, course_id) do update set status = 'active'`,
    [user, curso, ID.admin],
  );

/** Fixture comun: lecciones de lectura, mixta, borrador, sola, vacia; publicadas por service_role. */
const sembrar = async (db) => {
  await seed(db);
  await nuevaLeccion(db, L.lectura, 3);
  await bloque(db, L.lectura, 1, { type: 'text', body: 'La carta natal se lee de afuera hacia adentro.' });
  await bloque(db, L.lectura, 2, {
    type: 'image', alt: 'Rueda zodiacal', caption: 'Las doce casas',
    file_path: RUTA(L.lectura, 'a1.png'), size_bytes: 1200,
  });
  await bloque(db, L.lectura, 3, {
    type: 'pdf', file_path: RUTA(L.lectura, 'b2.pdf'), file_name: 'Apunte de casas.pdf', size_bytes: 90000,
  });
  await nuevaLeccion(db, L.mixta, 4, { video: VIDEO_MIXTA, duracion: DURACION_MIXTA });
  await bloque(db, L.mixta, 1, { type: 'video' });
  await bloque(db, L.mixta, 2, { type: 'text', body: 'Despues del video, esta lectura.' });
  await nuevaLeccion(db, L.borrador, 5);
  await bloque(db, L.borrador, 1, { type: 'text', body: 'Todavia en preparacion.' });
  await nuevaLeccion(db, L.sola, 6);
  await bloque(db, L.sola, 1, { type: 'text', body: 'Unico contenido.' });
  await nuevaLeccion(db, L.vacia, 7);
  for (const id of [L.lectura, L.mixta, L.sola]) {
    const r = await publicar(db, id);
    assert.equal(r.ok, true, `fixture: no se pudo publicar ${id}: ${r.message}`);
  }
};

const cuantos = async (db, actor, leccion) => {
  const r = await asUser(db, actor, () =>
    attempt(db, `select id from public.lesson_blocks where lesson_id = $1`, [leccion]),
  );
  assert.equal(r.ok, true, r.message);
  return r.rows.length;
};

describe('T-119 · lesson_blocks', () => {
  let db;
  before(async () => {
    ({ db } = await bootDatabase());
    await sembrar(db);
  });
  after(async () => db?.close());

  // ------------------------------------------------------------------ Regla B
  describe('contenido de bloques protegido (Regla B)', () => {
    test('anon no lee ninguna fila: no tiene grant', async () => {
      const r = await asAnon(db, () => attempt(db, `select id from public.lesson_blocks`));
      assert.equal(r.ok, false, 'anon leyo lesson_blocks');
      assert.equal(r.code, PRIV_DENIED);
    });

    test('una alumna sin inscripcion no lee los bloques de una leccion paga', async () => {
      assert.equal(await cuantos(db, OTRA_ALUMNA, L.lectura), 0);
    });

    test('...salvo los de una leccion preview', async () => {
      assert.equal(await cuantos(db, OTRA_ALUMNA, ID.lessonPreviewB), 1);
    });

    test('la alumna inscripta, la duena y el admin leen los bloques', async () => {
      assert.equal(await cuantos(db, ALUMNA, L.lectura), 3);
      assert.equal(await cuantos(db, DUENA, L.lectura), 3);
      assert.equal(await cuantos(db, ADMIN, L.lectura), 3);
    });

    test('otra docente no lee los bloques de un curso ajeno', async () => {
      assert.equal(await cuantos(db, OTRA_DOCENTE, L.lectura), 0);
    });

    test('una leccion sin publicar: la inscripta no la lee, la duena si', async () => {
      assert.equal(await cuantos(db, ALUMNA, L.borrador), 0);
      assert.equal(await cuantos(db, DUENA, L.borrador), 1);
    });

    test('ningun cliente lee file_path, y select * falla en vez de filtrar', async () => {
      for (const actor of [ALUMNA, DUENA, ADMIN]) {
        const r = await asUser(db, actor, () => attempt(db, `select file_path from public.lesson_blocks`));
        assert.equal(r.code, PRIV_DENIED, `${actor.sub} leyo file_path`);
        const todo = await asUser(db, actor, () => attempt(db, `select * from public.lesson_blocks`));
        assert.equal(todo.code, PRIV_DENIED);
      }
      const filtro = await asUser(db, ALUMNA, () =>
        attempt(db, `select id from public.lesson_blocks where file_path like 'lessons/%'`),
      );
      assert.equal(filtro.code, PRIV_DENIED, 'file_path sirve de oraculo en el WHERE');
    });

    test('la inscripta lee file_name y size_bytes del pdf (catalogo de la tarjeta)', async () => {
      const r = await asUser(db, ALUMNA, () =>
        attempt(db, `select file_name, size_bytes from public.lesson_blocks where lesson_id = $1 and type = 'pdf'`, [L.lectura]),
      );
      assert.deepEqual(r.rows, [{ file_name: 'Apunte de casas.pdf', size_bytes: 90000 }]);
    });

    test('la duena inserta, edita position/body/alt/caption y borra bloques propios', async () => {
      const alta = await asUser(db, DUENA, () =>
        attempt(
          db,
          `insert into public.lesson_blocks (course_id, lesson_id, position, type, body)
           values ($1, $2, 10, 'text', 'Nota al pie') returning id`,
          [ID.courseA, L.borrador],
        ),
      );
      assert.equal(alta.ok, true, alta.message);
      const id = alta.rows[0].id;
      const edita = await asUser(db, DUENA, () =>
        attempt(db, `update public.lesson_blocks set body = 'Nota corregida', position = 11 where id = $1 returning id`, [id]),
      );
      assert.equal(edita.rows?.length, 1, edita.message);
      const img = await asUser(db, DUENA, () =>
        attempt(
          db,
          `insert into public.lesson_blocks (course_id, lesson_id, position, type, alt, caption)
           values ($1, $2, 12, 'image', 'Sol en Leo', 'Pie') returning id`,
          [ID.courseA, L.borrador],
        ),
      );
      assert.equal(img.ok, true, img.message);
      const editaImg = await asUser(db, DUENA, () =>
        attempt(db, `update public.lesson_blocks set alt = 'Sol en Aries', caption = null where id = $1 returning id`, [img.rows[0].id]),
      );
      assert.equal(editaImg.rows?.length, 1, editaImg.message);
      for (const b of [id, img.rows[0].id]) {
        const borra = await asUser(db, DUENA, () =>
          attempt(db, `delete from public.lesson_blocks where id = $1 returning id`, [b]),
        );
        assert.equal(borra.rows?.length, 1, borra.message);
      }
    });

    test('otra docente no inserta, no edita y no borra bloques de un curso ajeno', async () => {
      const alta = await asUser(db, OTRA_DOCENTE, () =>
        attempt(
          db,
          `insert into public.lesson_blocks (course_id, lesson_id, position, type, body)
           values ($1, $2, 20, 'text', 'Intrusa')`,
          [ID.courseA, L.borrador],
        ),
      );
      assert.equal(alta.code, PRIV_DENIED);
      const edita = await asUser(db, OTRA_DOCENTE, () =>
        attempt(db, `update public.lesson_blocks set body = 'x' where lesson_id = $1 returning id`, [L.lectura]),
      );
      assert.deepEqual(edita.rows, []);
      const borra = await asUser(db, OTRA_DOCENTE, () =>
        attempt(db, `delete from public.lesson_blocks where lesson_id = $1 returning id`, [L.lectura]),
      );
      assert.deepEqual(borra.rows, []);
    });

    test('una alumna inscripta no escribe bloques', async () => {
      const r = await asUser(db, ALUMNA, () =>
        attempt(
          db,
          `insert into public.lesson_blocks (course_id, lesson_id, position, type, body)
           values ($1, $2, 21, 'text', 'Alumna')`,
          [ID.courseA, L.borrador],
        ),
      );
      assert.equal(r.code, PRIV_DENIED);
    });

    test('ningun cliente escribe file_path, file_name, size_bytes ni lessons.has_reading', async () => {
      const ataques = [
        [`insert into public.lesson_blocks (course_id, lesson_id, position, type, file_path, size_bytes)
          values ($1, $2, 22, 'image', 'lessons/x/y/z.png', 1)`, [ID.courseA, L.borrador]],
        [`insert into public.lesson_blocks (course_id, lesson_id, position, type, file_name)
          values ($1, $2, 23, 'pdf', 'a.pdf')`, [ID.courseA, L.borrador]],
        [`update public.lesson_blocks set file_path = 'lessons/otro.pdf' where lesson_id = $1 and type = 'pdf'`, [L.lectura]],
        [`update public.lesson_blocks set file_name = 'b.pdf' where lesson_id = $1 and type = 'pdf'`, [L.lectura]],
        [`update public.lesson_blocks set size_bytes = 5 where lesson_id = $1 and type = 'pdf'`, [L.lectura]],
        [`update public.lesson_blocks set type = 'pdf' where lesson_id = $1 and type = 'text'`, [L.lectura]],
        [`update public.lessons set has_reading = true where id = $1`, [L.vacia]],
        [`insert into public.lessons (course_id, module_id, position, title, has_reading) values ($1, $2, 50, 'x', true)`,
          [ID.courseA, ID.moduleA]],
      ];
      for (const [sql, params] of ataques) {
        const r = await asUser(db, DUENA, () => attempt(db, sql, params));
        assert.equal(r.ok, false, `paso: ${sql}`);
        assert.equal(r.code, PRIV_DENIED, `${sql} -> ${r.code} ${r.message}`);
      }
    });
  });

  // ------------------------------------------------------------------ forma
  describe('forma de los bloques', () => {
    test('type solo admite text, image, pdf, video', async () => {
      const r = await asUser(db, DUENA, () =>
        attempt(
          db,
          `insert into public.lesson_blocks (course_id, lesson_id, position, type) values ($1, $2, 30, 'audio')`,
          [ID.courseA, L.borrador],
        ),
      );
      assert.equal(r.code, CHECK_VIOLATION);
    });

    test('type no cambia despues de insertar, ni para service_role', async () => {
      const r = await asService(db, () =>
        attempt(db, `update public.lesson_blocks set type = 'video', body = null where lesson_id = $1 and type = 'text'`, [L.borrador]),
      );
      assert.equal(r.ok, false, 'service_role cambio el tipo de un bloque');
      assert.equal(r.code, PRIV_DENIED);
    });

    test('la leccion y el curso de un bloque no se reasignan, ni para service_role', async () => {
      const r = await asService(db, () =>
        attempt(db, `update public.lesson_blocks set lesson_id = $1 where lesson_id = $2`, [L.vacia, L.borrador]),
      );
      assert.equal(r.code, PRIV_DENIED);
    });

    test('cada tipo rechaza columnas ajenas', async () => {
      const casos = [
        { type: 'text', alt: 'x' },
        { type: 'text', caption: 'x' },
        { type: 'image', body: 'x' },
        { type: 'pdf', body: 'x' },
        { type: 'pdf', alt: 'x' },
        { type: 'video', body: 'x' },
        { type: 'video', caption: 'x' },
      ];
      for (const cols of casos) {
        const nombres = Object.keys(cols);
        const r = await asUser(db, DUENA, () =>
          attempt(
            db,
            `insert into public.lesson_blocks (course_id, lesson_id, position, ${nombres.join(', ')})
             values ($1, $2, 31, ${nombres.map((_, i) => `$${i + 3}`).join(', ')})`,
            [ID.courseA, L.borrador, ...Object.values(cols)],
          ),
        );
        assert.equal(r.code, CHECK_VIOLATION, `${JSON.stringify(cols)} -> ${r.code} ${r.message}`);
      }
      // Columnas de archivo en un tipo que no las lleva: solo las podria escribir el servidor.
      for (const cols of [
        { type: 'text', file_path: RUTA(L.borrador, 'x.png'), size_bytes: 1 },
        { type: 'video', file_path: RUTA(L.borrador, 'x.png'), size_bytes: 1 },
        { type: 'image', file_path: RUTA(L.borrador, 'x.png'), size_bytes: 1, alt: 'a', file_name: 'x.png' },
      ]) {
        const nombres = Object.keys(cols);
        const r = await asService(db, () =>
          attempt(
            db,
            `insert into public.lesson_blocks (course_id, lesson_id, position, ${nombres.join(', ')})
             values ($1, $2, 32, ${nombres.map((_, i) => `$${i + 3}`).join(', ')})`,
            [ID.courseA, L.borrador, ...Object.values(cols)],
          ),
        );
        assert.equal(r.code, CHECK_VIOLATION, `${JSON.stringify(cols)} -> ${r.code} ${r.message}`);
      }
    });

    test('una imagen con archivo exige alt; un pdf con archivo exige nombre y tamano', async () => {
      const sinAlt = await asService(db, () =>
        attempt(
          db,
          `insert into public.lesson_blocks (course_id, lesson_id, position, type, file_path, size_bytes)
           values ($1, $2, 33, 'image', $3, 10)`,
          [ID.courseA, L.borrador, RUTA(L.borrador, 'c.png')],
        ),
      );
      assert.equal(sinAlt.code, CHECK_VIOLATION);
      const sinNombre = await asService(db, () =>
        attempt(
          db,
          `insert into public.lesson_blocks (course_id, lesson_id, position, type, file_path, size_bytes)
           values ($1, $2, 33, 'pdf', $3, 10)`,
          [ID.courseA, L.borrador, RUTA(L.borrador, 'c.pdf')],
        ),
      );
      assert.equal(sinNombre.code, CHECK_VIOLATION);
    });

    test('una leccion admite un solo bloque video', async () => {
      const r = await asUser(db, DUENA, () =>
        attempt(
          db,
          `insert into public.lesson_blocks (course_id, lesson_id, position, type) values ($1, $2, 9, 'video')`,
          [ID.courseA, L.mixta],
        ),
      );
      assert.equal(r.code, UNIQUE_VIOLATION);
    });

    test('una leccion admite como maximo 40 bloques', async () => {
      await nuevaLeccion(db, L.tope, 8);
      const cuarenta = await asUser(db, DUENA, () =>
        attempt(
          db,
          `insert into public.lesson_blocks (course_id, lesson_id, position, type, body)
           select $1, $2, g, 'text', 'Parrafo ' || g from generate_series(1, 40) g`,
          [ID.courseA, L.tope],
        ),
      );
      assert.equal(cuarenta.ok, true, cuarenta.message);
      const otro = await asUser(db, DUENA, () =>
        attempt(
          db,
          `insert into public.lesson_blocks (course_id, lesson_id, position, type, body) values ($1, $2, 41, 'text', 'Uno mas')`,
          [ID.courseA, L.tope],
        ),
      );
      assert.equal(otro.code, CHECK_VIOLATION, `el bloque 41 -> ${otro.code} ${otro.message}`);
      assert.match(otro.message, /40/);
      // Tampoco en una sola sentencia de 41 filas sobre una leccion vacia.
      const masivo = await asUser(db, DUENA, () =>
        attempt(
          db,
          `insert into public.lesson_blocks (course_id, lesson_id, position, type, body)
           select $1, $2, g, 'text', 'x' from generate_series(1, 41) g`,
          [ID.courseA, L.vacia],
        ),
      );
      assert.equal(masivo.code, CHECK_VIOLATION);
    });

    test('body, alt y caption rechazan localizadores: forma (CHECK) y coincidencia exacta (guard)', async () => {
      const textoId = await bloque(db, L.borrador, 34, { type: 'text', body: 'base' });
      const imgId = await bloque(db, L.borrador, 35, { type: 'image', alt: 'base' });
      for (const [id, col] of [[textoId, 'body'], [imgId, 'alt'], [imgId, 'caption']]) {
        const forma = await asUser(db, DUENA, () =>
          attempt(db, `update public.lesson_blocks set ${col} = $1 where id = $2`, ['ver https://drive.google.com/x', id]),
        );
        assert.equal(forma.code, CHECK_VIOLATION, `${col} forma -> ${forma.code}`);
        const exacta = await asUser(db, DUENA, () =>
          attempt(db, `update public.lesson_blocks set ${col} = $1 where id = $2`, [`Mira esto: ${SECRET.videoId}`, id]),
        );
        assert.equal(exacta.code, PRIV_DENIED, `${col} exacta -> ${exacta.code} ${exacta.message}`);
        const prosa = await asUser(db, DUENA, () =>
          attempt(db, `update public.lesson_blocks set ${col} = $1 where id = $2 returning id`, ['Prosa normal sobre el video', id]),
        );
        assert.equal(prosa.rows?.length, 1, `${col} prosa: ${prosa.message}`);
      }
    });

    test('file_name rechaza localizadores aunque lo escriba service_role', async () => {
      const r = await asService(db, () =>
        attempt(db, `update public.lesson_blocks set file_name = $1 where lesson_id = $2 and type = 'pdf'`, [
          `${SECRET.videoId}.pdf`, L.lectura,
        ]),
      );
      assert.equal(r.code, PRIV_DENIED, r.message);
      const forma = await asService(db, () =>
        attempt(db, `update public.lesson_blocks set file_name = 'www.ejemplo.com.pdf' where lesson_id = $1 and type = 'pdf'`, [L.lectura]),
      );
      assert.equal(forma.code, CHECK_VIOLATION);
    });

    test('el D-12 barre el texto de los bloques al escribir un video_id', async () => {
      await bloque(db, L.borrador, 36, { type: 'text', body: 'Clase futura zZbloque1234' });
      const r = await asService(db, () =>
        attempt(db, `update public.lessons set video_id = 'zZbloque123' where id = $1`, [L.vacia]),
      );
      assert.equal(r.code, PRIV_DENIED);
      assert.match(r.message, /ya aparece en texto publico de lesson_blocks/);
    });
  });

  // ------------------------------------------------------------------ has_reading
  describe('has_reading', () => {
    test('se recalcula al insertar, editar y borrar bloques', async () => {
      await nuevaLeccion(db, L.hr, 9);
      assert.equal(await hasReading(db, L.hr), false, 'nace en false');
      const t = await bloque(db, L.hr, 1, { type: 'text', body: '' });
      assert.equal(await hasReading(db, L.hr), false, 'un texto vacio no es lectura');
      await asUser(db, DUENA, () => attempt(db, `update public.lesson_blocks set body = 'Hola' where id = $1`, [t]));
      assert.equal(await hasReading(db, L.hr), true, 'texto con contenido');
      await asUser(db, DUENA, () => attempt(db, `update public.lesson_blocks set body = E'  \\n\\t ' where id = $1`, [t]));
      assert.equal(await hasReading(db, L.hr), false, 'solo espacios no es lectura');
      await asUser(db, DUENA, () => attempt(db, `delete from public.lesson_blocks where id = $1`, [t]));
      const img = await bloque(db, L.hr, 2, { type: 'image', alt: 'Luna' });
      assert.equal(await hasReading(db, L.hr), false, 'una imagen sin archivo no es lectura');
      const sube = await asService(db, () =>
        attempt(db, `update public.lesson_blocks set file_path = $1, size_bytes = 10 where id = $2`, [RUTA(L.hr, 'l.webp'), img]),
      );
      assert.equal(sube.ok, true, sube.message);
      assert.equal(await hasReading(db, L.hr), true, 'imagen con archivo');
      await asUser(db, DUENA, () => attempt(db, `delete from public.lesson_blocks where id = $1`, [img]));
      assert.equal(await hasReading(db, L.hr), false, 'borrado el unico bloque');
      await bloque(db, L.hr, 3, { type: 'pdf', file_path: RUTA(L.hr, 'p.pdf'), file_name: 'p.pdf', size_bytes: 5 });
      assert.equal(await hasReading(db, L.hr), true, 'pdf con archivo');
      await bloque(db, L.hr, 4, { type: 'video' });
      assert.equal(await hasReading(db, L.hr), true, 'el video no la apaga');
    });

    test('es legible por anon', async () => {
      const r = await asAnon(db, () =>
        attempt(db, `select id, has_reading from public.lessons where id in ($1, $2)`, [L.lectura, ID.lessonA]),
      );
      assert.equal(r.ok, true, r.message);
      const m = Object.fromEntries(r.rows.map((x) => [x.id, x.has_reading]));
      assert.deepEqual(m, { [L.lectura]: true, [ID.lessonA]: false });
    });

    test('es derivada: ni service_role la fija a mano', async () => {
      const r = await asService(db, () =>
        attempt(db, `update public.lessons set has_reading = true where id = $1 returning has_reading`, [L.vacia]),
      );
      assert.equal(r.ok, true, r.message);
      assert.equal(r.rows[0].has_reading, false, 'has_reading quedo fijada a mano');
      const ins = await asService(db, () =>
        attempt(
          db,
          `insert into public.lessons (course_id, module_id, position, title, has_reading)
           values ($1, $2, 60, 'Declarada', true) returning has_reading`,
          [ID.courseA, ID.moduleA],
        ),
      );
      assert.equal(ins.rows[0].has_reading, false);
    });
  });

  // ------------------------------------------------------------------ publicar
  describe('publicar sin video', () => {
    test('una leccion con has_reading y sin video se publica (fixture)', async () => {
      const r = await comoOwner(db, `select is_published, video_id from public.lessons where id = $1`, [L.lectura]);
      assert.deepEqual(r.rows[0], { is_published: true, video_id: null });
    });

    test('una leccion sin video y sin lectura no se publica, ni por service_role', async () => {
      const r = await publicar(db, L.vacia);
      assert.equal(r.code, CHECK_VIOLATION);
      assert.match(r.message, /lessons_published_needs_content/);
    });

    test('dejar sin contenido una leccion publicada sin video falla: borrar el ultimo bloque', async () => {
      const r = await asUser(db, DUENA, () => attempt(db, `delete from public.lesson_blocks where lesson_id = $1`, [L.sola]));
      assert.equal(r.code, CHECK_VIOLATION, r.message);
      assert.match(r.message, /lessons_published_needs_content/);
      assert.equal(await cuantos(db, DUENA, L.sola), 1);
    });

    test('...ni vaciar su texto', async () => {
      const r = await asUser(db, DUENA, () =>
        attempt(db, `update public.lesson_blocks set body = '' where lesson_id = $1`, [L.sola]),
      );
      assert.equal(r.code, CHECK_VIOLATION);
    });

    test('...ni quitarle el archivo al ultimo pdf (service_role)', async () => {
      const r = await asService(db, () =>
        attempt(
          db,
          `update public.lesson_blocks set file_path = null, size_bytes = null, file_name = null
            where lesson_id = $1 and type in ('image', 'pdf')`,
          [L.lectura],
        ),
      );
      assert.equal(r.ok, true, 'el texto sigue sosteniendo la leccion: esta escritura es legitima');
      const t = await asUser(db, DUENA, () =>
        attempt(db, `update public.lesson_blocks set body = null where lesson_id = $1 and type = 'text'`, [L.lectura]),
      );
      assert.equal(t.code, CHECK_VIOLATION);
      // Restaura el fixture para los casos de progreso.
      await comoOwner(
        db,
        `update public.lesson_blocks set file_path = $2, size_bytes = 1200 where lesson_id = $1 and type = 'image'`,
        [L.lectura, RUTA(L.lectura, 'a1.png')],
      );
    });

    test('borrar una leccion publicada sin video sigue funcionando (cascada)', async () => {
      const id = '61190000-0000-4000-8000-0000000000d1';
      await nuevaLeccion(db, id, 70);
      await bloque(db, id, 1, { type: 'text', body: 'Para borrar' });
      assert.equal((await publicar(db, id)).ok, true);
      const r = await asUser(db, DUENA, () => attempt(db, `delete from public.lessons where id = $1 returning id`, [id]));
      assert.equal(r.ok, true, `la cascada choco con el CHECK: ${r.message}`);
      assert.equal(r.rows.length, 1);
    });

    test('borrar un modulo y un curso con lecciones de lectura publicadas sigue funcionando', async () => {
      const curso = '41190000-0000-4000-8000-0000000000c1';
      const modulo = '51190000-0000-4000-8000-0000000000c1';
      const leccion = '61190000-0000-4000-8000-0000000000c1';
      await comoOwner(
        db,
        `insert into public.courses (id, slug, title, discipline, level, price_cents, teacher_id, status, published_at)
         values ($1, 't119-borrar', 'Para borrar', 'tarot', 'iniciacion', 0, $2, 'published', now())`,
        [curso, ID.teacherA],
      );
      await comoOwner(db, `insert into public.course_modules (id, course_id, position, title) values ($1, $2, 1, 'M')`, [modulo, curso]);
      await comoOwner(
        db,
        `insert into public.lessons (id, course_id, module_id, position, title) values ($1, $2, $3, 1, 'L')`,
        [leccion, curso, modulo],
      );
      await comoOwner(
        db,
        `insert into public.lesson_blocks (course_id, lesson_id, position, type, body) values ($1, $2, 1, 'text', 'Texto')`,
        [curso, leccion],
      );
      await asService(db, () => attempt(db, `update public.lessons set is_published = true where id = $1`, [leccion]));
      const mod = await asService(db, () => attempt(db, `delete from public.course_modules where id = $1 returning id`, [modulo]));
      assert.equal(mod.rows?.length, 1, `borrar el modulo fallo: ${mod.message}`);
      await comoOwner(db, `insert into public.course_modules (id, course_id, position, title) values ($1, $2, 1, 'M')`, [modulo, curso]);
      await comoOwner(
        db,
        `insert into public.lessons (id, course_id, module_id, position, title) values ($1, $2, $3, 1, 'L')`,
        [leccion, curso, modulo],
      );
      await comoOwner(
        db,
        `insert into public.lesson_blocks (course_id, lesson_id, position, type, body) values ($1, $2, 1, 'text', 'Texto')`,
        [curso, leccion],
      );
      await asService(db, () => attempt(db, `update public.lessons set is_published = true where id = $1`, [leccion]));
      const c = await asService(db, () => attempt(db, `delete from public.courses where id = $1 returning id`, [curso]));
      assert.equal(c.rows?.length, 1, `borrar el curso fallo: ${c.message}`);
    });

    test('una leccion con video y duracion se publica como hoy, y su video sigue exigiendo duracion', async () => {
      const id = '61190000-0000-4000-8000-0000000000d2';
      await nuevaLeccion(db, id, 71, { video: 'vQw4w9WgXcQ', duracion: 300 });
      assert.equal((await publicar(db, id)).ok, true);
      // Video cargado con duracion 0 y una lectura: no se publica, aunque la lectura sola alcanzaria.
      const id2 = '61190000-0000-4000-8000-0000000000d3';
      await nuevaLeccion(db, id2, 72, { video: 'wQw4w9WgXcQ', duracion: 0 });
      await bloque(db, id2, 1, { type: 'text', body: 'Lectura' });
      const r = await publicar(db, id2);
      assert.equal(r.code, CHECK_VIOLATION, 'se publico un video de duracion 0');
    });
  });

  // ------------------------------------------------------------------ progreso
  describe('progreso', () => {
    before(async () => {
      await inscribir(db, ID.otro);
    });

    const insertar = (actor, leccion, cols = {}) => {
      const nombres = ['user_id', 'course_id', 'lesson_id', ...Object.keys(cols)];
      const valores = [actor.sub, ID.courseA, leccion, ...Object.values(cols)];
      return asUser(db, actor, () =>
        attempt(
          db,
          `insert into public.lesson_progress (${nombres.join(', ')})
           values (${valores.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
          valores,
        ),
      );
    };
    const actualizar = (actor, leccion, set, params = []) =>
      asUser(db, actor, () =>
        attempt(db, `update public.lesson_progress set ${set} where lesson_id = $1 and user_id = $2 returning id`, [
          leccion, actor.sub, ...params,
        ]),
      );

    test('solo lectura: sin confirmar no se completa', async () => {
      const r = await insertar(ALUMNA, L.lectura, { seconds_watched: 0 });
      assert.equal(r.ok, true, r.message);
      const p = await progreso(db, ID.student, L.lectura);
      assert.equal(p.completed, false);
      assert.equal(p.read_confirmed_at, null);
    });

    test('solo lectura: se completa al confirmar, y la fecha la pone el servidor', async () => {
      const r = await actualizar(ALUMNA, L.lectura, `read_confirmed_at = '2000-01-01T00:00:00Z'`);
      assert.equal(r.rows?.length, 1, r.message);
      const p = await progreso(db, ID.student, L.lectura);
      assert.equal(p.completed, true);
      assert.ok(p.read_confirmed_at.getFullYear() > 2020, `guardo el valor del cliente: ${p.read_confirmed_at}`);
    });

    test('read_confirmed_at no se reescribe ni se borra', async () => {
      const antes = await progreso(db, ID.student, L.lectura);
      await actualizar(ALUMNA, L.lectura, `read_confirmed_at = '2030-01-01T00:00:00Z'`);
      await actualizar(ALUMNA, L.lectura, `read_confirmed_at = null`);
      await asService(db, () =>
        attempt(db, `update public.lesson_progress set read_confirmed_at = '2031-01-01' where lesson_id = $1 and user_id = $2`, [
          L.lectura, ID.student,
        ]),
      );
      const despues = await progreso(db, ID.student, L.lectura);
      assert.equal(despues.read_confirmed_at.getTime(), antes.read_confirmed_at.getTime());
      assert.equal(despues.completed_at.getTime(), antes.completed_at.getTime());
    });

    test('en el INSERT tambien: el valor del cliente se ignora', async () => {
      const r = await insertar(OTRA_ALUMNA, L.lectura, { seconds_watched: 0, read_confirmed_at: '1999-01-01T00:00:00Z' });
      assert.equal(r.ok, true, r.message);
      const p = await progreso(db, ID.otro, L.lectura);
      assert.equal(p.completed, true);
      assert.ok(p.read_confirmed_at.getFullYear() > 2020);
    });

    test('solo video: se completa al 90% sin confirmar nada; confirmar no se guarda', async () => {
      const r = await insertar(OTRA_ALUMNA, ID.lessonA, { seconds_watched: 1, read_confirmed_at: '2020-01-01' });
      assert.equal(r.ok, true, r.message);
      let p = await progreso(db, ID.otro, ID.lessonA);
      assert.equal(p.read_confirmed_at, null, 'confirmo una lectura que no existe');
      assert.equal(p.completed, false);
      await retrasarReloj(db, ID.otro, ID.lessonA, 3000);
      await actualizar(OTRA_ALUMNA, ID.lessonA, `seconds_watched = 2825`);
      p = await progreso(db, ID.otro, ID.lessonA);
      assert.equal(p.completed, true, 'el umbral de c.1 dejo de completar una leccion de video');
    });

    test('lectura y video: confirmar primero no alcanza; con el 90% visto se completa', async () => {
      await insertar(ALUMNA, L.mixta, { seconds_watched: 0, read_confirmed_at: 'now' });
      let p = await progreso(db, ID.student, L.mixta);
      assert.equal(p.completed, false, 'se completo sin ver el video');
      assert.notEqual(p.read_confirmed_at, null);
      await retrasarReloj(db, ID.student, L.mixta, 1000);
      await actualizar(ALUMNA, L.mixta, `seconds_watched = 540`);
      p = await progreso(db, ID.student, L.mixta);
      assert.equal(p.completed, true);
    });

    test('lectura y video: ver primero no alcanza; al confirmar se completa', async () => {
      await insertar(OTRA_ALUMNA, L.mixta, { seconds_watched: 5 });
      await retrasarReloj(db, ID.otro, L.mixta, 1000);
      await actualizar(OTRA_ALUMNA, L.mixta, `seconds_watched = 600`);
      let p = await progreso(db, ID.otro, L.mixta);
      assert.equal(p.completed, false, 'se completo sin confirmar la lectura');
      await actualizar(OTRA_ALUMNA, L.mixta, `read_confirmed_at = now()`);
      p = await progreso(db, ID.otro, L.mixta);
      assert.equal(p.completed, true);
    });

    test('el tope de reloj no cambia: la primera escritura se recorta a 10 s', async () => {
      const id = '61190000-0000-4000-8000-0000000000e1';
      await nuevaLeccion(db, id, 80, { video: 'eQw4w9WgXcQ', duracion: 600 });
      await publicar(db, id);
      await insertar(ALUMNA, id, { seconds_watched: 600, read_confirmed_at: 'now' });
      const p = await progreso(db, ID.student, id);
      assert.equal(p.seconds_watched, 10);
      assert.equal(p.completed, false);
    });

    test('completar sigue sin bypass para service_role', async () => {
      const id = '61190000-0000-4000-8000-0000000000e2';
      await nuevaLeccion(db, id, 81);
      await bloque(db, id, 1, { type: 'text', body: 'Leer' });
      await publicar(db, id);
      const r = await asService(db, () =>
        attempt(
          db,
          `insert into public.lesson_progress (user_id, course_id, lesson_id, completed, completed_at)
           values ($1, $2, $3, true, now()) returning completed`,
          [ID.student, ID.courseA, id],
        ),
      );
      assert.equal(r.ok, true, r.message);
      assert.equal(r.rows[0].completed, false, 'service_role completo sin confirmar');
      const u = await asService(db, () =>
        attempt(db, `update public.lesson_progress set completed = true, completed_at = now() where lesson_id = $1 returning completed`, [id]),
      );
      assert.equal(u.rows[0].completed, false);
    });

    test('completar es irreversible: agregar lectura despues no descompleta', async () => {
      const id = ID.lessonA;
      await insertar(ALUMNA, id, { seconds_watched: 1 }).catch(() => {});
      await retrasarReloj(db, ID.student, id, 3000);
      await actualizar(ALUMNA, id, `seconds_watched = 2900`);
      assert.equal((await progreso(db, ID.student, id)).completed, true);
      await bloque(db, id, 5, { type: 'text', body: 'Lectura agregada despues' });
      assert.equal(await hasReading(db, id), true);
      await actualizar(ALUMNA, id, `seconds_watched = 2950`);
      const p = await progreso(db, ID.student, id);
      assert.equal(p.completed, true, 'agregar un bloque descompleto a la alumna');
      await comoOwner(db, `delete from public.lesson_blocks where lesson_id = $1 and type = 'text'`, [id]);
    });

    test('certificate_eligible cuenta un curso solo de lectura', async () => {
      const curso = '41190000-0000-4000-8000-0000000000c2';
      const modulo = '51190000-0000-4000-8000-0000000000c2';
      const leccion = '61190000-0000-4000-8000-0000000000c2';
      await comoOwner(
        db,
        `insert into public.courses (id, slug, title, discipline, level, price_cents, teacher_id, status, published_at)
         values ($1, 't119-lectura', 'Solo lectura', 'astrologia', 'iniciacion', 0, $2, 'published', now())`,
        [curso, ID.teacherA],
      );
      await comoOwner(db, `insert into public.course_modules (id, course_id, position, title) values ($1, $2, 1, 'M')`, [modulo, curso]);
      await comoOwner(db, `insert into public.lessons (id, course_id, module_id, position, title) values ($1, $2, $3, 1, 'L')`, [
        leccion, curso, modulo,
      ]);
      await comoOwner(
        db,
        `insert into public.lesson_blocks (course_id, lesson_id, position, type, body) values ($1, $2, 1, 'text', 'Texto')`,
        [curso, leccion],
      );
      await asService(db, () => attempt(db, `update public.lessons set is_published = true where id = $1`, [leccion]));
      await inscribir(db, ID.student, curso);
      const elegible = async () =>
        (await comoOwner(db, `select public.certificate_eligible($1, $2) as e`, [ID.student, curso])).rows[0].e;
      assert.equal(await elegible(), false);
      const r = await asUser(db, ALUMNA, () =>
        attempt(
          db,
          `insert into public.lesson_progress (user_id, course_id, lesson_id, read_confirmed_at) values ($1, $2, $3, now())`,
          [ID.student, curso, leccion],
        ),
      );
      assert.equal(r.ok, true, r.message);
      assert.equal(await elegible(), true);
    });
  });

  // ------------------------------------------------------------------ curso
  describe('courses.pdf_download_enabled', () => {
    test('existe, vale false por defecto y anon la lee', async () => {
      const r = await asAnon(db, () => attempt(db, `select pdf_download_enabled from public.courses where id = $1`, [ID.courseA]));
      assert.deepEqual(r.rows, [{ pdf_download_enabled: false }]);
    });

    test('la escribe la docente duena y nadie mas desde el cliente', async () => {
      const otra = await asUser(db, OTRA_DOCENTE, () =>
        attempt(db, `update public.courses set pdf_download_enabled = true where id = $1 returning id`, [ID.courseA]),
      );
      assert.deepEqual(otra.rows, []);
      const alumna = await asUser(db, ALUMNA, () =>
        attempt(db, `update public.courses set pdf_download_enabled = true where id = $1 returning id`, [ID.courseA]),
      );
      assert.deepEqual(alumna.rows, []);
      const duena = await asUser(db, DUENA, () =>
        attempt(db, `update public.courses set pdf_download_enabled = true where id = $1 returning pdf_download_enabled`, [ID.courseA]),
      );
      assert.deepEqual(duena.rows, [{ pdf_download_enabled: true }]);
    });
  });
});

// ---------------------------------------------------------------------------- backfill
describe('T-119 · backfill de bloques video', () => {
  const ANTERIOR = '20261113140000_0082_lesson_notes_body_max.sql';

  test('cada leccion con video_id recibe un bloque video en posicion 1; las demas, ninguno', async () => {
    const { db, applyRemaining } = await bootDatabase({ until: ANTERIOR });
    await db.exec(`
      insert into auth.users (id, email) values ('${ID.teacherA}', 'sol@humano.test');
      update public.profiles set role = 'teacher' where id = '${ID.teacherA}';
      insert into public.courses (id, slug, title, discipline, level, price_cents, teacher_id, status, published_at)
        values ('${ID.courseA}', 'c', 'C', 'tarot', 'iniciacion', 0, '${ID.teacherA}', 'published', now());
      insert into public.course_modules (id, course_id, position, title) values ('${ID.moduleA}', '${ID.courseA}', 1, 'M');
      insert into public.lessons (id, course_id, module_id, position, title, video_id, duration_seconds, is_published) values
        ('${L.lectura}', '${ID.courseA}', '${ID.moduleA}', 1, 'Con video', 'dQw4w9WgXcQ', 100, true),
        ('${L.mixta}',   '${ID.courseA}', '${ID.moduleA}', 2, 'Video sin publicar', 'aQw4w9WgXcQ', 0, false),
        ('${L.vacia}',   '${ID.courseA}', '${ID.moduleA}', 3, 'Sin video', null, 0, false);
    `);
    await applyRemaining();
    const r = await db.query(
      `select l.id, b.type, b.position, l.has_reading, l.is_published
         from public.lessons l left join public.lesson_blocks b on b.lesson_id = l.id order by l.position`,
    );
    assert.deepEqual(r.rows, [
      { id: L.lectura, type: 'video', position: 1, has_reading: false, is_published: true },
      { id: L.mixta, type: 'video', position: 1, has_reading: false, is_published: false },
      { id: L.vacia, type: null, position: null, has_reading: false, is_published: false },
    ]);
    await db.close();
  });

  test('la migracion pasa sin ninguna leccion', async () => {
    const { db, applyRemaining } = await bootDatabase({ until: ANTERIOR });
    await applyRemaining();
    const r = await db.query(`select count(*)::int as n from public.lesson_blocks`);
    assert.equal(r.rows[0].n, 0);
    await db.close();
  });
});

// ---------------------------------------------------------------------------- mutacion
describe('T-119 · controles de mutacion', () => {
  const conMutacion = async (sqls) => {
    const { db } = await bootDatabase({ afterMigrations: sqls });
    await sembrar(db);
    return db;
  };

  test('Regla A · con el grant de file_path de vuelta, la alumna lee el localizador', async () => {
    const db = await conMutacion([`grant select (file_path) on public.lesson_blocks to authenticated;`]);
    const r = await asUser(db, ALUMNA, () => attempt(db, `select file_path from public.lesson_blocks where lesson_id = $1`, [L.lectura]));
    assert.equal(r.ok, true, 'no era el grant lo que cerraba file_path');
    assert.ok(r.rows.some((x) => x.file_path === RUTA(L.lectura, 'b2.pdf')));
    await db.close();
  });

  test('Regla B · con la policy en can_read_course, una alumna sin inscripcion lee los bloques', async () => {
    const db = await conMutacion([
      `drop policy lesson_blocks_read on public.lesson_blocks;
       create policy lesson_blocks_read on public.lesson_blocks for select to authenticated
         using (public.can_read_course(course_id));`,
    ]);
    assert.equal(await cuantos(db, OTRA_ALUMNA, L.lectura), 3);
    await db.close();
  });

  test('Regla B · sin la condicion de publicada, la inscripta lee el borrador', async () => {
    const db = await conMutacion([
      `create or replace function public.can_read_lesson_blocks(p_course_id uuid, p_lesson_id uuid)
       returns boolean language sql stable security definer set search_path = '' as $$
         select public.owns_course(p_course_id) or public.is_admin()
             or public.has_course_access(p_course_id) or public.lesson_is_preview(p_lesson_id);
       $$;`,
    ]);
    assert.equal(await cuantos(db, ALUMNA, L.borrador), 1);
    await db.close();
  });

  test('guard · con el grant de vuelta, lesson_blocks_guard detiene SOLO la escritura de file_path', async () => {
    const db = await conMutacion([
      `grant insert (file_path, file_name, size_bytes) on public.lesson_blocks to authenticated;
       grant update (file_path, file_name, size_bytes) on public.lesson_blocks to authenticated;`,
    ]);
    const r = await asUser(db, DUENA, () =>
      attempt(db, `update public.lesson_blocks set file_path = 'lessons/robado.pdf' where lesson_id = $1 and type = 'pdf'`, [L.lectura]),
    );
    assert.equal(r.code, PRIV_DENIED);
    assert.match(r.message, /file_path/, `lo corto otra cosa: ${r.message}`);
    await db.close();
  });

  test('guard · con el grant de vuelta y sin lesson_blocks_guard, la docente escribe file_path', async () => {
    const db = await conMutacion([
      `grant update (file_path) on public.lesson_blocks to authenticated;`,
      `drop trigger lesson_blocks_guard on public.lesson_blocks;`,
    ]);
    const r = await asUser(db, DUENA, () =>
      attempt(db, `update public.lesson_blocks set file_path = 'lessons/robado.pdf' where lesson_id = $1 and type = 'pdf' returning id`, [L.lectura]),
    );
    assert.equal(r.rows?.length, 1, `no era el guard: ${r.message}`);
    await db.close();
  });

  test('tope · sin lesson_blocks_max entra el bloque 41', async () => {
    const db = await conMutacion([`drop trigger lesson_blocks_max on public.lesson_blocks;`]);
    const r = await asUser(db, DUENA, () =>
      attempt(
        db,
        `insert into public.lesson_blocks (course_id, lesson_id, position, type, body)
         select $1, $2, g, 'text', 'x' from generate_series(1, 41) g`,
        [ID.courseA, L.vacia],
      ),
    );
    assert.equal(r.ok, true, `no era el trigger: ${r.message}`);
    await db.close();
  });

  test('localizador · sin lesson_blocks_locator_guard el video_id entra en body', async () => {
    const db = await conMutacion([`drop trigger lesson_blocks_locator_guard on public.lesson_blocks;`]);
    const r = await asUser(db, DUENA, () =>
      attempt(db, `update public.lesson_blocks set body = $1 where lesson_id = $2 returning id`, [`Mira ${SECRET.videoId}`, L.borrador]),
    );
    assert.equal(r.rows?.length, 1, `no era el guard: ${r.message}`);
    await db.close();
  });

  test('has_reading · sin lessons_derive_has_reading, service_role la fija a mano', async () => {
    const db = await conMutacion([`drop trigger lessons_derive_has_reading on public.lessons;`]);
    const r = await asService(db, () =>
      attempt(db, `update public.lessons set has_reading = true where id = $1 returning has_reading`, [L.vacia]),
    );
    assert.equal(r.rows[0].has_reading, true);
    // Y el dano: la leccion vacia se publica.
    assert.equal((await publicar(db, L.vacia)).ok, true);
    await db.close();
  });

  test('has_reading · sin lesson_blocks_sync_has_reading, la lectura no se refleja', async () => {
    const db = await conMutacion([`drop trigger lesson_blocks_sync_has_reading on public.lesson_blocks;`]);
    await bloque(db, L.vacia, 1, { type: 'text', body: 'Hola' });
    assert.equal(await hasReading(db, L.vacia), false);
    await db.close();
  });

  test('publicar · con el CHECK del diseno sin la clausula de duracion, se publica un video de 0 s', async () => {
    const db = await conMutacion([
      `alter table public.lessons drop constraint lessons_published_needs_content;
       alter table public.lessons add constraint lessons_published_needs_content
         check (not is_published or (video_id is not null and duration_seconds > 0) or has_reading);`,
    ]);
    const id = '61190000-0000-4000-8000-0000000000d3';
    await nuevaLeccion(db, id, 72, { video: 'wQw4w9WgXcQ', duracion: 0 });
    await bloque(db, id, 1, { type: 'text', body: 'Lectura' });
    assert.equal((await publicar(db, id)).ok, true);
    await db.close();
  });

  test('publicar · con el CHECK viejo, una leccion de lectura no se publica', async () => {
    // Sin `sembrar`: su fixture publica lecciones de lectura y moriria antes de llegar al caso.
    const { db } = await bootDatabase({ afterMigrations: [
      `alter table public.lessons drop constraint lessons_published_needs_content;
       alter table public.lessons add constraint lessons_published_needs_content
         check (not is_published or (video_id is not null and duration_seconds > 0));`,
    ] });
    await seed(db);
    const id = '61190000-0000-4000-8000-0000000000d4';
    await nuevaLeccion(db, id, 73);
    await bloque(db, id, 1, { type: 'text', body: 'Lectura' });
    assert.equal((await publicar(db, id)).code, CHECK_VIOLATION);
    await db.close();
  });

  test('progreso · si el guard copia read_confirmed_at del cliente, la fecha queda falsificada', async () => {
    const db = await conMutacion([
      `create or replace function public.guard_lesson_progress_insert()
       returns trigger language plpgsql security definer set search_path = '' as $fn$
       begin
         new.seconds_watched := least(new.seconds_watched, public.lesson_progress_tope_incremento(now()));
         new.last_seen_at    := now();
         new.completed    := public.lesson_progress_completes(new.lesson_id, new.seconds_watched, new.read_confirmed_at is not null);
         new.completed_at := case when new.completed then now() else null end;
         return new;
       end; $fn$;`,
    ]);
    await asUser(db, ALUMNA, () =>
      attempt(
        db,
        `insert into public.lesson_progress (user_id, course_id, lesson_id, read_confirmed_at) values ($1, $2, $3, '2000-01-01T00:00:00Z')`,
        [ID.student, ID.courseA, L.lectura],
      ),
    );
    const p = await progreso(db, ID.student, L.lectura);
    assert.equal(p.read_confirmed_at.getUTCFullYear(), 2000);
    await db.close();
  });

  test('progreso · sin lectura_ok, una leccion mixta se completa sin confirmar', async () => {
    const db = await conMutacion([
      `create or replace function public.lesson_progress_completes(p_lesson_id uuid, p_seconds_watched integer, p_read_confirmed boolean)
       returns boolean language sql stable security definer set search_path = '' as $$
         select exists (select 1 from public.lessons l where l.id = p_lesson_id
           and ((l.video_id is not null and l.duration_seconds > 0) or l.has_reading)
           and (not (l.video_id is not null and l.duration_seconds > 0)
                or p_seconds_watched::bigint * 100 >= l.duration_seconds::bigint * 90));
       $$;`,
    ]);
    await asUser(db, ALUMNA, () =>
      attempt(db, `insert into public.lesson_progress (user_id, course_id, lesson_id, seconds_watched) values ($1, $2, $3, 5)`, [
        ID.student, ID.courseA, L.mixta,
      ]),
    );
    await retrasarReloj(db, ID.student, L.mixta, 1000);
    await asUser(db, ALUMNA, () =>
      attempt(db, `update public.lesson_progress set seconds_watched = 600 where lesson_id = $1`, [L.mixta]),
    );
    assert.equal((await progreso(db, ID.student, L.mixta)).completed, true);
    await db.close();
  });

  test('progreso · sin video_ok, una leccion mixta se completa confirmando sin ver', async () => {
    const db = await conMutacion([
      `create or replace function public.lesson_progress_completes(p_lesson_id uuid, p_seconds_watched integer, p_read_confirmed boolean)
       returns boolean language sql stable security definer set search_path = '' as $$
         select exists (select 1 from public.lessons l where l.id = p_lesson_id
           and ((l.video_id is not null and l.duration_seconds > 0) or l.has_reading)
           and (not l.has_reading or p_read_confirmed));
       $$;`,
    ]);
    await asUser(db, ALUMNA, () =>
      attempt(db, `insert into public.lesson_progress (user_id, course_id, lesson_id, read_confirmed_at) values ($1, $2, $3, now())`, [
        ID.student, ID.courseA, L.mixta,
      ]),
    );
    assert.equal((await progreso(db, ID.student, L.mixta)).completed, true);
    await db.close();
  });
});
