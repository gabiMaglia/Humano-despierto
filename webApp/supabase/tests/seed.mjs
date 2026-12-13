export const ID = {
  student:   '10000000-0000-4000-8000-000000000001',
  otro:      '10000000-0000-4000-8000-000000000002',
  teacherA:  '20000000-0000-4000-8000-00000000000a',
  teacherB:  '20000000-0000-4000-8000-00000000000b',
  admin:     '30000000-0000-4000-8000-000000000001',
  courseA:   '40000000-0000-4000-8000-00000000000a',
  courseB:   '40000000-0000-4000-8000-00000000000b',
  courseDraft: '40000000-0000-4000-8000-00000000000d',
  moduleA:   '50000000-0000-4000-8000-00000000000a',
  lessonA:   '60000000-0000-4000-8000-00000000000a',
  lessonPreviewB: '60000000-0000-4000-8000-00000000000b',
  resourceA: '70000000-0000-4000-8000-00000000000a',
  chapterA:  '80000000-0000-4000-8000-00000000000a',
  chapterPreview: '80000000-0000-4000-8000-00000000000b',
  postA:      '90000000-0000-4000-8000-00000000000a',
  postDraftB: '90000000-0000-4000-8000-00000000000b',
  questionA:  'b1000000-0000-4000-8000-00000000000a',
  answerA:    'b2000000-0000-4000-8000-00000000000a',
  blockVideoA:       'c1000000-0000-4000-8000-00000000000a',
  blockVideoPreview: 'c1000000-0000-4000-8000-00000000000b',
};

/** Valores centinela: si aparecen en una respuesta de cliente, hubo fuga. */
export const SECRET = {
  driveFileId: 'DRIVEFILEIDSECRETO',
  url: 'https://drive.google.com/file/d/DRIVEFILEIDSECRETO/view',
  videoId: 'dQw4w9WgXcQ',
};

/**
 * Se siembra como owner (equivale a un Server Action con service_role).
 * El alumno queda inscripto en courseA y NO en courseB: courseB es el blanco
 * del intento de auto-inscripcion.
 */
export async function seed(db) {
  // T-119/T-121 · con `lesson_blocks`, cada leccion con video tiene su bloque video. Desde 0086 la base lo
  // crea sola al poner `video_id`; para que el bloque tenga el id fijo de los tests, la leccion nace sin
  // video y lo recibe despues de su bloque (el mismo orden que usa la app).
  const { rows } = await db.query(`select to_regclass('public.lesson_blocks') is not null as hay`);
  const conBloques = rows[0].hay;
  const videoA = conBloques ? `null, 0, false, false` : `'dQw4w9WgXcQ', 3138, false, true`;
  const videoB = conBloques ? `null, 0, true, false` : `'aQw4w9WgXcQ', 900, true, true`;
  const bloquesVideo = conBloques
    ? `
    insert into public.lesson_blocks (id, course_id, lesson_id, position, type) values
      ('${ID.blockVideoA}',       '${ID.courseA}', '${ID.lessonA}',        1, 'video'),
      ('${ID.blockVideoPreview}', '${ID.courseA}', '${ID.lessonPreviewB}', 1, 'video');
    update public.lessons set video_id = 'dQw4w9WgXcQ', duration_seconds = 3138, is_published = true where id = '${ID.lessonA}';
    update public.lessons set video_id = 'aQw4w9WgXcQ', duration_seconds = 900,  is_published = true where id = '${ID.lessonPreviewB}';`
    : '';
  await db.exec(`
    insert into auth.users (id, email) values
      ('${ID.student}',  'alumna@humano.test'),
      ('${ID.otro}',     'otra@humano.test'),
      ('${ID.teacherA}', 'sol@humano.test'),
      ('${ID.teacherB}', 'luna@humano.test'),
      ('${ID.admin}',    'admin@humano.test');

    update public.profiles set role = 'teacher', full_name = 'Sol Mayor',  slug = 'sol-mayor'  where id = '${ID.teacherA}';
    update public.profiles set role = 'teacher', full_name = 'Luna Nueva', slug = 'luna-nueva' where id = '${ID.teacherB}';
    update public.profiles set role = 'admin',   full_name = 'Admin'                            where id = '${ID.admin}';
    update public.profiles set full_name = 'Alumna' where id = '${ID.student}';

    insert into public.courses (id, slug, title, discipline, level, price_cents, teacher_id, status, published_at) values
      ('${ID.courseA}', 'tarot-iniciacion',  'Tarot · Iniciacion',  'tarot',      'iniciacion', 24000, '${ID.teacherA}', 'published', now()),
      ('${ID.courseB}', 'astrologia-natal',  'Astrologia natal',    'astrologia', 'intermedio', 31000, '${ID.teacherB}', 'published', now()),
      ('${ID.courseDraft}', 'herbolaria-borrador', 'Herbolaria',    'magia',      'iniciacion', 18000, '${ID.teacherB}', 'draft',     null);

    insert into public.course_modules (id, course_id, position, title) values
      ('${ID.moduleA}', '${ID.courseA}', 1, 'Los arcanos mayores');

    insert into public.lessons (id, course_id, module_id, position, title, video_id, duration_seconds, is_preview, is_published) values
      ('${ID.lessonA}',        '${ID.courseA}', '${ID.moduleA}', 1, 'El Loco',   ${videoA}),
      ('${ID.lessonPreviewB}', '${ID.courseA}', '${ID.moduleA}', 2, 'La Suma Sacerdotisa', ${videoB});
${bloquesVideo}

    insert into public.lesson_resources (id, course_id, lesson_id, position, type, name, drive_file_id, url, size_label) values
      ('${ID.resourceA}', '${ID.courseA}', '${ID.lessonA}', 1, 'pdf', 'Cuaderno de trabajo',
       '${SECRET.driveFileId}', '${SECRET.url}', '2.4 MB');

    insert into public.lesson_chapters (id, course_id, lesson_id, position, start_seconds, label) values
      ('${ID.chapterA}',       '${ID.courseA}', '${ID.lessonA}',        1, 0,  'Apertura del arcano'),
      ('${ID.chapterPreview}', '${ID.courseA}', '${ID.lessonPreviewB}', 1, 12, 'Que vas a ver');

    -- T-043: el default de status pasa a 'requested'. Sin el valor explicito la alumna de
    -- todos los tests perderia el acceso a courseA en silencio.
    insert into public.enrollments (user_id, course_id, status, granted_by) values
      ('${ID.student}', '${ID.courseA}', 'active', '${ID.admin}');

    -- T-028 · una resena de la alumna inscripta. Sin ella el barrido de localizadores sobre
    -- course_reviews correria contra CERO filas y pasaria trivialmente -- el mismo modo de
    -- fallo vacuo que el proyecto ya arrastro dos veces.
    insert into public.course_reviews (course_id, user_id, rating, body) values
      ('${ID.courseA}', '${ID.student}', 5, 'Volveria a hacerlo con los ojos cerrados.');

    insert into public.diario_posts (id, teacher_id, slug, title, excerpt, body, status, published_at) values
      ('${ID.postA}', '${ID.teacherA}', 'sobre-los-eclipses', 'Sobre los eclipses que no se pueden esquivar',
       'Notas de campo despues del eclipse en Tauro.',
       'Hay transitos que pasan rozando y hay otros que parten la corteza.', 'published', now());
    insert into public.diario_posts (id, teacher_id, slug, title, body, status, published_at) values
      ('${ID.postDraftB}', '${ID.teacherB}', 'borrador-de-luna', 'Borrador sin publicar',
       'Todavia lo estoy escribiendo.', 'draft', null);

    -- T-030 · una pregunta y una respuesta de la docente en courseA. Se siembran como owner: el
    -- trigger de alcance completa lesson_id/course_id y marca la respuesta como de docente desde
    -- author_id.
    insert into public.lesson_questions (id, lesson_id, course_id, author_id, title, body) values
      ('${ID.questionA}', '${ID.lessonA}', '${ID.courseA}', '${ID.student}',
       'Sobre el Loco invertido', 'En el minuto 12 no entiendo por que no es un mal augurio.');
    insert into public.lesson_answers (id, question_id, author_id, body) values
      ('${ID.answerA}', '${ID.questionA}', '${ID.teacherA}',
       'Porque el Loco invertido habla de una pausa, no de una caida.');
  `);

}
