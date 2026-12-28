import { BanIcon, DicesIcon } from "lucide-react";
import { useGT, useMessages } from "gt-react";
import { useState, type ReactNode } from "react";
import { accessoryPicker } from "@t3tools/tasks-client/bots/botForm";
import {
  withBotAccessory,
  type BotAccessory,
  type BotAccessoryGroupId,
  type BotAppearance,
} from "@t3tools/tasks-contracts/v1";
import {
  BotAccessoryIcon,
  ConfigurableBotCharacter,
  botAppearanceCatalog,
} from "../../../../apps/web/src/components/bot-character-configurable/ConfigurableBotCharacter.tsx";
import {
  SettingsRow,
  SettingsSection,
} from "../../../../apps/web/src/components/settings/settingsLayout.tsx";
import { Button } from "../../../../apps/web/src/components/ui/button.tsx";
import { Toggle, ToggleGroup } from "../../../../apps/web/src/components/ui/toggle-group.tsx";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "../../../../apps/web/src/components/ui/tooltip.tsx";
import { cn } from "../../../../apps/web/src/lib/utils.ts";
import { type BotCharacterState } from "./botStatus.ts";

/** A bot's look: its character, the dice and its name (`children`), then the pickers. */
export function BotAppearanceSection({
  appearance,
  state,
  disabled,
  onAppearanceChange,
  children,
}: {
  readonly appearance: BotAppearance;
  readonly state: BotCharacterState;
  readonly disabled: boolean;
  readonly onAppearanceChange: (appearance: BotAppearance) => void;
  readonly children: ReactNode;
}) {
  const gt = useGT();
  const [opened, setOpened] = useState<BotAccessoryGroupId | null>(null);
  const picker = accessoryPicker(appearance, opened);
  const change = (next: ReturnType<typeof picker.wear>) => {
    setOpened(next.opened);
    onAppearanceChange(next.appearance);
  };
  return (
    <SettingsSection title={gt`Appearance`}>
      <div className="relative flex flex-col items-center gap-2 px-3 pt-6 pb-4 sm:px-4">
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                size="icon"
                variant="ghost-muted"
                className="absolute top-3 right-3"
                aria-label={gt`Randomize appearance`}
                data-track="bots.randomize_appearance"
                disabled={disabled}
                onClick={() => change(picker.randomize())}
              >
                <DicesIcon />
              </Button>
            }
          />
          <TooltipPopup side="top">{gt`Randomize appearance`}</TooltipPopup>
        </Tooltip>
        <CharacterPreview appearance={appearance} state={state} />
        <div className="w-full max-w-sm text-lg font-semibold [&_input]:text-center">
          {children}
        </div>
      </div>
      <AppearancePicker
        appearance={appearance}
        picker={picker}
        disabled={disabled}
        onGroupChange={setOpened}
        onAccessoryChange={(accessory) => change(picker.wear(accessory))}
        onAppearanceChange={onAppearanceChange}
      />
    </SettingsSection>
  );
}

/** The shape character, framed like the portrait button so switching styles does not move the row. */
function CharacterPreview({
  appearance,
  state,
}: {
  readonly appearance: BotAppearance;
  readonly state: BotCharacterState;
}) {
  return (
    <span className="flex size-30 shrink-0 items-center justify-center">
      <ConfigurableBotCharacter appearance={appearance} state={state} size={120} decorative />
    </span>
  );
}

/** A picture option, styled like the project icon picker's tiles. */
function Tile({
  label,
  track,
  selected,
  disabled,
  round = false,
  onSelect,
  children,
}: {
  readonly label: string;
  readonly track: string;
  readonly selected: boolean;
  readonly disabled: boolean;
  readonly round?: boolean;
  readonly onSelect: () => void;
  readonly children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={label}
            data-track={track}
            aria-pressed={selected}
            disabled={disabled}
            className={cn(
              "flex items-center justify-center border border-transparent outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40",
              round ? "size-8 rounded-full" : "size-12 rounded-md hover:bg-accent",
              selected && (round ? "border-foreground/64" : "border-border bg-accent"),
            )}
            onClick={onSelect}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipPopup side="top">{label}</TooltipPopup>
    </Tooltip>
  );
}

function AppearancePicker({
  appearance,
  picker,
  disabled,
  onGroupChange,
  onAccessoryChange,
  onAppearanceChange,
}: {
  readonly appearance: BotAppearance;
  readonly picker: ReturnType<typeof accessoryPicker>;
  readonly disabled: boolean;
  readonly onGroupChange: (group: BotAccessoryGroupId) => void;
  readonly onAccessoryChange: (accessory: BotAccessory) => void;
  readonly onAppearanceChange: (appearance: BotAppearance) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  return (
    <>
      <SettingsRow title={gt`Shape`}>
        <div role="group" aria-label={gt`Shape`} className="flex flex-wrap gap-1 pt-2 pb-2">
          {botAppearanceCatalog.shapes.map((shape) => (
            <Tile
              key={shape.id}
              label={m(shape.label)}
              track="bots.shape"
              selected={appearance.shape === shape.id}
              disabled={disabled}
              onSelect={() => onAppearanceChange({ ...appearance, shape: shape.id })}
            >
              <ConfigurableBotCharacter
                appearance={withBotAccessory({ ...appearance, shape: shape.id }, "none")}
                state="idle"
                size={32}
                decorative
              />
            </Tile>
          ))}
        </div>
      </SettingsRow>
      <SettingsRow title={gt`Color`}>
        <div role="group" aria-label={gt`Color`} className="flex flex-wrap gap-1.5 pt-2 pb-2">
          {botAppearanceCatalog.colors.map((color) => (
            <Tile
              key={color.id}
              label={m(color.label)}
              track="bots.color"
              round
              selected={appearance.color === color.id}
              disabled={disabled}
              onSelect={() => onAppearanceChange({ ...appearance, color: color.id })}
            >
              <span
                className="size-6 rounded-full"
                // Illustration colors from the character catalog, not theme tokens.
                style={{ background: `linear-gradient(135deg, ${color.fill}, ${color.shade})` }}
              />
            </Tile>
          ))}
        </div>
      </SettingsRow>
      <SettingsRow
        title={gt`Accessories`}
        control={
          <ToggleGroup
            aria-label={gt`Accessory group`}
            variant="segmented"
            value={[picker.group]}
            onValueChange={(value) => {
              const next = picker.tabs.find((tab) => tab.id === value[0]);
              if (next) onGroupChange(next.id);
            }}
          >
            {picker.tabs.map(({ id, holdsWorn }) => {
              const label = m(botAppearanceCatalog.accessoryGroupLabels[id]);
              return (
                <Toggle
                  key={id}
                  value={id}
                  aria-label={
                    holdsWorn ? gt`${{ group: label }}, current accessory is here` : label
                  }
                  data-track="bots.accessory_group"
                >
                  {label}
                  {holdsWorn ? (
                    <span
                      aria-hidden
                      data-accessory-here=""
                      className="-ml-1 size-1.5 rounded-full bg-current"
                    />
                  ) : null}
                </Toggle>
              );
            })}
          </ToggleGroup>
        }
      >
        <div role="group" aria-label={gt`Accessories`} className="flex flex-wrap gap-1 pt-2 pb-2">
          {picker.accessories.map((accessory) => (
            <Tile
              key={accessory}
              label={m(botAppearanceCatalog.accessoryLabels[accessory])}
              track="bots.accessory"
              selected={picker.worn === accessory}
              disabled={disabled}
              onSelect={() => onAccessoryChange(accessory)}
            >
              {accessory === "none" ? (
                <BanIcon className="size-6 text-muted-foreground" />
              ) : (
                <BotAccessoryIcon accessory={accessory} size={36} />
              )}
            </Tile>
          ))}
        </div>
      </SettingsRow>
    </>
  );
}
