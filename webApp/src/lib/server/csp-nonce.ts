import "server-only";
import { headers } from "next/headers";

/** El nonce de la CSP de este pedido (lo escribe src/proxy.ts). Fuera de un pedido (tests) no hay: undefined. */
export async function getCspNonce(): Promise<string | undefined> {
  try {
    return (await headers()).get("x-nonce") ?? undefined;
  } catch {
    return undefined;
  }
}
