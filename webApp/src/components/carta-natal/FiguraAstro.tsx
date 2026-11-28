import Image from "next/image";
import type { Figura } from "@/lib/astro/imagenes";
import { cn } from "@/lib/utils/cn";

type Props = { figura: Figura; tamano: "ficha" | "posicion"; credito?: string; className?: string };

// La tinta del WebP es oscura sobre transparente: dentro de `.cosmico` se invierte para leerse sobre noche.
// Las figuras altas (los planetas de Beham) se muestran más altas para igualar el peso de las apaisadas.
export default function FiguraAstro({ figura, tamano, credito, className }: Props) {
  const { src, width, height, alt, alta } = figura;
  const grande = tamano === "ficha";
  const tope = grande ? (alta ? "max-h-60 md:max-h-80" : "max-h-52 md:max-h-72") : alta ? "max-h-36 md:max-h-44" : "max-h-28 md:max-h-36";
  return (
    <figure className={cn("m-0 flex flex-col items-start gap-2 md:items-center", className)}>
      <Image
        src={src}
        alt={alt}
        width={width}
        height={height}
        sizes={grande ? "(min-width: 768px) 320px, 70vw" : "(min-width: 768px) 200px, 45vw"}
        fetchPriority={grande ? "high" : "auto"}
        className={cn("h-auto w-auto max-w-full [.cosmico_&]:invert", tope)}
      />
      {credito && <figcaption className="max-w-[32ch] text-xs text-suave md:text-center">{credito}</figcaption>}
    </figure>
  );
}
