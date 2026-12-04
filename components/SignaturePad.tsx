import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, Text, View } from 'react-native';
import type { LayoutChangeEvent } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { extendStroke, finishStroke, startStroke } from '@/lib/strokes';

export interface SignaturePadValue {
  /** SVG path data, one entry per pen-down → pen-up stroke. */
  strokes: string[];
  width: number;
  height: number;
}

interface Props {
  height?: number;
  onChange: (value: SignaturePadValue) => void;
  /** Lets a parent ScrollView stop scrolling while the person is drawing. */
  onDrawingChange?: (drawing: boolean) => void;
}

/** Finger/stylus signature box that captures vector strokes. */
export function SignaturePad({ height = 180, onChange, onDrawingChange }: Props) {
  const [width, setWidth] = useState(0);
  const [strokes, setStrokes] = useState<string[]>([]);
  const [current, setCurrent] = useState<string | null>(null);

  // PanResponder callbacks are created once, so they read live values from refs.
  const strokesRef = useRef<string[]>([]);
  const currentRef = useRef<string | null>(null);
  const startRef = useRef({ x: 0, y: 0 });
  const sizeRef = useRef({ width: 0, height });
  useEffect(() => {
    sizeRef.current = { width, height };
  }, [width, height]);

  const emit = useCallback(
    (next: string[]) => {
      strokesRef.current = next;
      setStrokes(next);
      onChange({ strokes: next, width: sizeRef.current.width, height: sizeRef.current.height });
    },
    [onChange]
  );

  // The handlers only read refs when a gesture fires (never during render), but
  // the react-hooks/refs rule can't see through PanResponder.create.
  const panResponder = useMemo(
    () =>
      // eslint-disable-next-line react-hooks/refs
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        // Never let a parent ScrollView steal the gesture mid-stroke.
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (evt) => {
          const { locationX, locationY } = evt.nativeEvent;
          startRef.current = { x: locationX, y: locationY };
          currentRef.current = startStroke(locationX, locationY);
          setCurrent(currentRef.current);
          onDrawingChange?.(true);
        },
        onPanResponderMove: (_evt, g) => {
          if (currentRef.current === null) return;
          const { width: w, height: h } = sizeRef.current;
          const x = Math.min(Math.max(startRef.current.x + g.dx, 0), w);
          const y = Math.min(Math.max(startRef.current.y + g.dy, 0), h);
          currentRef.current = extendStroke(currentRef.current, x, y);
          setCurrent(currentRef.current);
        },
        onPanResponderRelease: () => {
          if (currentRef.current !== null) {
            emit([...strokesRef.current, finishStroke(currentRef.current)]);
          }
          currentRef.current = null;
          setCurrent(null);
          onDrawingChange?.(false);
        },
        onPanResponderTerminate: () => {
          currentRef.current = null;
          setCurrent(null);
          onDrawingChange?.(false);
        },
      }),
    [emit, onDrawingChange]
  );

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  const clear = () => {
    currentRef.current = null;
    setCurrent(null);
    emit([]);
  };

  return (
    <View>
      <View
        accessibilityLabel="Signature box. Sign here with your finger."
        onLayout={onLayout}
        {...panResponder.panHandlers}
        style={{ height }}
        className="overflow-hidden rounded-xl border-2 border-dashed border-zinc-300 bg-white">
        {/* Pointer events off so the wrapper stays the touch target (stable x/y). */}
        <Svg width="100%" height={height} pointerEvents="none">
          {strokes.map((d, i) => (
            <Path
              key={i}
              d={d}
              stroke="#18181b"
              strokeWidth={2.5}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
          {current ? (
            <Path
              d={current}
              stroke="#18181b"
              strokeWidth={2.5}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}
        </Svg>
        {strokes.length === 0 && !current ? (
          <View
            pointerEvents="none"
            className="absolute inset-0 items-center justify-center"
            accessibilityElementsHidden>
            <Text className="text-base text-zinc-300">Sign here</Text>
          </View>
        ) : null}
      </View>
      <Pressable onPress={clear} hitSlop={10} className="mt-2 self-end py-1">
        <Text className="text-sm font-bold text-zinc-500">Clear signature</Text>
      </Pressable>
    </View>
  );
}
