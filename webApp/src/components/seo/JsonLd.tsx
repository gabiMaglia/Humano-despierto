import { serializeJsonLd } from "@/lib/seo/jsonld";

type Node = { "@context"?: string } & Record<string, unknown>;

/** Un nodo, o varios en un `@graph`. El nonce lo pasa la página (`getCspNonce`): el HTML no puede ser estático. */
export default function JsonLd({ data, nonce }: { data: Node | readonly Node[]; nonce?: string | null }) {
  const payload = Array.isArray(data)
    ? { "@context": "https://schema.org", "@graph": (data as readonly Node[]).map(({ "@context": _ctx, ...rest }) => rest) }
    : data;
  return <script type="application/ld+json" nonce={nonce ?? undefined} dangerouslySetInnerHTML={{ __html: serializeJsonLd(payload) }} />;
}
