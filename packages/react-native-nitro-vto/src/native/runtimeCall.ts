import { scheduleOnRN, scheduleOnRuntime, type WorkletRuntime } from 'react-native-worklets';

// runOnRuntimeAsync() can't carry a Promise across runtimes, so async work in
// a worklet runtime settles a JS-side promise through scheduleOnRN instead.
export function callOnRuntime<T>(runtime: WorkletRuntime, fn: () => Promise<T> | T): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const fail = (message: string) => reject(new Error(message));
    scheduleOnRuntime(runtime, () => {
      'worklet';
      Promise.resolve()
        .then(fn)
        .then(
          (value) => scheduleOnRN(resolve, value),
          (e: unknown) => scheduleOnRN(fail, e instanceof Error ? `${e.name}: ${e.message} @ ${(e.stack ?? "").split("\n").slice(0, 4).join(" | ")}` : String(e))
        );
    });
  });
}
