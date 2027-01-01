# Appearance and themes

In **Settings → Appearance** choose light, dark or system mode and a theme for each. Mobile keeps separate themes and font settings. Android 12+ can use wallpaper colors with **Material You**.

- Enable **Render math** for LaTeX in replies and Markdown previews. Escape literal dollar signs with `\$`.
- Set **Panel animations** to zero for instant transitions.

## New Year theme

On web and desktop, turn on a winter scene from the **New Year theme** card above the sidebar's bottom buttons, or from the themes in **Settings → Appearance**. Pick **Dusk**, a cabin by a frozen lake, or **Night Train**, a train passing through a snowy forest. Each has a light and a dark version that follows your light, dark, or system mode.

The scene covers a new thread in full and fades behind an open chat. On a new thread it stands still after a minute without mouse or keys, and moves again as soon as you touch either. It also stops moving when the window is in the background or your system asks for reduced motion. While it is on, it covers your own theme, which comes back when you turn it off or pick another theme. Closing the card hides it for good on that device. The setting stays in **Settings → Appearance**.

## Custom themes

On web and desktop, choose **Create theme** in **Settings → Appearance** to edit a palette, import an Up.computer or VS Code theme, or export your theme as JSON. An imported VS Code theme also colors code with its syntax colors.

On mobile, choose **Add theme** in **Settings → Appearance** to create a theme, or to add an Up.computer or VS Code theme from a file or copied JSON. It stays on that device. Custom CSS and syntax colors do not apply on mobile.

### Custom CSS

Open **Custom CSS** in the theme editor for styling beyond palette colors. Custom CSS is saved with the theme and included in exports.

- Use `.dark` or `:root:not(.dark)` to target one appearance.
- Target `data-slot` and other `data-` attributes (such as `[data-chat-header]` or `[data-slot="button"]`) rather than class names, which change between releases.
- External resource loading (`@import`, `image-set()`, and non-`data:`/`#id` `url()`) is blocked for security. Use a [background image](#background-image) for full-size images.
- **Recovery**: If custom CSS hides something you need, run `up theme set t3-chat` (the Berry theme) on the server or press `Cmd+Option+A` / `Ctrl+Alt+A` to switch themes.

Ask a Full access agent to publish an environment theme or arrange sidebar rows. Change rows afterward under **Appearance** or **Thread rows** on mobile.

## Environment themes

Environment themes come from the server serving your web app or the desktop app's local environment (or local [background service](./background-service.md) when the built-in local environment is off). Hosted `app.up.computer` and remote connections do not apply them.

Select a published theme in **Settings → Appearance** to track server updates, or **Duplicate** it for an independent editable copy.

Manage the server default from the CLI:

```bash
up theme set nightfall   # Set default and switch connected/reconnecting clients once
up theme clear           # Remove the default without changing current client themes
up theme show            # List the default and all published themes
```

### Publish a theme

Save an exported theme JSON into `~/.upcomputer/userdata/themes/` on the server (or `themes/` under your custom state directory). The filename sets the theme ID (e.g. `nightfall.json` → `up theme set nightfall`). Avoid reserved IDs (`system`, `light`, `dark`, or built-in theme IDs).

You can also use a minimal palette format—Up.computer generates the remaining tokens:

```json
{
  "name": "Nightfall",
  "appearance": "dark",
  "canvas": "#1a1b26",
  "accent": "#7aa2f7",
  "colors": {
    "terminalSelection": "#292e42",
    "error": "#f7768e"
  }
}
```

Include an optional `css` string for [custom CSS](#custom-css). Write updates atomically (temp file + rename) so clients never read a partial file.

### Background image

Place a JPEG, PNG, or WebP file (up to 16 MB) next to a published theme file with the same base name (e.g. `nightfall.jpg` beside `nightfall.json`), or ask an agent to set one. Reference it in the theme's CSS:

```css
[data-workspace-area="conversation"] {
  background: var(--theme-background-image) center / cover no-repeat;
}
```

Delete the image file to remove it.
