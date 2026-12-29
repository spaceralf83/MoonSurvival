import { useEffect, useRef, useState } from 'preact/hooks';
import type { StoreApi } from 'zustand/vanilla';
import { gameStore, type GameHudState } from './gameStore';

/**
 * Lightweight Preact hook subscribing to a Zustand vanilla store slice.
 * Wraps state updates in a box object so function-valued slices (e.g. actions)
 * are never accidentally invoked as Preact state-updater callbacks.
 */
export function useStore<T>(
  selector: (state: GameHudState) => T,
  store: StoreApi<GameHudState> = gameStore,
): T {
  const selectorRef = useRef(selector);
  selectorRef.current = selector;

  const [box, setBox] = useState<{ value: T }>(() => ({
    value: selectorRef.current(store.getState()),
  }));

  useEffect(() => {
    const sync = (nextState: GameHudState) => {
      const nextValue = selectorRef.current(nextState);
      setBox((prev) => (Object.is(prev.value, nextValue) ? prev : { value: nextValue }));
    };

    sync(store.getState());
    return store.subscribe(sync);
  }, [store]);

  return box.value;
}
