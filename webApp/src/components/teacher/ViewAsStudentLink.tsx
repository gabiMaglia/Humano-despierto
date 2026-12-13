import { ButtonLink } from "@/components/atoms/Button";

interface Props {
  lessonId: string;
  isPublished: boolean;
}

// /leccion/[id] responde 404 a una lección sin publicar, también a su dueña (getLessonAccess):
// mejor decirlo que ofrecer un botón que lleva a una página de error.
export default function ViewAsStudentLink({ lessonId, isPublished }: Props) {
  if (!isPublished) {
    return <p className="text-sm text-suave">Publicá la lección para verla como alumna.</p>;
  }
  return (
    <ButtonLink href={`/leccion/${lessonId}`} variant="outline" size="sm" newTab>
      Ver como alumna
    </ButtonLink>
  );
}
