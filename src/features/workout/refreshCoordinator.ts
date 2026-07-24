// Framework-free (no React/React Native imports) so it's testable with a
// plain jest unit test, same convention as this folder's other pure-logic
// modules (e.g. restDuration.ts, deload.ts) — see refreshCoordinator.test.ts.
// Extracted out of useHomeWorkout.ts, which wires this up to
// expo-router's useFocusEffect and React Native's AppState.

// Structurally matches RN's AppState (addEventListener('change', listener)
// returning a subscription with .remove()) without importing 'react-native',
// so tests can pass a fake implementation instead of the real native module.
export type AppStateLike = {
  addEventListener: (
    type: 'change',
    listener: (state: string) => void,
  ) => { remove: () => void };
};

export type RefreshCoordinatorOptions = {
  // Called on the 0→1 and 1→0 transitions of "at least one refresh() is in
  // flight" — not on every individual call — so two overlapping refreshes
  // (e.g. a focus-triggered one and an AppState-triggered one landing close
  // together) report one continuous refreshing state instead of flickering
  // true/false/true. Both call sites (a navigation focus with no visible
  // transition, and the app silently resuming from the background) can now
  // fire a refresh with nothing else on screen indicating a fetch is
  // happening, so callers need this to drive their own loading UI.
  onRefreshingChange?: (isRefreshing: boolean) => void;
};

export type RefreshCoordinator = {
  // Runs `fetch` and, if still the most recently started call once it
  // resolves, applies its result via `apply`. An older, slower-resolving
  // call is dropped instead of clobbering a fresher one — needed because
  // this can now be triggered from two independent sources (navigation
  // focus and the app returning to the foreground) that may both be in
  // flight around the same time.
  refresh: () => Promise<void>;
  // Subscribes to `appState`'s 'change' event and calls refresh() whenever
  // the app becomes 'active'. Returns an unsubscribe function.
  subscribeAppState: (appState: AppStateLike) => () => void;
};

export function createRefreshCoordinator<T>(
  fetch: () => Promise<T>,
  apply: (data: T) => void,
  options: RefreshCoordinatorOptions = {},
): RefreshCoordinator {
  let requestId = 0;
  let inFlightCount = 0;

  async function refresh(): Promise<void> {
    const id = ++requestId;
    inFlightCount++;
    if (inFlightCount === 1) options.onRefreshingChange?.(true);
    try {
      const data = await fetch();
      if (id !== requestId) return;
      apply(data);
    } finally {
      inFlightCount--;
      if (inFlightCount === 0) options.onRefreshingChange?.(false);
    }
  }

  function subscribeAppState(appState: AppStateLike): () => void {
    const subscription = appState.addEventListener('change', (nextState) => {
      if (nextState === 'active') refresh();
    });
    return () => subscription.remove();
  }

  return { refresh, subscribeAppState };
}
