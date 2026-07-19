import { Image, type ImageSource } from 'expo-image';
import { useEffect, useState } from 'react';

type Props = {
  frames: ImageSource[];
  className?: string;
  intervalMs?: number;
};

/** Cycles through 1-2 exercise frames (start/end position) to sketch the movement. */
export function ExerciseAnimatedImage({ frames, className, intervalMs = 700 }: Props) {
  const [frameIndex, setFrameIndex] = useState(0);

  useEffect(() => {
    if (frames.length < 2) return;
    const interval = setInterval(() => {
      setFrameIndex((i) => i + 1);
    }, intervalMs);
    return () => clearInterval(interval);
  }, [frames, intervalMs]);

  // Modulo applied at display time (rather than resetting frameIndex to 0 in
  // the effect above) so a stale index from a previous, differently-sized
  // frames array is still always in range.
  // cachePolicy="memory-disk" matters for the remote (priority-1) frames served
  // from R2 — they're fetched once and reused across app launches instead of
  // re-downloading; it's a no-op for locally bundled frames.
  return (
    <Image
      source={frames[frameIndex % frames.length]}
      className={className}
      contentFit="contain"
      cachePolicy="memory-disk"
    />
  );
}
