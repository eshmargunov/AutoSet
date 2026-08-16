import { useCallback, useRef, useState } from 'react';

import { previewWhyExplainerExample, type WhyExplainerExample } from '../api';

export type WhyExplainerState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; example: WhyExplainerExample }
  // previewWorkoutSession found no exercise to anchor an example to (e.g. an
  // exhausted pool under very narrow equipment/preferences) — pages 2-3
  // still show their principle text, just without the example-anchor card.
  | { status: 'unavailable' };

// Backs pages 2-3 of the "Why" explainer sheet (design_handoff_algo_why_rotation)
// — separate from useHomeWorkout/useRotationExplanation because
// previewWhyExplainerExample re-runs full session selection
// (buildSessionComposition), unlike the cheap previewNextRotation the rest of
// Home already loads eagerly. Loading only starts when `load` is called (the
// sheet's onOpen, wired from HomeStateHero's "?" mark) so opening the Home
// screen never pays for this unless the sheet is actually opened. Fetches
// once per mount and caches — the underlying selection samples with
// Math.random, so re-fetching on every reopen would show a different
// "example" exercise each time, which reads as more confusing than useful
// for what's meant to be a single illustrative anchor.
export function useWhyExplainer(userId: number | undefined, deloadActive: boolean) {
  const [state, setState] = useState<WhyExplainerState>({ status: 'idle' });
  const requestedRef = useRef(false);

  const load = useCallback(() => {
    if (!userId || requestedRef.current) return;
    requestedRef.current = true;
    setState({ status: 'loading' });
    previewWhyExplainerExample(userId, deloadActive)
      .then((example) => setState(example ? { status: 'ready', example } : { status: 'unavailable' }))
      .catch(() => setState({ status: 'unavailable' }));
  }, [userId, deloadActive]);

  return { state, load };
}
