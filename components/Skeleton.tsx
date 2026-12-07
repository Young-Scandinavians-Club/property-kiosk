import { useEffect, useRef } from 'react';
import { Animated, View } from 'react-native';

type Dimension = number | 'auto' | `${number}%`;

type SkeletonProps = {
  width?: Dimension;
  height?: Dimension;
  borderRadius?: number;
};

export function Skeleton({ width = '100%', height = 16, borderRadius = 6 }: SkeletonProps) {
  // Lazy ref init to create the Animated.Value exactly once, per React's own
  // documented pattern: https://react.dev/reference/react/useRef#avoiding-recreating-the-ref-contents
  const opacityRef = useRef<Animated.Value | null>(null);
  if (opacityRef.current === null) {
    opacityRef.current = new Animated.Value(0.4);
  }
  // eslint-disable-next-line react-hooks/refs -- reading back the value we just lazily set is safe
  const opacity = opacityRef.current;

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.7,
          duration: 600,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0.4,
          duration: 600,
          useNativeDriver: true,
        }),
      ])
    );
    animation.start();
    return () => animation.stop();
  }, [opacity]);

  return (
    <Animated.View
      style={{
        width,
        height,
        borderRadius,
        backgroundColor: '#e4e4e7',
        opacity,
      }}
    />
  );
}

export function SkeletonBlock({ lines = 4 }: { lines?: number }) {
  return (
    <View className="gap-3">
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} height={14} width={i === lines - 1 && lines > 1 ? '75%' : '100%'} />
      ))}
    </View>
  );
}

export function RulesInfoSkeleton() {
  return (
    <View className="flex-1 flex-row gap-6">
      {/* Navigation panel */}
      <View className="mb-4 w-72 flex-shrink-0 gap-4 rounded-3xl bg-white p-5">
        <Skeleton height={20} width="70%" />
        {Array.from({ length: 6 }).map((_, i) => (
          <View key={i} className="flex-row items-center gap-3">
            <Skeleton height={40} width={40} borderRadius={12} />
            <View className="flex-1">
              <Skeleton height={14} width={i % 2 ? '60%' : '80%'} />
            </View>
          </View>
        ))}
      </View>
      {/* Detail */}
      <View className="flex-1 gap-6" style={{ minWidth: 0, maxWidth: 860 }}>
        <View className="flex-row items-center gap-5">
          <Skeleton height={64} width={64} borderRadius={16} />
          <View className="flex-1 gap-2">
            <Skeleton height={12} width="25%" />
            <Skeleton height={28} width="45%" />
          </View>
        </View>
        {Array.from({ length: 2 }).map((_, i) => (
          <View key={i} className="gap-4 rounded-3xl bg-white p-7">
            <Skeleton height={20} width="40%" />
            <SkeletonBlock lines={4} />
          </View>
        ))}
      </View>
    </View>
  );
}
