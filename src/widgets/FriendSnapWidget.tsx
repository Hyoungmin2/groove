import { Image, Spacer, Text, VStack, ZStack } from "@expo/ui/swift-ui";
import {
  aspectRatio,
  background,
  clipped,
  containerBackground,
  cornerRadius,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  padding,
  resizable,
  widgetURL,
} from "@expo/ui/swift-ui/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";

// Locket-style home-screen widget: the latest snap from anyone you follow.
//
// This function is serialized and run by the widget extension in its own
// JS runtime — it can't use hooks, app state, network or any helper defined
// outside it. Everything it shows comes in through props, which the app
// writes via src/lib/widget.ts (`FriendSnapWidget.updateSnapshot(...)`).

export type FriendSnapProps = {
  /** file:// path inside the shared App Group dir (expo-widgets `widgetsDirectory`). */
  imagePath?: string;
  username?: string;
  habit?: string;
  /** ms since epoch — rendered as a live "5 min" by SwiftUI. */
  postedAt?: number;
};

const FriendSnapWidget = (props: FriendSnapProps, env: WidgetEnvironment) => {
  "widget";

  if (!props.imagePath) {
    return (
      <VStack
        spacing={6}
        modifiers={[containerBackground("#111110", "widget"), widgetURL("groove://")]}
      >
        <Text modifiers={[font({ size: 28 })]}>📸</Text>
        <Text
          modifiers={[
            font({ size: 13, weight: "semibold" }),
            foregroundStyle("#FFFFFF"),
            lineLimit(2),
          ]}
        >
          No snaps from friends yet
        </Text>
      </VStack>
    );
  }

  const small = env.widgetFamily === "systemSmall";

  return (
    <ZStack
      alignment="bottomLeading"
      modifiers={[containerBackground("#111110", "widget"), widgetURL("groove://")]}
    >
      <Image
        uiImage={props.imagePath}
        modifiers={[
          resizable(),
          aspectRatio({ contentMode: "fill" }),
          frame({ maxWidth: 10000, maxHeight: 10000 }),
          clipped(),
        ]}
      />
      <VStack alignment="leading" spacing={2} modifiers={[padding({ all: small ? 8 : 12 })]}>
        <Spacer />
        <VStack
          alignment="leading"
          spacing={1}
          modifiers={[
            padding({ horizontal: 9, vertical: 6 }),
            background("#EFF621"),
            cornerRadius(12),
          ]}
        >
          <Text
            modifiers={[
              font({ size: small ? 12 : 14, weight: "bold" }),
              foregroundStyle("#2A2B04"),
              lineLimit(1),
            ]}
          >
            {props.username ?? ""}
            {props.habit ? ` · ${props.habit}` : ""}
          </Text>
          {props.postedAt ? (
            <Text
              date={new Date(props.postedAt)}
              dateStyle="relative"
              modifiers={[font({ size: 10 }), foregroundStyle("#2A2B04"), lineLimit(1)]}
            />
          ) : null}
        </VStack>
      </VStack>
    </ZStack>
  );
};

export default createWidget<FriendSnapProps>("FriendSnapV2", FriendSnapWidget);
