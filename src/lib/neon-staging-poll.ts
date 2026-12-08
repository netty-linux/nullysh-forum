export function pollNeonSnapshot<T>(
  path: string,
  update: (snapshot: T) => void,
  onError: (expired: boolean) => void,
) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  async function refresh() {
    try {
      if (document.visibilityState === "visible") {
        const response = await fetch(path, { signal: controller.signal, cache: "no-store" });
        if (response.status === 401) {
          if (!controller.signal.aborted) onError(true);
          return;
        }
        if (!response.ok) throw new Error("Snapshot unavailable");
        const snapshot = await response.json();
        if (!controller.signal.aborted) update(snapshot);
      }
    } catch {
      if (!controller.signal.aborted) onError(false);
    }
    if (!controller.signal.aborted) timer = setTimeout(refresh, 5000);
  }
  void refresh();
  return () => {
    controller.abort();
    clearTimeout(timer);
  };
}
