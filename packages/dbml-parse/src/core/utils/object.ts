// Helpers for plain objects keyed by user-written names (setting names, metadata keys).
// A plain lookup like `obj[name]` finds inherited members for names such as `constructor` or `__proto__`,
// and a plain assignment `obj['__proto__'] = v` changes the object's prototype instead of storing the key.
// Internal maps grouping by such names are created with `Object.create(null)`; registries are read with `getOwnedProp`,
// and objects that end up in the output are written with `setOwnedProp`, so they keep `Object.prototype`.

// The value stored under `key` on `record` itself, ignoring anything inherited from its prototype
export function getOwnedProp<R extends object> (record: R, key: string): R[keyof R] | undefined {
  return Object.prototype.hasOwnProperty.call(record, key) ? record[key as keyof R] : undefined;
}

// Store `value` under `key` as an ordinary own property, even when `key` is `__proto__`
export function setOwnedProp<T> (record: Record<string, T>, key: string, value: T): void {
  Object.defineProperty(record, key, {
    value, enumerable: true, writable: true, configurable: true,
  });
}
