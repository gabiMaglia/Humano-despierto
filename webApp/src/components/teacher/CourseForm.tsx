"use client";

import { useActionState } from "react";
import { createCourseAction, updateCourseAction } from "@/app/(app)/panel/docente/actions";
import Button from "@/components/atoms/Button";
import { PanelCheckbox, PanelInput, PanelSelect, PanelTextarea } from "@/components/panel/PanelField";
import PublicAddress from "@/components/teacher/PublicAddress";
import { MODALITY_FIELDS } from "@/lib/catalog/modality";
import { DISCIPLINES } from "@/lib/taxonomy/disciplines";
import StatusMessage from "@/components/panel/StatusMessage";
import { TEACHER_ACTION_INITIAL_STATE, fieldError, formError } from "@/lib/teacher/action-state";
import type { TeacherCourseFields } from "@/lib/server/teacher";

interface Props {
  course?: TeacherCourseFields;
}

export default function CourseForm({ course }: Props) {
  const action = course ? updateCourseAction : createCourseAction;
  const [state, formAction, isPending] = useActionState(action, TEACHER_ACTION_INITIAL_STATE);

  return (
    <form action={formAction} className="tarjeta grid gap-5 p-6 md:grid-cols-2">
      {course && <input type="hidden" name="courseId" value={course.id} />}

      <div>
        <PanelInput
          label="Título"
          name="title"
          hint={course ? undefined : "La dirección del curso se arma con el título y no cambia después."}
          error={fieldError(state, "title")}
          defaultValue={course?.title}
          required
        />
        {course && <PublicAddress path={`/cursos/${course.slug}`} />}
      </div>
      <PanelInput label="Título en énfasis (opcional)" name="titleEm" error={fieldError(state, "titleEm")} defaultValue={course?.titleEm ?? ""} />
      <PanelInput label="Subtítulo" name="subtitle" error={fieldError(state, "subtitle")} defaultValue={course?.subtitle ?? ""} />
      <PanelTextarea label="Introducción" name="intro" error={fieldError(state, "intro")} defaultValue={course?.intro ?? ""} rows={3} className="md:col-span-2" />
      <PanelSelect label="Disciplina" name="discipline" error={fieldError(state, "discipline")} defaultValue={course?.discipline ?? ""} required>
        <option value="" disabled>
          Elegí una disciplina
        </option>
        {DISCIPLINES.map((d) => (
          <option key={d.key} value={d.key}>
            {d.label}
          </option>
        ))}
      </PanelSelect>
      <PanelInput label="Nivel" name="level" error={fieldError(state, "level")} defaultValue={course?.level} placeholder="Iniciación" required />
      <PanelInput
        label="Precio"
        name="price" error={fieldError(state, "price")}
        inputMode="decimal"
        defaultValue={course ? (course.priceCents / 100).toFixed(2) : ""}
        placeholder="240"
        required
        className="[&_input]:tabular-nums"
      />
      <PanelInput label="Moneda" name="currency" error={fieldError(state, "currency")} defaultValue={course?.currency ?? "ARS"} maxLength={3} required />
      <PanelInput label="Glifo lunar (opcional)" name="moonGlyph" error={fieldError(state, "moonGlyph")} defaultValue={course?.moonGlyph ?? ""} />
      <PanelInput label="Idioma (2 letras)" name="language" error={fieldError(state, "language")} defaultValue={course?.language ?? "es"} />
      <PanelTextarea
        label="Lo que va a aprender"
        hint="Un ítem por línea."
        name="learningObjectives" error={fieldError(state, "learningObjectives")}
        defaultValue={(course?.learningObjectives ?? []).join("\n")}
        rows={4}
        placeholder="Leer una tirada de tres cartas con criterio propio"
        className="md:col-span-2"
      />
      <PanelTextarea
        label="Antes de empezar: requisitos"
        hint="Un ítem por línea."
        name="prerequisites" error={fieldError(state, "prerequisites")}
        defaultValue={(course?.prerequisites ?? []).join("\n")}
        rows={3}
        placeholder="Ninguno: se empieza de cero"
        className="md:col-span-2"
      />
      <PanelTextarea label="Sobre este curso (descripción larga)" name="description" error={fieldError(state, "description")} defaultValue={course?.description ?? ""} rows={8} className="md:col-span-2" />
      <PanelInput
        label="Video de adelanto (opcional)"
        hint="El id de YouTube, no el link entero."
        name="promoVideoId" error={fieldError(state, "promoVideoId")}
        defaultValue={course?.promoVideoId ?? ""}
        placeholder="dQw4w9WgXcQ"
        className="md:col-span-2"
      />
      <PanelTextarea label="Qué incluye" hint="Un ítem por línea." name="includes" error={fieldError(state, "includes")} defaultValue={(course?.includes ?? []).join("\n")} rows={4} className="md:col-span-2" />

      <fieldset className="grid gap-2 rounded-md border border-linea p-4 md:col-span-2">
        <legend className="px-1 text-sm font-semibold text-tinta">Modalidad</legend>
        {MODALITY_FIELDS.map((f) => (
          <PanelCheckbox
            key={f.name}
            name={f.name}
            label={f.label}
            defaultChecked={course ? course.modality[f.key] : f.key === "recorded"}
          />
        ))}
        <p className="text-sm text-suave">&quot;Encuentros en vivo&quot; es informativo: la fecha y el enlace se coordinan por anuncios.</p>
      </fieldset>
      <PanelTextarea
        label="Condiciones de acceso (opcional)"
        hint="Hasta 500 caracteres. Se ven en la ficha del curso."
        name="accessTerms"
        error={fieldError(state, "accessTerms")}
        defaultValue={course?.modality.accessTerms ?? ""}
        rows={3}
        maxLength={500}
        className="md:col-span-2"
      />
      <PanelCheckbox
        name="issuesCertificate"
        label="Emite certificado al completar"
        defaultChecked={course ? course.modality.issuesCertificate : true}
        className="md:col-span-2"
      />
      {course && (
        <div className="md:col-span-2">
          <PanelCheckbox
            name="pdfDownloadEnabled"
            label="Permitir descargar los PDF de este curso"
            defaultChecked={course.pdfDownloadEnabled}
          />
          <p className="text-sm text-suave">Si está apagado, las alumnas pueden abrir los PDF pero no ven «Descargar».</p>
        </div>
      )}

      <div className="flex flex-col gap-3 md:col-span-2">
        <StatusMessage error={formError(state)} success={state.success} />
        <div>
          <Button type="submit" disabled={isPending} aria-busy={isPending}>
            {isPending ? "Guardando…" : course ? "Guardar cambios" : "Crear curso"}
          </Button>
        </div>
      </div>
    </form>
  );
}
