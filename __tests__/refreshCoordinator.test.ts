// Unit tests for src/features/workout/refreshCoordinator.ts — the
// out-of-order-response guard and AppState wiring extracted out of
// useHomeWorkout.ts (see that hook for how expo-router's useFocusEffect and
// React Native's AppState are attached to this).

import { createRefreshCoordinator } from '../src/features/workout/refreshCoordinator';
import type { AppStateLike } from '../src/features/workout/refreshCoordinator';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

// Minimal but realistic fake of RN's AppState: addEventListener('change', cb)
// registers a listener, the returned subscription's remove() deregisters it,
// and emit(state) only reaches still-registered listeners — same contract a
// real event emitter has, so the coordinator can't cheat by, say, holding a
// stale reference to the listener rather than actually respecting removal.
function createFakeAppState() {
  let listener: ((state: string) => void) | null = null;
  const addEventListener = jest.fn((_type: 'change', cb: (state: string) => void) => {
    listener = cb;
    return { remove: jest.fn(() => { listener = null; }) };
  });
  return {
    addEventListener,
    emit: (state: string) => listener?.(state),
    isSubscribed: () => listener !== null,
  } satisfies AppStateLike & { emit: (state: string) => void; isSubscribed: () => boolean };
}

const flushMicrotasks = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('createRefreshCoordinator — request dedup', () => {
  test('applies each sequential refresh() in the normal case', async () => {
    let counter = 0;
    const applied: number[] = [];
    const coordinator = createRefreshCoordinator(
      async () => ++counter,
      (data) => applied.push(data),
    );

    await coordinator.refresh();
    await coordinator.refresh();

    expect(applied).toEqual([1, 2]);
  });

  test('drops an older refresh() that resolves after a newer one — the newer response wins', async () => {
    const older = deferred<string>();
    const newer = deferred<string>();
    const fetches = [older.promise, newer.promise];
    let callIndex = 0;
    const applied: string[] = [];
    const coordinator = createRefreshCoordinator(
      () => fetches[callIndex++],
      (data) => applied.push(data),
    );

    const olderCall = coordinator.refresh();
    const newerCall = coordinator.refresh();

    // Resolve out of start order: the newer call's fetch finishes first
    // (e.g. it hit a warm cache), then the older, slower call straggles in —
    // this is exactly the shape of a focus-triggered refresh racing an
    // AppState-triggered one around app foreground/background.
    newer.resolve('fresh data');
    await newerCall;
    older.resolve('stale data');
    await olderCall;

    expect(applied).toEqual(['fresh data']);
  });

  test('a refresh() started after an earlier one already applied is not affected by it', async () => {
    let counter = 0;
    const applied: number[] = [];
    const coordinator = createRefreshCoordinator(
      async () => ++counter,
      (data) => applied.push(data),
    );

    await coordinator.refresh();
    await coordinator.refresh();
    await coordinator.refresh();

    expect(applied).toEqual([1, 2, 3]);
  });
});

describe('createRefreshCoordinator — AppState subscribe/unsubscribe', () => {
  test('subscribeAppState registers exactly one "change" listener', () => {
    const appState = createFakeAppState();
    const coordinator = createRefreshCoordinator(async () => null, () => {});

    coordinator.subscribeAppState(appState);

    expect(appState.addEventListener).toHaveBeenCalledTimes(1);
    expect(appState.addEventListener).toHaveBeenCalledWith('change', expect.any(Function));
    expect(appState.isSubscribed()).toBe(true);
  });

  test('emitting "active" triggers a refresh', async () => {
    const appState = createFakeAppState();
    const applied: number[] = [];
    let counter = 0;
    const coordinator = createRefreshCoordinator(
      async () => ++counter,
      (data) => applied.push(data),
    );

    coordinator.subscribeAppState(appState);
    appState.emit('active');
    await flushMicrotasks();

    expect(applied).toEqual([1]);
  });

  test('emitting a non-"active" state does not trigger a refresh', async () => {
    const appState = createFakeAppState();
    const applied: number[] = [];
    const coordinator = createRefreshCoordinator(
      async () => 1,
      (data) => applied.push(data),
    );

    coordinator.subscribeAppState(appState);
    appState.emit('background');
    appState.emit('inactive');
    await flushMicrotasks();

    expect(applied).toEqual([]);
  });

  test('unsubscribing removes the listener, and a later "active" emit no longer refreshes', async () => {
    const appState = createFakeAppState();
    const applied: number[] = [];
    let counter = 0;
    const coordinator = createRefreshCoordinator(
      async () => ++counter,
      (data) => applied.push(data),
    );

    const unsubscribe = coordinator.subscribeAppState(appState);
    unsubscribe();

    expect(appState.isSubscribed()).toBe(false);

    appState.emit('active');
    await flushMicrotasks();

    expect(applied).toEqual([]);
  });
});

describe('createRefreshCoordinator — focus refresh coexists with an active AppState subscription', () => {
  test('direct refresh() calls (the focus-effect path) keep applying data normally while subscribed', async () => {
    const appState = createFakeAppState();
    const applied: number[] = [];
    let counter = 0;
    const coordinator = createRefreshCoordinator(
      async () => ++counter,
      (data) => applied.push(data),
    );

    coordinator.subscribeAppState(appState);

    // Simulates useFocusEffect firing on navigation focus — unrelated to,
    // and unimpeded by, the AppState subscription registered above.
    await coordinator.refresh();
    expect(applied).toEqual([1]);

    // Simulates the app returning to the foreground.
    appState.emit('active');
    await flushMicrotasks();
    expect(applied).toEqual([1, 2]);

    // Focus fires again afterwards and still works normally.
    await coordinator.refresh();
    expect(applied).toEqual([1, 2, 3]);
  });

  test('a focus refresh() and an AppState-triggered refresh racing each other still resolve to a single, latest result', async () => {
    const appState = createFakeAppState();
    const fromFocus = deferred<string>();
    const fromAppState = deferred<string>();
    const fetches = [fromFocus.promise, fromAppState.promise];
    let callIndex = 0;
    const applied: string[] = [];
    const coordinator = createRefreshCoordinator(
      () => fetches[callIndex++],
      (data) => applied.push(data),
    );

    coordinator.subscribeAppState(appState);

    const focusCall = coordinator.refresh();
    appState.emit('active'); // starts the second, superseding fetch

    // The AppState-triggered fetch (the more recent request) resolves
    // first; the focus-triggered one straggles in after.
    fromAppState.resolve('from app resuming');
    await flushMicrotasks();
    fromFocus.resolve('from focus, now stale');
    await focusCall;
    await flushMicrotasks();

    expect(applied).toEqual(['from app resuming']);
  });
});

describe('createRefreshCoordinator — onRefreshingChange', () => {
  test('reports true when a refresh starts and false once it settles', async () => {
    const events: boolean[] = [];
    const coordinator = createRefreshCoordinator(
      async () => 1,
      () => {},
      { onRefreshingChange: (isRefreshing) => events.push(isRefreshing) },
    );

    await coordinator.refresh();

    expect(events).toEqual([true, false]);
  });

  test('reports false once settled even when the response is stale and dropped', async () => {
    const events: boolean[] = [];
    let counter = 0;
    const coordinator = createRefreshCoordinator(
      async () => ++counter,
      () => {},
      { onRefreshingChange: (isRefreshing) => events.push(isRefreshing) },
    );

    await coordinator.refresh();
    await coordinator.refresh();

    // One true/false pair per call — dropping a superseded response still
    // has to report the refreshing state ending, or a UI driven by this
    // would get stuck showing a spinner forever whenever a request gets
    // superseded.
    expect(events).toEqual([true, false, true, false]);
  });

  test('two overlapping refreshes report a single continuous refreshing state, not a flicker', async () => {
    const first = deferred<number>();
    const second = deferred<number>();
    const fetches = [first.promise, second.promise];
    let callIndex = 0;
    const events: boolean[] = [];
    const coordinator = createRefreshCoordinator(
      () => fetches[callIndex++],
      () => {},
      { onRefreshingChange: (isRefreshing) => events.push(isRefreshing) },
    );

    const call1 = coordinator.refresh(); // 0 in-flight -> 1: reports true
    const call2 = coordinator.refresh(); // 1 in-flight -> 2: no event

    expect(events).toEqual([true]);

    first.resolve(1); // 2 in-flight -> 1: no event, still refreshing
    await call1;
    expect(events).toEqual([true]);

    second.resolve(2); // 1 in-flight -> 0: reports false
    await call2;
    expect(events).toEqual([true, false]);
  });

  test('AppState-triggered refreshes report the same refreshing state as direct refresh() calls', async () => {
    const appState = createFakeAppState();
    const events: boolean[] = [];
    const coordinator = createRefreshCoordinator(
      async () => 1,
      () => {},
      { onRefreshingChange: (isRefreshing) => events.push(isRefreshing) },
    );

    coordinator.subscribeAppState(appState);
    appState.emit('active');
    await flushMicrotasks();

    expect(events).toEqual([true, false]);
  });
});
