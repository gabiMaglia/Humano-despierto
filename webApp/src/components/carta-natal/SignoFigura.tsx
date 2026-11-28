import Image from "next/image";
import { CREDITO_FIGURAS, SIGN_IMAGES } from "@/lib/astro/imagenes";
import type { SignId } from "@/lib/astro/zodiac";
import { cn } from "@/lib/utils/cn";

type Props = { signo: SignId; tamano: "ficha" | "posicion"; className?: string };

// La tinta del WebP es oscura sobre transparente: dentro de `.cosmico` se invierte para leerse sobre noche.
export default function SignoFigura({ signo, tamano, className }: Props) {
  const { src, width, height, alt } = SIGN_IMAGES[signo];
  const grande = tamano === "ficha";
  return (
    <figure className={cn("m-0 flex flex-col items-start gap-2 md:items-center", className)}>
      <Image
        src={src}
        alt={alt}
        width={width}
        height={height}
        sizes={grande ? "(min-width: 768px) 320px, 70vw" : "(min-width: 768px) 200px, 45vw"}
        fetchPriority={grande ? "high" : "auto"}
        className={cn("h-auto w-auto [.cosmico_&]:invert", grande ? "max-h-52 max-w-full md:max-h-72" : "max-h-28 max-w-full md:max-h-36")}
      />
      {grande && <figcaption className="max-w-[32ch] text-xs text-suave md:text-center">{CREDITO_FIGURAS}</figcaption>}
    </figure>
  );
}
