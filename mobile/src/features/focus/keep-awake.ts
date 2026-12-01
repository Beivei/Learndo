// Serialize native activation/deactivation so a late activation cannot survive screen exit.
export interface AwakePort { activate(tag: string): Promise<void>; deactivate(tag: string): Promise<void> }
export function createAwakeController(port: AwakePort, tag: string, onError: () => void) {
  let queue: Promise<unknown> = Promise.resolve();
  return {
    set(enabled: boolean) {
      const next = queue.then(() => enabled ? port.activate(tag) : port.deactivate(tag));
      queue = next.catch(() => { onError(); });
      return queue;
    },
  };
}
