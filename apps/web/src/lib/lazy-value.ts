// Registry-wide values (every entry normalized, best lists, contributors) cost about a second of CPU to build, and a
// Worker builds a module's top-level values inside the request that first imports it. On Workers Free a request
// gets 10 ms of CPU, so a value built at module load stops every cold request on any route, including the ones that
// never read it. These wrappers keep the exported binding and its type, and build the value on its first read.
//
// The wrapper is a Proxy whose target has the value's shape (an array or a plain object), so Array.isArray, iteration,
// spreading, JSON.stringify and Object.keys see the built value; array methods run on the built array itself.

function lazyProxy<T extends object>(shape: T, build: () => T): T {
  let built: T | undefined;
  const value = (): T => (built ??= build());
  return new Proxy(shape, {
    get(_shape, key) {
      const target = value();
      const result: unknown = Reflect.get(target, key);
      // Inherited methods (Array.prototype.filter, values, ...) run on the built value, not through this proxy.
      if (typeof result === "function" && !Object.prototype.hasOwnProperty.call(target, key)) {
        return (result as (...args: unknown[]) => unknown).bind(target);
      }
      return result;
    },
    set: (_shape, key, next) => Reflect.set(value(), key, next),
    has: (_shape, key) => Reflect.has(value(), key),
    ownKeys: () => Reflect.ownKeys(value()),
    getOwnPropertyDescriptor: (_shape, key) => Reflect.getOwnPropertyDescriptor(value(), key),
    defineProperty: (_shape, key, descriptor) => Reflect.defineProperty(value(), key, descriptor),
    deleteProperty: (_shape, key) => Reflect.deleteProperty(value(), key),
    getPrototypeOf: () => Reflect.getPrototypeOf(value()),
  });
}

/** Give an object a property that is built on its first read, and kept from then on. */
export function lazyProperty<T extends object, K extends keyof T>(
  target: T,
  key: K,
  build: () => T[K],
): T {
  const define = (attributes: PropertyDescriptor) =>
    Object.defineProperty(target, key, { configurable: true, enumerable: true, ...attributes });
  return define({
    get() {
      const value = build();
      define({ value, writable: true });
      return value;
    },
  });
}

/** An array built on its first read instead of when its module loads. */
export function lazyArray<T>(build: () => T[]): T[] {
  return lazyProxy<T[]>([], build);
}

/** A plain object built on its first read instead of when its module loads. */
export function lazyObject<T extends object>(build: () => T): T {
  return lazyProxy<T>({} as T, build);
}
