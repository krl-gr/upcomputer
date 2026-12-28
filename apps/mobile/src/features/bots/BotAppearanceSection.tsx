import { accessoryPicker } from "@t3tools/tasks-client/bots/botForm";
import {
  withBotAccessory,
  type BotAccessoryGroupId,
  type BotAppearance,
} from "@t3tools/tasks-contracts/v1";
import { useGT, useMessages } from "gt-react-native";
import { useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Stop } from "react-native-svg";

import { UpIcon } from "../../components/up-icons/UpIcon";
import { AppText as Text } from "../../components/ui/AppText";
import { ListSection } from "../../components/ui/ListSection";
import { SegmentedControl } from "../../components/ui/SegmentedControl";
import { cn } from "../../lib/cn";
import { BotAccessoryIcon } from "./character/BotAccessoryIcon";
import { BotCharacter } from "./character/BotCharacter";
import {
  BOT_ACCESSORY_GROUP_LABELS,
  BOT_ACCESSORY_LABELS,
  BOT_COLOR_LABELS,
  BOT_SHAPE_LABELS,
} from "./character/appearanceLabels";
import { botColors, botShapes } from "./character/catalog";

/** A bot's look, as on the desktop: its character, the dice and its name, then the pickers. */
export function BotAppearanceSection(props: {
  readonly id: string;
  readonly appearance: BotAppearance;
  readonly disabled: boolean;
  readonly onAppearanceChange: (appearance: BotAppearance) => void;
  /** The name field. */
  readonly children: ReactNode;
}) {
  const gt = useGT();
  const m = useMessages();
  const { appearance, onAppearanceChange } = props;
  const [opened, setOpened] = useState<BotAccessoryGroupId | null>(null);
  const picker = accessoryPicker(appearance, opened);
  const change = (next: ReturnType<typeof picker.wear>) => {
    setOpened(next.opened);
    onAppearanceChange(next.appearance);
  };
  return (
    <ListSection title={gt`Appearance`}>
      <View className="items-center gap-2 px-4 pt-6 pb-4">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt`Randomize appearance`}
          disabled={props.disabled}
          hitSlop={8}
          onPress={() => change(picker.randomize())}
          className="absolute top-3 right-3 size-11 items-center justify-center rounded-full active:bg-subtle disabled:opacity-40"
        >
          <UpIcon name="dice-roll" size={24} tintColorClassName="accent-icon-muted" />
        </Pressable>
        <BotCharacter id={props.id} appearance={appearance} size={100} />
        {props.children}
      </View>
      <PickerRow title={gt`Shape`}>
        {botShapes.map((shape) => (
          <Tile
            key={shape.id}
            label={m(BOT_SHAPE_LABELS[shape.id])}
            selected={appearance.shape === shape.id}
            disabled={props.disabled}
            onSelect={() => onAppearanceChange({ ...appearance, shape: shape.id })}
          >
            <BotCharacter
              id={props.id}
              appearance={withBotAccessory({ ...appearance, shape: shape.id }, "none")}
              size={27}
            />
          </Tile>
        ))}
      </PickerRow>
      <PickerRow title={gt`Color`}>
        {botColors.map((color) => (
          <Tile
            key={color.id}
            label={m(BOT_COLOR_LABELS[color.id])}
            round
            selected={appearance.color === color.id}
            disabled={props.disabled}
            onSelect={() => onAppearanceChange({ ...appearance, color: color.id })}
          >
            <ColorDot id={color.id} fill={color.fill} shade={color.shade} />
          </Tile>
        ))}
      </PickerRow>
      <PickerRow
        title={gt`Accessories`}
        tabs={
          <SegmentedControl
            variant="card"
            size="compact"
            role="tab"
            options={picker.tabs.map(({ id, holdsWorn }) => {
              const label = m(BOT_ACCESSORY_GROUP_LABELS[id]);
              return holdsWorn
                ? {
                    value: id,
                    label,
                    dot: true,
                    accessibilityLabel: gt`${{ group: label }}, current accessory is here`,
                  }
                : { value: id, label };
            })}
            selected={picker.group}
            onSelect={setOpened}
          />
        }
      >
        {picker.accessories.map((accessory) => (
          <Tile
            key={accessory}
            label={m(BOT_ACCESSORY_LABELS[accessory])}
            selected={picker.worn === accessory}
            disabled={props.disabled}
            onSelect={() => change(picker.wear(accessory))}
          >
            {accessory === "none" ? (
              <UpIcon name="no-entry" size={28} tintColorClassName="accent-icon-muted" />
            ) : (
              <BotAccessoryIcon accessory={accessory} size={36} />
            )}
          </Tile>
        ))}
      </PickerRow>
    </ListSection>
  );
}

function PickerRow(props: {
  readonly title: string;
  readonly tabs?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <View className="gap-2 border-t border-border-subtle px-4 pt-3 pb-3">
      <Text className="text-base font-t3-medium text-foreground">{props.title}</Text>
      {props.tabs}
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={props.title}
        className="flex-row flex-wrap gap-1"
      >
        {props.children}
      </View>
    </View>
  );
}

/** A picture option, as the desktop's tiles: square for shapes and accessories, round for colors. */
function Tile(props: {
  readonly label: string;
  readonly selected: boolean;
  readonly disabled: boolean;
  readonly round?: boolean;
  readonly onSelect: () => void;
  readonly children: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={props.label}
      accessibilityState={{ checked: props.selected, disabled: props.disabled }}
      disabled={props.disabled}
      onPress={props.onSelect}
      className={cn(
        "items-center justify-center border active:opacity-60 disabled:opacity-40",
        props.round ? "size-11 rounded-full" : "size-12 rounded-xl",
        props.selected
          ? props.round
            ? "border-foreground-muted"
            : "border-border bg-subtle"
          : "border-transparent",
      )}
    >
      {props.children}
    </Pressable>
  );
}

function ColorDot(props: { readonly id: string; readonly fill: string; readonly shade: string }) {
  const gradient = `bot-color-${props.id}`;
  return (
    <Svg width={32} height={32} viewBox="0 0 32 32">
      <Defs>
        <LinearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={props.fill} />
          <Stop offset="1" stopColor={props.shade} />
        </LinearGradient>
      </Defs>
      <Circle cx={16} cy={16} r={16} fill={`url(#${gradient})`} />
    </Svg>
  );
}
