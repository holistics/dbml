// Prototype-safe access for objects keyed by user-written names
// `getOwnedProp` skips inherited keys like `constructor`
// `setOwnedProp` bypasses the `__proto__` setter via defineProperty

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
