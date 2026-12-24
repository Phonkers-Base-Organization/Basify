![Basify banner](assets/banner.png)

# Basify

**English** · [Українська](https://github.com/Phonkers-Base-Organization/Basify/blob/main/assets/UK_README.md)

A Spicetify extension that helps you avoid music connected to russia. Basify checks the artists and distributor of each track in [Phonkersbase](https://www.phonkersbase.com/en), skips what you don't want to hear, and shows you who you are listening to.

## What it does

- **Skips tracks** by blocked artists and distributors, and removes them from the queue before they start. You can also skip artists marked "Be careful" or with an unconfirmed origin.
- **Explains skips** in popups, and merges long runs into one list.
- **Marks artists** with colors and shapes in the playing bar, the right sidebar, and track lists. The bar and the sidebar also show country flags.
- **Lights up** the playing bar and the right sidebar in the track's trust color.
- **Rates playlists** from 0 to 100%, based on your skip filters.
- **Adds countries and trust labels** to artist pages.

## Compatibility

| System  | Status                      |
| ------- | --------------------------- |
| Windows | Tested                      |
| macOS   | Tested                      |
| Linux   | Should work, not tested yet |

You need the desktop app from the [Spotify website](https://www.spotify.com/download/). Spicetify doesn't work with Spotify from the Microsoft Store or Snap.

## Installation

### 1. Install Spicetify

**Windows** — in PowerShell, not as administrator:

```powershell
iwr -useb https://raw.githubusercontent.com/spicetify/cli/main/install.ps1 | iex
```

**macOS / Linux** — in a terminal:

```bash
curl -fsSL https://raw.githubusercontent.com/spicetify/cli/main/install.sh | sh
```

Agree when the installer offers to add **Marketplace**. If something goes wrong, see the [Spicetify guide](https://spicetify.app/docs/getting-started).

### 2. Install Basify

Open Marketplace with the cart button at the top of Spotify:

![Marketplace button in Spotify](assets/screenshots/marketplace-open-marketplace.png)

Find **Basify** in the **Extensions** tab and click the download button. It will update automatically.

![Basify in Marketplace](assets/screenshots/marketplace-install-basify-en.png)

Basify and Basify UA are the same extension, so you only need one of them.

### Manual installation

1. Download [`Basify.js`](https://github.com/Phonkers-Base-Organization/Basify/blob/main/Basify.js).
2. Run `spicetify config-dir` to open the Spicetify folder, and put the file into `Extensions`:

   ```text
   %APPDATA%\spicetify (Windows) | ~/.config/spicetify (macOS / Linux)
   ├── CustomApps
   ├── Extensions
   │   └── Basify.js   ← here
   ├── Themes
   └── config-xpui.ini
   ```

3. Turn the extension on:

   ```bash
   spicetify config extensions Basify.js
   spicetify apply
   ```

To update it later, replace the file and run `spicetify apply`.

## Settings

Basify adds a button to Spotify's top bar. **Left-click** opens the settings, **right-click** opens the on/off switch.

| Section         | What you can change                                       |
| --------------- | --------------------------------------------------------- |
| Language        | English or Ukrainian                                      |
| Skipping        | Turns skipping on or off                                  |
| Skip filters    | What to skip: blocked, warning, or unknown artists        |
| Popup           | Style, duration, and how many are visible at once         |
| Playing track   | Color of the playing bar and glow of the right sidebar    |
| Artist names    | Colors, shapes, and flags                                 |
| Playlist Safety | Rating on playlist pages                                  |
| Storage         | Space for saved data, clearing it, and resetting settings |
| Diagnostics     | Shows which parts of Basify work and what is wrong if not |

## Trust labels

| Label                | Mark            | Skipped           |
| -------------------- | --------------- | ----------------- |
| Our pride            | Blue crown      | No                |
| Based                | Purple star     | No                |
| You can listen       | Green circle    | No                |
| Be careful           | Yellow triangle | If you turn it on |
| Don't listen         | Red square      | Yes, by default   |
| Blocked distributor  | Red square      | Yes, by default   |
| Origin not confirmed | Grey globe      | If you turn it on |
| No artist info       | Dark grey globe | No                |

## Troubleshooting

**Basify disappeared after a Spotify update.** Update Spicetify and apply it again:

```bash
spicetify update
spicetify backup apply
```

If that doesn't help, run `spicetify restore backup apply`. Spicetify may also need some time to support a new Spotify version, see its [FAQ](https://spicetify.app/docs/faq).

**Only a part of Basify stopped working.** Open **Diagnostics** in the settings.

**Tracks aren't skipped on another device.** Basify only skips music playing on the computer it runs on.

**Removing Basify.** Remove it in Marketplace. If you installed it manually:

```bash
spicetify config extensions Basify.js-
spicetify apply
```

## For developers

You need Node.js 20.19+ or 22.12+ and Spicetify.

```bash
npm install
npm run build
```

You don't have to copy anything: each build puts `Basify.js` into the right folder by itself.

```text
src/  ──build──▶  Basify.js  ──copy──▶  spicetify/Extensions/Basify.js
```

| System        | Folder                           |
| ------------- | -------------------------------- |
| Windows       | `%APPDATA%\spicetify\Extensions` |
| macOS / Linux | `~/.config/spicetify/Extensions` |

If your Spicetify folder is somewhere else, set its path in `SPICETIFY_CONFIG`. Before the first launch, turn the extension on as in step 3 of the manual installation. After that, `spicetify apply` loads a new build.

| Command                 | What it does                                              |
| ----------------------- | --------------------------------------------------------- |
| `npm run dev`           | Builds and copies again after every change                |
| `spicetify watch -e`    | Reloads Spotify after every new build                     |
| `npm run check:spotify` | Checks that Spotify still has everything Basify relies on |

## Help

- Questions about Basify or Phonkersbase: [Discord](https://discord.gg/gqy4Zp7wrb)
- Add or correct an artist: [report form](https://tally.so/r/wdpG7A)

Powered by [Phonkersbase](https://www.phonkersbase.com/en). Created by [I2oman](https://github.com/I2oman).
