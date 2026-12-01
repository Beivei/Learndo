export interface LocalStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

// Each repository owns a queue; reads/writes for its collection cannot overtake.
export function createSerialQueue() {
  let queue: Promise<unknown> = Promise.resolve();
  return function serial<T>(action: () => Promise<T>) {
    const result = queue.then(action);
    queue = result.catch(() => undefined);
    return result;
  };
}
