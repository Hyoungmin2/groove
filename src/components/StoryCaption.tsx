import { useRef, useState } from "react";
import {
  PanResponder,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { C, F } from "../ui/theme";

// Instagram-story-style text on a snap. The text renders as the Figma "Tag"
// on the camera screen ("did yoga": translucent pill, light text) and is
// stored on habit_logs as caption + caption_x/caption_y — the CENTER of the
// tag as a 0..1 fraction of the square photo, so it lands in the same spot
// on every screen size.

export const DEFAULT_CAPTION_POS = { x: 0.5, y: 0.86 };

export function CaptionTag({ text, scale = 1 }: { text: string; scale?: number }) {
  return (
    <View
      style={[
        styles.tag,
        { paddingHorizontal: 12 * scale, paddingVertical: 8 * scale, borderRadius: 16 * scale },
      ]}
    >
      <Text style={[styles.tagText, { fontSize: 16 * scale, lineHeight: 20 * scale }]}>{text}</Text>
    </View>
  );
}

function useSize() {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const onLayout = (e: LayoutChangeEvent) =>
    setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height });
  return [size, onLayout] as const;
}

// Read-only: drop inside a photo container (position: relative) to show a
// saved caption. `boxWidth` is the rendered photo width; the tag scales with
// it so a caption on a small thumbnail stays proportional.
export function PlacedCaption({
  text,
  x,
  y,
  boxWidth,
  boxHeight,
}: {
  text: string | null | undefined;
  x?: number | null;
  y?: number | null;
  boxWidth: number;
  boxHeight?: number;
}) {
  const [tag, onLayout] = useSize();
  if (!text || !boxWidth) return null;
  const h = boxHeight ?? boxWidth;
  const scale = Math.min(1, Math.max(0.45, boxWidth / 370));
  const cx = (x ?? DEFAULT_CAPTION_POS.x) * boxWidth;
  const cy = (y ?? DEFAULT_CAPTION_POS.y) * h;
  return (
    <View
      pointerEvents="none"
      onLayout={onLayout}
      style={{
        position: "absolute",
        left: cx - tag.w / 2,
        top: cy - tag.h / 2,
        maxWidth: boxWidth - 16,
        opacity: tag.w ? 1 : 0, // avoid a one-frame jump before measuring
      }}
    >
      <CaptionTag text={text} scale={scale} />
    </View>
  );
}

// Camera: drag the tag around the photo; a tap (no real movement) re-opens
// the editor.
export function DraggableCaption({
  text,
  pos,
  box,
  onMove,
  onTap,
  style,
}: {
  text: string;
  pos: { x: number; y: number };
  box: number; // square photo side in px
  onMove: (pos: { x: number; y: number }) => void;
  onTap: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const [tag, onLayout] = useSize();
  const latest = useRef({ pos, box, tag, onMove, onTap });
  latest.current = { pos, box, tag, onMove, onTap };
  const start = useRef(pos);

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        start.current = latest.current.pos;
      },
      onPanResponderMove: (_e, g) => {
        const { box: b, tag: t, onMove: move } = latest.current;
        if (!b) return;
        // keep the whole tag inside the photo
        const minX = t.w / 2 / b;
        const minY = t.h / 2 / b;
        const x = Math.min(1 - minX, Math.max(minX, start.current.x + g.dx / b));
        const y = Math.min(1 - minY, Math.max(minY, start.current.y + g.dy / b));
        move({ x, y });
      },
      onPanResponderRelease: (_e, g) => {
        if (Math.abs(g.dx) < 4 && Math.abs(g.dy) < 4) latest.current.onTap();
      },
    })
  ).current;

  return (
    <View
      {...responder.panHandlers}
      onLayout={onLayout}
      hitSlop={10}
      style={[
        {
          position: "absolute",
          left: pos.x * box - tag.w / 2,
          top: pos.y * box - tag.h / 2,
          maxWidth: box - 24,
          opacity: tag.w ? 1 : 0,
        },
        style,
      ]}
    >
      <CaptionTag text={text} />
    </View>
  );
}

const styles = StyleSheet.create({
  tag: { backgroundColor: "rgba(57,55,53,0.45)", alignSelf: "flex-start" },
  tagText: { fontFamily: F.body, color: C.textOnNeutral, textAlign: "center" },
});
