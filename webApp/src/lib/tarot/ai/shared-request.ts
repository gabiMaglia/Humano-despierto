// T-108 · Un pedido por clave compartido entre los montajes que lo esperan. Cuando se va el último
// suscriptor se aborta; el aborto se difiere porque StrictMode desmonta y vuelve a montar enseguida,
// y ese segundo montaje tiene que reusar el pedido en vuelo en lugar de encontrarlo cancelado.
export type SharedEntry<T> = { promise: Promise<T>; controller: AbortController; users: number };
export type Shared<T> = { promise: Promise<T>; release: () => void };

const nextTick = (fn: () => void) => void setTimeout(fn, 0);

export function sharedRequest<T>(
  map: Map<string, SharedEntry<T>>,
  key: string,
  start: (signal: AbortSignal) => Promise<T>,
  defer: (fn: () => void) => void = nextTick,
): Shared<T> {
  let entry = map.get(key);
  if (!entry) {
    const controller = new AbortController();
    const created: SharedEntry<T> = { controller, users: 0, promise: Promise.resolve(undefined as T) };
    created.promise = start(controller.signal).finally(() => {
      if (map.get(key) === created) map.delete(key);
    });
    map.set(key, created);
    entry = created;
  }
  const mine = entry;
  mine.users++;
  let released = false;
  return {
    promise: mine.promise,
    release: () => {
      if (released) return;
      released = true;
      mine.users--;
      defer(() => {
        if (mine.users > 0) return;
        mine.controller.abort();
        if (map.get(key) === mine) map.delete(key);
      });
    },
  };
}
