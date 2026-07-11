import { useEffect, useState } from 'react';
import { Image, type ImageSourcePropType } from 'react-native';

type Props = {
  frames: ImageSourcePropType[];
  className?: string;
  intervalMs?: number;
};

/** Cycles through 1-2 exercise frames (start/end position) to sketch the movement. */
export function ExerciseAnimatedImage({ frames, className, intervalMs = 700 }: Props) {
  const [frameIndex, setFrameIndex] = useState(0);

  useEffect(() => {
    setFrameIndex(0);
    if (frames.length < 2) return;
    const interval = setInterval(() => {
      setFrameIndex((i) => (i + 1) % frames.length);
    }, intervalMs);
    return () => clearInterval(interval);
  }, [frames, intervalMs]);

  return <Image source={frames[frameIndex]} className={className} resizeMode="contain" />;
}
