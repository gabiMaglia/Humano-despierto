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
// T-120 (0084): el archivo se llama `<uuid>.<ext>`. El uuid sale del nombre legible del fixture, asi
// cada nombre da siempre la misma ruta y dos nombres distintos no chocan en `lesson_blocks_file_path_key`.
const UUID_DE = (nombre) => {
  const hex = Buffer.from(nombre).toString('hex').padEnd(32, '0').slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20)}`;
};
const RUTA = (leccion, nombre) => {
  const punto = nombre.lastIndexOf('.');
  return `lessons/${ID.courseA}/${leccion}/${UUID_DE(nombre.slice(0, punto))}${nombre.slice(punto)}`;
};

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
  // T-121 (0086): poner el video crea su bloque al final; para tenerlo en la posicion 1, se reserva
  // antes el bloque video y despues llega el video.
  await nuevaLeccion(db, L.mixta, 4);
  await bloque(db, L.mixta, 1, { type: 'video' });
  await bloque(db, L.mixta, 2, { type: 'text', body: 'Despues del video, esta lectura.' });
  await comoOwner(db, `update public.lessons set video_id = $2, duration_seconds = $3 where id = $1`, [
    L.mixta, VIDEO_MIXTA, DURACION_MIXTA,
  ]);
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
      // Restaura el fixture para los casos de progreso. Con OTRA ruta: la de antes quedo retirada y
      // la base no deja volver a adjuntarla (0084, T-120 ronda 3).
      await comoOwner(
        db,
        `update public.lesson_blocks set file_path = $2, size_bytes = 1200 where lesson_id = $1 and type = 'image'`,
        [L.lectura, RUTA(L.lectura, 'a1r.png')],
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
      await bloque(db, id2, 2, { type: 'text', body: 'Lectura' }); // 1 es el bloque video (0086)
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
      attempt(db, `update public.lesson_blocks set file_path = $2 where lesson_id = $1 and type = 'pdf' returning id`, [L.lectura, RUTA(L.lectura, 'robado.pdf')]),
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
    await bloque(db, id, 2, { type: 'text', body: 'Lectura' }); // 1 es el bloque video (0086)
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

// ---------------------------------------------------------------------------- ronda 2 (QA T-119)
// D1, D2a, D2b, O-2 y O-9 de `engram/qa/T-119.md`. Cada caso nombra la mutacion de QA que mata.
describe('T-119 ronda 2 · correcciones de QA', () => {
  let db;
  const CURSO_DRAFT_PREVIEW = '61190000-0000-4000-8000-0000000000f1';
  const MODULO_DRAFT = '51190000-0000-4000-8000-0000000000f1';
  const ARCHIVADO = '41190000-0000-4000-8000-0000000000f2';
  const MODULO_ARCH = '51190000-0000-4000-8000-0000000000f2';
  const PREVIEW_ARCH = '61190000-0000-4000-8000-0000000000f2';
  const TEXTO = '61190000-0000-4000-8000-0000000000f3';

  // Preview publicada dentro de un curso en BORRADOR (courseDraft, de teacherB): el repro de D1.
  const sembrarPreviewEnBorrador = async (d) => {
    await comoOwner(d, `insert into public.course_modules (id, course_id, position, title) values ($1, $2, 1, 'M')`, [
      MODULO_DRAFT, ID.courseDraft,
    ]);
    await comoOwner(
      d,
      `insert into public.lessons (id, course_id, module_id, position, title, is_preview) values ($1, $2, $3, 1, 'Preview', true)`,
      [CURSO_DRAFT_PREVIEW, ID.courseDraft, MODULO_DRAFT],
    );
    await comoOwner(
      d,
      `insert into public.lesson_blocks (course_id, lesson_id, position, type, body) values ($1, $2, 1, 'text', 'Texto inedito del curso en borrador')`,
      [ID.courseDraft, CURSO_DRAFT_PREVIEW],
    );
    await comoOwner(d, `update public.lessons set is_published = true where id = $1`, [CURSO_DRAFT_PREVIEW]);
  };

  before(async () => {
    ({ db } = await bootDatabase());
    await sembrar(db);
    await sembrarPreviewEnBorrador(db);
    // Curso ARCHIVADO de teacherA con una preview publicada de lectura.
    await comoOwner(
      db,
      `insert into public.courses (id, slug, title, discipline, level, price_cents, teacher_id, status, published_at)
       values ($1, 't119-archivado', 'Archivado', 'tarot', 'iniciacion', 0, $2, 'published', now())`,
      [ARCHIVADO, ID.teacherA],
    );
    await comoOwner(db, `insert into public.course_modules (id, course_id, position, title) values ($1, $2, 1, 'M')`, [MODULO_ARCH, ARCHIVADO]);
    await comoOwner(
      db,
      `insert into public.lessons (id, course_id, module_id, position, title, is_preview) values ($1, $2, $3, 1, 'Preview', true)`,
      [PREVIEW_ARCH, ARCHIVADO, MODULO_ARCH],
    );
    await comoOwner(
      db,
      `insert into public.lesson_blocks (course_id, lesson_id, position, type, body) values ($1, $2, 1, 'text', 'Texto archivado')`,
      [ARCHIVADO, PREVIEW_ARCH],
    );
    await comoOwner(db, `update public.lessons set is_published = true where id = $1`, [PREVIEW_ARCH]);
    await comoOwner(db, `update public.courses set status = 'archived' where id = $1`, [ARCHIVADO]);
    await nuevaLeccion(db, TEXTO, 90);
  });
  after(async () => db?.close());

  // ---------------------------------------------------------------- D1
  describe('D1 · la preview solo se lee si el curso se puede leer', () => {
    test('preview publicada en un curso en borrador: otra sesion lee 0 filas, sin filtro', async () => {
      const r = await asUser(db, OTRA_ALUMNA, () => attempt(db, `select body from public.lesson_blocks where course_id = $1`, [ID.courseDraft]));
      assert.equal(r.ok, true, r.message);
      assert.deepEqual(r.rows, [], 'el texto de un curso en borrador se leyo');
      const rpc = await asUser(db, OTRA_ALUMNA, () =>
        attempt(db, `select public.can_read_lesson_blocks($1, $2) as si`, [ID.courseDraft, CURSO_DRAFT_PREVIEW]),
      );
      assert.equal(rpc.rows[0].si, false);
    });

    test('...y la docente duena del borrador si la lee', async () => {
      assert.equal(await cuantos(db, OTRA_DOCENTE, CURSO_DRAFT_PREVIEW), 1);
    });

    test('preview en curso archivado: sin inscripcion 0 filas; inscripta la lee', async () => {
      assert.equal(await cuantos(db, OTRA_ALUMNA, PREVIEW_ARCH), 0, 'una preview de curso archivado se lee sin inscripcion');
      await inscribir(db, ID.student, ARCHIVADO);
      assert.equal(await cuantos(db, ALUMNA, PREVIEW_ARCH), 1, 'la inscripta perdio el acceso al curso archivado');
    });

    test('preview de curso publicado: la sigue leyendo una sesion sin inscripcion', async () => {
      assert.equal(await cuantos(db, OTRA_ALUMNA, ID.lessonPreviewB), 1);
    });
  });

  // ---------------------------------------------------------------- D2a
  describe('D2a · otra docente que SI lee la fila (inscripta) no la escribe', () => {
    before(async () => {
      await inscribir(db, ID.teacherB, ID.courseA);
    });

    test('precondicion: la ve', async () => {
      assert.equal(await cuantos(db, OTRA_DOCENTE, L.lectura), 3);
    });

    test('no borra, no edita y no inserta', async () => {
      const borra = await asUser(db, OTRA_DOCENTE, () =>
        attempt(db, `delete from public.lesson_blocks where id = $1 returning id`, [ID.blockVideoA]),
      );
      assert.equal(borra.ok, true, borra.message);
      assert.deepEqual(borra.rows, [], 'una docente ajena inscripta borro un bloque');
      const edita = await asUser(db, OTRA_DOCENTE, () =>
        attempt(db, `update public.lesson_blocks set body = 'x' where lesson_id = $1 and type = 'text' returning id`, [L.lectura]),
      );
      assert.deepEqual(edita.rows, [], 'una docente ajena inscripta edito un bloque');
      const alta = await asUser(db, OTRA_DOCENTE, () =>
        attempt(db, `insert into public.lesson_blocks (course_id, lesson_id, position, type, body) values ($1, $2, 30, 'text', 'x')`, [
          ID.courseA, L.lectura,
        ]),
      );
      assert.equal(alta.code, PRIV_DENIED);
    });
  });

  // ---------------------------------------------------------------- D2b
  describe('D2b · read_confirmed_at por UPDATE en una leccion sin lectura', () => {
    test('confirmar por UPDATE una leccion de solo video no guarda nada (ni now() ni la fecha del cliente)', async () => {
      const alta = await asUser(db, ALUMNA, () =>
        attempt(db, `insert into public.lesson_progress (user_id, course_id, lesson_id, seconds_watched) values ($1, $2, $3, 1)`, [
          ID.student, ID.courseA, ID.lessonPreviewB,
        ]),
      );
      assert.equal(alta.ok, true, alta.message);
      const u = await asUser(db, ALUMNA, () =>
        attempt(db, `update public.lesson_progress set read_confirmed_at = '2000-01-01T00:00:00Z' where lesson_id = $1 returning id`, [
          ID.lessonPreviewB,
        ]),
      );
      assert.equal(u.rows?.length, 1, u.message);
      const p = await progreso(db, ID.student, ID.lessonPreviewB);
      assert.equal(p.read_confirmed_at, null, `quedo ${p.read_confirmed_at}`);
    });
  });

  // ---------------------------------------------------------------- O-2
  describe('O-2 · has_reading no cuenta texto que no se ve', () => {
    let bloqueId;
    before(async () => {
      bloqueId = await bloque(db, TEXTO, 1, { type: 'text', body: '' });
    });
    const con = async (body) => {
      await comoOwner(db, `update public.lesson_blocks set body = $1 where id = $2`, [body, bloqueId]);
      return hasReading(db, TEXTO);
    };

    const INVISIBLES = {
      'espacio duro (U+00A0)': '  ',
      'espacio de ancho cero (U+200B)': '​',
      'BOM (U+FEFF)': '﻿',
      'unidor de palabras (U+2060)': '⁠',
      'guion blando (U+00AD)': '­',
      'espacio ideografico (U+3000)': '　',
      'espacio angosto (U+202F)': ' ',
      'marcas de direccion (U+200E U+200F)': '‎‏',
      'separador de linea (U+2028)': ' ',
      'tabs, CR y saltos': '\t\r\n\n\t',
      titulo: '## ',
      negrita: '****',
      cita: '> ',
      lista: '- ',
      'lista numerada': '1. ',
      'mezcla de marcas e invisibles': '##  \n- ​\n> ****\n1. \n2.﻿',
    };
    for (const [nombre, body] of Object.entries(INVISIBLES)) {
      test(`no cuenta: ${nombre}`, async () => {
        assert.equal(await con(body), false);
      });
    }

    const VISIBLES = {
      'texto con acentos y enies': 'Ñandú, acción y pingüino',
      'una sola letra acentuada en negrita': '**Á**',
      'un numero suelto': '7',
      'un numero de lista con texto': '1. Primer paso',
      'titulo con texto': '## Las casas',
      'texto con espacios duros alrededor': ' Luna ',
      'un signo que no es marca': '¿?',
    };
    for (const [nombre, body] of Object.entries(VISIBLES)) {
      test(`cuenta: ${nombre}`, async () => {
        assert.equal(await con(body), true);
      });
    }

    test('publicada sin video: dejar solo invisibles falla como vaciarla', async () => {
      const id = '61190000-0000-4000-8000-0000000000f4';
      await nuevaLeccion(db, id, 91);
      const b = await bloque(db, id, 1, { type: 'text', body: 'Contenido' });
      assert.equal((await publicar(db, id)).ok, true);
      const r = await asUser(db, DUENA, () =>
        attempt(db, `update public.lesson_blocks set body = $1 where id = $2`, ['## ​ ****', b]),
      );
      assert.equal(r.code, CHECK_VIOLATION);
    });
  });

  // ---------------------------------------------------------------- O-9
  describe('O-9 · limites de forma fijados', () => {
    const insertarComo = (actor, cols) => {
      const nombres = Object.keys(cols);
      const run = () =>
        attempt(
          db,
          `insert into public.lesson_blocks (course_id, lesson_id, position, ${nombres.join(', ')})
           values ($1, $2, coalesce((select max(position) from public.lesson_blocks where lesson_id = $2), 0) + 1,
                   ${nombres.map((_, i) => `$${i + 3}`).join(', ')}) returning id`,
          [ID.courseA, L.borrador, ...Object.values(cols)],
        );
      return actor === 'servicio' ? asService(db, run) : asUser(db, actor, run);
    };
    const ruta = (n) => RUTA(L.borrador, n);

    test('M47 · type no admite html ni otro valor fuera de la lista', async () => {
      for (const t of ['html', 'TEXT', 'quiz', '']) {
        assert.equal((await insertarComo(DUENA, { type: t })).code, CHECK_VIOLATION, t);
      }
    });

    test('M48 · un texto no admite file_path, ni solo', async () => {
      assert.equal((await insertarComo('servicio', { type: 'text', file_path: ruta('t.png') })).code, CHECK_VIOLATION);
    });

    test('M53/M54 · topes de largo de body, alt, caption, file_name y file_path (y el limite exacto pasa)', async () => {
      const casos = [
        ['body', 20000, { type: 'text' }],
        ['alt', 300, { type: 'image' }],
        ['caption', 500, { type: 'image' }],
      ];
      for (const [col, max, base] of casos) {
        assert.equal((await insertarComo(DUENA, { ...base, [col]: 'a'.repeat(max + 1) })).code, CHECK_VIOLATION, `${col} ${max + 1}`);
        const ok = await insertarComo(DUENA, { ...base, [col]: 'a'.repeat(max) });
        assert.equal(ok.ok, true, `${col} ${max}: ${ok.message}`);
      }
      const nombreLargo = await insertarComo('servicio', {
        type: 'pdf', file_path: ruta('n.pdf'), file_name: 'a'.repeat(201), size_bytes: 1,
      });
      assert.equal(nombreLargo.code, CHECK_VIOLATION);
    });

    test('M68 · tope de largo de file_path', async () => {
      const r = await insertarComo('servicio', {
        type: 'pdf', file_path: `lessons/${'x'.repeat(500)}.pdf`, file_name: 'a.pdf', size_bytes: 1,
      });
      assert.equal(r.code, CHECK_VIOLATION);
    });

    test('M55 · position tiene que ser mayor que 0', async () => {
      const r = await asUser(db, DUENA, () =>
        attempt(db, `insert into public.lesson_blocks (course_id, lesson_id, position, type, body) values ($1, $2, 0, 'text', 'x')`, [
          ID.courseA, L.borrador,
        ]),
      );
      assert.equal(r.code, CHECK_VIOLATION);
    });

    test('M66 · size_bytes tiene que ser mayor que 0', async () => {
      const r = await insertarComo('servicio', { type: 'pdf', file_path: ruta('z.pdf'), file_name: 'z.pdf', size_bytes: 0 });
      assert.equal(r.code, CHECK_VIOLATION);
    });

    test('M67 · una imagen con archivo exige tamano, y un tamano sin archivo tampoco vale', async () => {
      assert.equal((await insertarComo('servicio', { type: 'image', alt: 'a', file_path: ruta('i.png') })).code, CHECK_VIOLATION);
      assert.equal((await insertarComo('servicio', { type: 'image', alt: 'a', size_bytes: 10 })).code, CHECK_VIOLATION);
    });

    test('M56 · reordenar intercambiando posiciones en una transaccion pasa (unique diferible)', async () => {
      const a = await bloque(db, TEXTO, 50, { type: 'text', body: 'A' });
      const b = await bloque(db, TEXTO, 51, { type: 'text', body: 'B' });
      await db.exec(`reset role; begin;`);
      try {
        await db.exec(`set constraints public.lesson_blocks_position_key deferred;`);
        await db.query(`update public.lesson_blocks set position = 51 where id = $1`, [a]);
        await db.query(`update public.lesson_blocks set position = 50 where id = $1`, [b]);
        await db.exec(`commit;`);
      } catch (e) {
        await db.exec(`rollback;`);
        assert.fail(`el swap fallo: ${e.message}`);
      }
      const r = await comoOwner(db, `select id, position from public.lesson_blocks where id in ($1, $2) order by position`, [a, b]);
      assert.deepEqual(r.rows.map((x) => x.id), [b, a]);
    });

    test('M13 · created_at no cambia, ni para service_role', async () => {
      const r = await asService(db, () =>
        attempt(db, `update public.lesson_blocks set created_at = now() - interval '1 day' where id = $1`, [ID.blockVideoA]),
      );
      assert.equal(r.code, PRIV_DENIED);
    });
  });
});

describe('T-119 ronda 2 · controles de mutacion', () => {
  // M37 y M39 de QA: el guard de UPDATE con la rama de lectura aflojada. Mismo escenario que D2b.
  const guardUpdate = (rama) => `
    create or replace function public.guard_lesson_progress()
    returns trigger language plpgsql security definer set search_path = '' as $fn$
    declare tope bigint;
    begin
      tope := public.lesson_progress_tope_incremento(old.last_seen_at);
      new.seconds_watched := greatest(old.seconds_watched, least(new.seconds_watched, old.seconds_watched + tope));
      new.last_seen_at    := now();
      if old.read_confirmed_at is not null then
        new.read_confirmed_at := old.read_confirmed_at;
      ${rama}
      end if;
      if old.completed then
        new.completed := true; new.completed_at := old.completed_at;
      elsif public.lesson_progress_completes(new.lesson_id, new.seconds_watched, new.read_confirmed_at is not null) then
        new.completed := true; new.completed_at := now();
      else
        new.completed := false; new.completed_at := null;
      end if;
      return new;
    end; $fn$;`;
  const confirmarSoloVideo = async (db) => {
    await asUser(db, ALUMNA, () =>
      attempt(db, `insert into public.lesson_progress (user_id, course_id, lesson_id, seconds_watched) values ($1, $2, $3, 1)`, [
        ID.student, ID.courseA, ID.lessonPreviewB,
      ]),
    );
    await asUser(db, ALUMNA, () =>
      attempt(db, `update public.lesson_progress set read_confirmed_at = '2000-01-01T00:00:00Z' where lesson_id = $1`, [ID.lessonPreviewB]),
    );
    return (await progreso(db, ID.student, ID.lessonPreviewB)).read_confirmed_at;
  };

  test('M37 · si el UPDATE estampa sin mirar la lectura, una leccion de solo video queda confirmada', async () => {
    const { db } = await bootDatabase({
      afterMigrations: [guardUpdate(`elsif new.read_confirmed_at is not null then new.read_confirmed_at := now();
        else new.read_confirmed_at := null;`)],
    });
    await seed(db);
    const v = await confirmarSoloVideo(db);
    assert.notEqual(v, null);
    assert.ok(v.getUTCFullYear() > 2020);
    await db.close();
  });

  test('M39 · sin el else null del UPDATE, queda guardada la fecha que mando el cliente', async () => {
    const { db } = await bootDatabase({
      afterMigrations: [guardUpdate(`elsif new.read_confirmed_at is not null
          and coalesce((select l.has_reading from public.lessons l where l.id = new.lesson_id), false) then
        new.read_confirmed_at := now();`)],
    });
    await seed(db);
    const v = await confirmarSoloVideo(db);
    assert.equal(v?.getUTCFullYear(), 2000);
    await db.close();
  });

  test('D1 · sin can_read_course en la rama de preview, una sesion lee el texto de un curso en borrador', async () => {
    const { db } = await bootDatabase({
      afterMigrations: [
        `create or replace function public.can_read_lesson_blocks(p_course_id uuid, p_lesson_id uuid)
         returns boolean language sql stable security definer set search_path = '' as $$
           select public.owns_course(p_course_id) or public.is_admin()
               or (exists (select 1 from public.lessons l
                            where l.id = p_lesson_id and l.course_id = p_course_id and l.is_published)
                   and (public.has_course_access(p_course_id) or public.lesson_is_preview(p_lesson_id)));
         $$;`,
      ],
    });
    await seed(db);
    const leccion = '61190000-0000-4000-8000-0000000000f1';
    await db.exec(`
      insert into public.course_modules (id, course_id, position, title) values ('51190000-0000-4000-8000-0000000000f1', '${ID.courseDraft}', 1, 'M');
      insert into public.lessons (id, course_id, module_id, position, title, is_preview)
        values ('${leccion}', '${ID.courseDraft}', '51190000-0000-4000-8000-0000000000f1', 1, 'P', true);
      insert into public.lesson_blocks (course_id, lesson_id, position, type, body) values ('${ID.courseDraft}', '${leccion}', 1, 'text', 'Inedito');
      update public.lessons set is_published = true where id = '${leccion}';
    `);
    const r = await asUser(db, OTRA_ALUMNA, () => attempt(db, `select body from public.lesson_blocks where course_id = $1`, [ID.courseDraft]));
    assert.deepEqual(r.rows, [{ body: 'Inedito' }], 'no era la condicion de curso legible lo que lo cortaba');
    await db.close();
  });

  test('D2a · con la policy de DELETE en can_author(), una docente ajena inscripta borra', async () => {
    const { db } = await bootDatabase({
      afterMigrations: [
        `drop policy lesson_blocks_delete on public.lesson_blocks;
         create policy lesson_blocks_delete on public.lesson_blocks for delete to authenticated using (public.can_author());`,
      ],
    });
    await seed(db);
    await inscribir(db, ID.teacherB, ID.courseA);
    // T-121 (0086): sin otra lectura, quitar el video de una publicada falla por la regla de contenido y
    // no por la policy; con un texto, lo unico que decide es la policy.
    await comoOwner(db, `insert into public.lesson_blocks (course_id, lesson_id, position, type, body) values ($1, $2, 2, 'text', 'Lectura')`, [
      ID.courseA, ID.lessonA,
    ]);
    const r = await asUser(db, OTRA_DOCENTE, () =>
      attempt(db, `delete from public.lesson_blocks where id = $1 returning id`, [ID.blockVideoA]),
    );
    assert.equal(r.rows?.length, 1, `no era la policy de DELETE: ${r.message}`);
    await db.close();
  });

  test('D2a · con la policy de UPDATE en can_author(), una docente ajena inscripta edita', async () => {
    const { db } = await bootDatabase({
      afterMigrations: [
        `drop policy lesson_blocks_update on public.lesson_blocks;
         create policy lesson_blocks_update on public.lesson_blocks for update to authenticated
           using (public.can_author()) with check (public.can_author());`,
      ],
    });
    await seed(db);
    await inscribir(db, ID.teacherB, ID.courseA);
    const r = await asUser(db, OTRA_DOCENTE, () =>
      attempt(db, `update public.lesson_blocks set position = 9 where id = $1 returning id`, [ID.blockVideoA]),
    );
    assert.equal(r.rows?.length, 1, `no era la policy de UPDATE: ${r.message}`);
    await db.close();
  });

  test('O-2 · con la regla vieja (body ~ \\S), un espacio de ancho cero publica una leccion vacia', async () => {
    const { db } = await bootDatabase({
      afterMigrations: [
        `create or replace function public.lesson_block_text_has_content(p_body text)
         returns boolean language sql immutable set search_path = '' as $$ select p_body ~ '\\S'; $$;`,
      ],
    });
    await seed(db);
    const id = '61190000-0000-4000-8000-0000000000f5';
    await nuevaLeccion(db, id, 92);
    await bloque(db, id, 1, { type: 'text', body: '​' });
    assert.equal((await publicar(db, id)).ok, true);
    await db.close();
  });

  test('O-9 · con el grant de vuelta, lesson_blocks_guard detiene SOLO file_name y size_bytes en INSERT y UPDATE', async () => {
    const { db } = await bootDatabase({
      afterMigrations: [
        `grant insert (file_path, file_name, size_bytes) on public.lesson_blocks to authenticated;
         grant update (file_path, file_name, size_bytes) on public.lesson_blocks to authenticated;`,
      ],
    });
    await sembrar(db);
    const ataques = [
      [`insert into public.lesson_blocks (course_id, lesson_id, position, type, file_name) values ($1, $2, 40, 'pdf', 'a.pdf')`,
        [ID.courseA, L.borrador], /file_name/],
      [`insert into public.lesson_blocks (course_id, lesson_id, position, type, size_bytes) values ($1, $2, 41, 'pdf', 5)`,
        [ID.courseA, L.borrador], /size_bytes/],
      [`insert into public.lesson_blocks (course_id, lesson_id, position, type, file_path) values ($1, $2, 42, 'pdf', 'lessons/x.pdf')`,
        [ID.courseA, L.borrador], /file_path/],
      [`update public.lesson_blocks set file_name = 'otro.pdf' where lesson_id = $1 and type = 'pdf'`, [L.lectura], /file_name/],
      [`update public.lesson_blocks set size_bytes = 7 where lesson_id = $1 and type = 'pdf'`, [L.lectura], /size_bytes/],
    ];
    for (const [sql, params, esperado] of ataques) {
      const r = await asUser(db, DUENA, () => attempt(db, sql, params));
      assert.equal(r.code, PRIV_DENIED, `${sql} -> ${r.code} ${r.message}`);
      assert.match(r.message, esperado, `lo corto otra cosa: ${r.message}`);
    }
    await db.close();
  });
});
