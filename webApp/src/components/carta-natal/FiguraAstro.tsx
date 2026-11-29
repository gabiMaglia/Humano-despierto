import Image from "next/image";
import type { Figura } from "@/lib/astro/imagenes";
import { cn } from "@/lib/utils/cn";

type Props = { figura: Figura; tamano: "ficha" | "posicion"; className?: string };

// La imagen es la lámina entera dentro del marco de Cranach (T-114, T-115): se muestra entera, nunca recortada. La tinta del WebP es
// oscura sobre transparente: dentro de `.cosmico` se invierte. El ancho tope depende de la proporción: las verticales
// (planetas, Neptuno y Plutón, Cáncer, Centauro...) son más angostas que las apaisadas; ancho y alto fijos evitan el salto.
export default function FiguraAstro({ figura, tamano, className }: Props) {
  const { src, width, height, alt, alta, numeral, credito } = figura;
  const grande = tamano === "ficha";
  // Los numerales tienen altura fija (no tope): así los doce muestran la misma letra.
  const tope = numeral
    ? "h-20 md:h-28"
    : grande
      ? alta ? "w-full max-w-[260px] md:max-w-[316px]" : "w-full max-w-[342px] md:max-w-[430px]"
      : alta ? "w-full max-w-[110px] md:max-w-[130px]" : "w-full max-w-[150px] md:max-w-[170px]";
  return (
    <figure className={cn("m-0 flex flex-col items-start gap-2 md:items-center", className)}>
      <Image
        src={src}
        alt={alt}
        width={width}
        height={height}
        sizes={numeral ? "(min-width: 768px) 260px, 60vw" : grande ? "(min-width: 768px) 430px, 342px" : "(min-width: 768px) 170px, 150px"}
        fetchPriority={grande ? "high" : "auto"}
        className={cn("[.cosmico_&]:invert", numeral ? "w-auto max-w-full" : "h-auto", tope)}
      />
      {grande && <figcaption className="max-w-[32ch] text-xs text-suave md:text-center">{credito}</figcaption>}
    </figure>
  );
}
