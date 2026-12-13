// T-120 · ADR-019 · Lecciones por bloques, pieza 2: la ruta de un archivo queda atada a su fila
// (migracion 0084). El bucket `lesson-files` vive en el schema `storage`, que PGlite no tiene: sus
// limites y la ausencia de policies se prueban con el harness b1 contra el stack local, no aca.
//
// Lo que si se prueba aca: `lesson_blocks.file_path` solo admite
// `lessons/<course_id>/<lesson_id>/<uuid>.<ext>` con los ids de SU fila y la extension de su tipo, y
// un objeto no puede quedar apuntado por dos bloques. Las dos reglas son invariantes: valen tambien
// para service_role, que es el unico que escribe la columna.

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { bootDatabase, asService, attempt } from '../harness/db.mjs';
import { seed, ID } from './seed.mjs';

const CHECK_VIOLATION = '23514';
const UNIQUE_VIOLATION = '23505';

const L1 = '61200000-0000-4000-8000-000000000001';
const L2 = '61200000-0000-4000-8000-000000000002';
const UUID_A = 'a1b2c3d4-0000-4000-8000-00000000000a';
const UUID_B = 'b1b2c3d4-0000-4000-8000-00000000000b';
// M3 (ronda 2): cada caso toca UNA parte del patron, para que una mutacion de esa parte no la salve otra.
const SOLO_PRIMER_GRUPO_MAYUS = 'B1B2C3D4-0000-4000-8000-00000000000b';
const ULTIMO_GRUPO_13 = 'b1b2c3d4-0000-4000-8000-00000000000bb';
const ruta = (leccion, archivo, curso = ID.courseA) => `lessons/${curso}/${leccion}/${archivo}`;

const comoOwner = async (db, sql, params = []) => {
  await db.exec('reset role;');
  return db.query(sql, params);
};

const sembrar = async (db) => {
  await seed(db);
  for (const [id, pos] of [[L1, 3], [L2, 4]]) {
    await comoOwner(
      db,
      `insert into public.lessons (id, course_id, module_id, position, title) values ($1, $2, $3, $4, $5)`,
      [id, ID.courseA, ID.moduleA, pos, `Leccion ${pos}`],
    );
  }
};

let posicion = 0;
/** Inserta como service_role (el unico que escribe file_path) y devuelve el resultado de attempt. */
const insertar = (db, leccion, cols) => {
  posicion += 1;
  const fila = { course_id: ID.courseA, lesson_id: leccion, position: posicion, ...cols };
  const nombres = Object.keys(fila);
  return asService(db, () =>
    attempt(
      db,
      `insert into public.lesson_blocks (${nombres.join(', ')})
       values (${nombres.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
      Object.values(fila),
    ),
  );
};
const pdf = (file_path) => ({ type: 'pdf', file_path, file_name: 'Apunte.pdf', size_bytes: 1000 });
const imagen = (file_path) => ({ type: 'image', alt: 'Rueda zodiacal', file_path, size_bytes: 1000 });

describe('T-120 · lesson_blocks.file_path atado a la fila', () => {
  let db;
  before(async () => {
    ({ db } = await bootDatabase());
    await sembrar(db);
  });
  after(async () => db?.close());

  test('pdf con ruta de su curso, su leccion, uuid y .pdf: entra', async () => {
    const r = await insertar(db, L1, pdf(ruta(L1, `${UUID_A}.pdf`)));
    assert.equal(r.ok, true, r.message);
  });

  test('image con .jpg, .png y .webp: entra', async () => {
    for (const [i, ext] of ['jpg', 'png', 'webp'].entries()) {
      const r = await insertar(db, L1, imagen(ruta(L1, `c0000000-0000-4000-8000-00000000000${i}.${ext}`)));
      assert.equal(r.ok, true, `${ext}: ${r.message}`);
    }
  });

  const rechazos = [
    ['ruta de otro curso', L1, pdf(ruta(L1, `${UUID_B}.pdf`, ID.courseB))],
    ['ruta de otra leccion del mismo curso', L1, pdf(ruta(L2, `${UUID_B}.pdf`))],
    ['pdf con extension de imagen', L1, pdf(ruta(L1, `${UUID_B}.png`))],
    ['imagen con extension pdf', L1, imagen(ruta(L1, `${UUID_B}.pdf`))],
    ['imagen con extension no admitida (svg)', L1, imagen(ruta(L1, `${UUID_B}.svg`))],
    ['nombre que no es uuid', L1, pdf(ruta(L1, 'apunte.pdf'))],
    ['uuid en mayusculas', L1, pdf(ruta(L1, `${UUID_B.toUpperCase()}.pdf`))],
    ['extension en mayusculas', L1, pdf(ruta(L1, `${UUID_B}.PDF`))],
    ['un segmento de mas', L1, pdf(ruta(L1, `x/${UUID_B}.pdf`))],
    ['prefijo distinto de lessons/', L1, pdf(`covers/${ID.courseA}/${L1}/${UUID_B}.pdf`)],
    ['ruta con texto antes', L1, pdf(`x${ruta(L1, `${UUID_B}.pdf`)}`)],
    ['ruta con texto despues', L1, pdf(`${ruta(L1, `${UUID_B}.pdf`)}.exe`)],
    ['salto de linea al final', L1, pdf(`${ruta(L1, `${UUID_B}.pdf`)}\n`)],
    ['M3 · solo el primer grupo en mayusculas', L1, pdf(ruta(L1, `${SOLO_PRIMER_GRUPO_MAYUS}.pdf`))],
    ['M3 · otro caracter en lugar del punto (pdf)', L1, pdf(ruta(L1, `${UUID_B}Xpdf`))],
    ['M3 · otro caracter en lugar del punto (imagen)', L1, imagen(ruta(L1, `${UUID_B}xpng`))],
    ['M3 · ultimo grupo de 13 caracteres', L1, pdf(ruta(L1, `${ULTIMO_GRUPO_13}.pdf`))],
  ];
  for (const [nombre, leccion, cols] of rechazos) {
    test(`rechaza (23514, tambien a service_role): ${nombre}`, async () => {
      const r = await insertar(db, leccion, cols);
      assert.equal(r.code, CHECK_VIOLATION, `entro o fallo por otra cosa: ${r.message}`);
      assert.match(r.message, /lesson_blocks_file_path_shape/);
    });
  }

  test('un UPDATE no puede mover el archivo a la carpeta de otra leccion', async () => {
    const id = (await insertar(db, L2, pdf(ruta(L2, 'd0000000-0000-4000-8000-000000000001.pdf')))).rows[0].id;
    const r = await asService(db, () =>
      attempt(db, `update public.lesson_blocks set file_path = $1 where id = $2`, [ruta(L1, `${UUID_B}.pdf`), id]),
    );
    assert.equal(r.code, CHECK_VIOLATION, r.message);
  });

  test('dos bloques no apuntan al mismo objeto (23505), ni en lecciones distintas', async () => {
    const comun = ruta(L1, 'e0000000-0000-4000-8000-000000000001.pdf');
    assert.equal((await insertar(db, L1, pdf(comun))).ok, true);
    const r = await insertar(db, L1, pdf(comun));
    assert.equal(r.code, UNIQUE_VIOLATION, r.message);
    assert.match(r.message, /lesson_blocks_file_path_key/);
  });

  test('sin archivo (null) no cuenta para el unico: muchos bloques vacios conviven', async () => {
    assert.equal((await insertar(db, L2, { type: 'pdf' })).ok, true);
    assert.equal((await insertar(db, L2, { type: 'pdf' })).ok, true);
  });
});

describe('T-120 · controles de mutacion', () => {
  const conMutacion = async (sqls) => {
    const { db } = await bootDatabase({ afterMigrations: sqls });
    await sembrar(db);
    return db;
  };

  test('sin lesson_blocks_file_path_shape, una ruta de otro curso entra', async () => {
    const db = await conMutacion([`alter table public.lesson_blocks drop constraint lesson_blocks_file_path_shape;`]);
    const r = await insertar(db, L1, pdf(ruta(L1, `${UUID_B}.pdf`, ID.courseB)));
    assert.equal(r.ok, true, `no era el CHECK lo que la cortaba: ${r.message}`);
    await db.close();
  });

  // M3: el mismo CHECK con UNA parte aflojada. Si el caso de arriba la mata, aca tiene que entrar.
  const checkCon = (uuid, punto) => [
    `alter table public.lesson_blocks drop constraint lesson_blocks_file_path_shape;`,
    `alter table public.lesson_blocks add constraint lesson_blocks_file_path_shape check (
       file_path is null or file_path ~ ('^lessons/' || course_id::text || '/' || lesson_id::text ||
       '/${uuid}${punto}' || case when type = 'pdf' then 'pdf' else '(jpg|png|webp)' end || '$'));`,
  ];
  const G = '[0-9a-f]{4}';
  const mutaciones = [
    ['primer grupo acepta mayusculas', checkCon(`[0-9a-fA-F]{8}-${G}-${G}-${G}-[0-9a-f]{12}`, '\\.'), pdf(ruta(L1, `${SOLO_PRIMER_GRUPO_MAYUS}.pdf`))],
    ['punto sin escapar', checkCon(`[0-9a-f]{8}-${G}-${G}-${G}-[0-9a-f]{12}`, '.'), pdf(ruta(L1, `${UUID_B}Xpdf`))],
    ['ultimo grupo sin tope', checkCon(`[0-9a-f]{8}-${G}-${G}-${G}-[0-9a-f]{12,}`, '\\.'), pdf(ruta(L1, `${ULTIMO_GRUPO_13}.pdf`))],
  ];
  for (const [nombre, sqls, cols] of mutaciones) {
    test(`M3 · con el CHECK mutado (${nombre}) el caso entra`, async () => {
      const db = await conMutacion(sqls);
      const r = await insertar(db, L1, cols);
      assert.equal(r.ok, true, `la mutacion no lo deja pasar: ${r.message}`);
      await db.close();
    });
  }

  test('sin lesson_blocks_file_path_key, dos bloques apuntan al mismo objeto', async () => {
    const db = await conMutacion([`drop index public.lesson_blocks_file_path_key;`]);
    const comun = ruta(L1, `${UUID_A}.pdf`);
    assert.equal((await insertar(db, L1, pdf(comun))).ok, true);
    const r = await insertar(db, L1, pdf(comun));
    assert.equal(r.ok, true, `no era el indice lo que lo cortaba: ${r.message}`);
    await db.close();
  });
});
