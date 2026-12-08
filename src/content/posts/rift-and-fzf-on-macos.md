---
title: "A Linux-style tiling setup on macOS with Rift, kitty and fzf"
date: 2026-12-08
description: "Moving from AeroSpace to Rift, and replacing every popup picker on macOS with fzf inside kitty."
tags: ["macos", "rift", "fzf", "kitty", "sketchybar"]
---

**TLDR**: [Dotfiles On Github](https://github.com/joshzcold/dotfiles) — the interesting parts are
[rift/config.toml](https://github.com/joshzcold/dotfiles/blob/master/.config/rift/config.toml),
[kitty-pick](https://github.com/joshzcold/dotfiles/blob/master/.config/usr-scripts/kitty-pick) and
[app-launcher.sh](https://github.com/joshzcold/dotfiles/blob/master/.config/usr-scripts/app-launcher.sh).

I come from dwm on Linux, so on macOS I want the same things: tiling windows, numbered workspaces,
a dmenu style launcher and a plain bar at the bottom. For a while that was AeroSpace and sketchybar,
but switching workspaces took long enough that I noticed it every time.

This post covers what I measured, why I moved to [Rift](https://github.com/acsandmann/rift),
and how I replaced every popup picker with fzf running inside kitty.

## Measure first

Every `aerospace` command took around **140ms**, even with two windows open.
About half of that was just the CLI starting up, the other half was the server answering.
A workspace switch was **0.3 - 0.6s**.

```sh
time aerospace list-workspaces --focused
```

My sketchybar plugin made it worse: each of the 10 workspace items ran its own
`aerospace list-windows` on every switch, and the server answers those one at a time.
Batching them into one query helped a little, but the floor was still AeroSpace itself.

## Why Rift

Rift is a tiling window manager for macOS written in Rust. The parts that matter here:

* Each app gets its own thread with a timeout, so one slow app can't stall every other window.
* Queries come from state Rift already holds, and clients can subscribe to events instead of polling.
* It uses private SkyLight APIs where it can, and does **not** need SIP disabled.

Same tests on Rift:

| | AeroSpace | Rift |
|---|---|---|
| CLI query | ~0.14s | ~0.075s |
| workspace switch | 0.3 - 0.6s | ~0.16s |

## Rift config highlights

**dwm style master stack**

```toml
[settings.layout]
mode = "master_stack"

[settings.layout.master_stack]
master_ratio = 0.55
master_count = 1
master_side = "left"
new_window_placement = "master"
```

with the dwm keys for it

```toml
"Meta + Shift + Enter" = "promote_to_master"
"Meta + H" = { adjust_master_ratio = -0.05 }
"Meta + L" = { adjust_master_ratio = 0.05 }
"Meta + Tab" = "switch_to_last_workspace"
```

**Stay on the workspace when its last window closes**

On macOS, closing the last window activates some other app, and the window manager follows it
to another workspace. With AeroSpace I had a script that polled and jumped back.
Rift has a setting for it:

```toml
auto_switch_workspace_on_activation = false
```

**Push events to sketchybar instead of polling**

```toml
run_on_start = [
  "/opt/homebrew/bin/rift-cli subscribe cli --event workspace_changed --command /opt/homebrew/bin/sketchybar --args --trigger --args rift_changed",
  "/opt/homebrew/bin/rift-cli subscribe cli --event windows_changed --command /opt/homebrew/bin/sketchybar --args --trigger --args rift_changed",
]
```

One hidden sketchybar item listens for `rift_changed` and redraws every workspace tag
from a single query.

```sh
rift-cli query workspaces | jq -r '.[] | "\(.name) \(.window_count) \(.is_active)"'
```

## kitty as the launcher

Starting any new GUI process on my Mac has a noticeable delay. A fresh kitty for every
terminal and the `choose` popup for every picker both paid it.

The fix is to keep one kitty running and ask it for new windows:

```toml
"Meta + Enter" = { exec = ["/Applications/kitty.app/Contents/MacOS/kitty", "--single-instance"] }
```

```conf
# kitty.conf: keep the one instance alive so new windows open instantly
macos_quit_when_last_window_closed no
```

## kitty-pick: a drop-in for choose / dmenu

[kitty-pick](https://github.com/joshzcold/dotfiles/blob/master/.config/usr-scripts/kitty-pick)
reads a list on stdin, shows fzf in a new window of the running kitty, waits for it to close,
and prints the selection. Rift floats any window with that title.

```sh
"$kitty" --single-instance --wait-for-single-instance-window-close --title kitty-picker \
	/usr/bin/env LANG=en_US.UTF-8 /bin/sh -c '
		dir=$1 size=$2; shift 2
		[ -n "$size" ] && kitten @ set-font-size "$size" >/dev/null 2>&1
		fzf "$@" <"$dir/in" >"$dir/out"' sh "$tmp" "$size" "${fzf_args[@]}"
```

```toml
{ app_id = "net.kovidgoyal.kitty", title_substring = "kitty-picker", floating = true,
  position = { x = 0.5, y = 0.4 }, size = { w = 640, h = 400 } },
```

**Give focus back**

The snippet picker pastes into whatever app you were in, so kitty-pick remembers the focused
window through Rift and focuses it again after the picker closes.

```sh
prev=$(rift-cli query windows | jq -c 'first(.[] | select(.is_focused)) | .id')
# ... run the picker ...
rift-cli execute window focus --window-id "$prev"
```

## App launcher with icons

`Meta + d` opens fzf over every `.app`. Building the list takes ~0.4s, so it reads a cached
list and refreshes it in the background while you type.

The highlighted app's icon shows in a preview pane using kitty's image protocol.
Plenty of apps (most of Apple's) don't ship an `.icns` file anymore, so
[app-icons.js](https://github.com/joshzcold/dotfiles/blob/master/.config/usr-scripts/app-icons.js)
asks AppKit to draw each icon and caches it as a PNG.

```js
ObjC.import('AppKit');
const icon = $.NSWorkspace.sharedWorkspace.iconForFile(path);
// draw into a 256x256 bitmap, then write it as PNG
```

```sh
fzf --delimiter=$'\t' --with-nth=1 --accept-nth=2 \
	--preview="kitten icat --clear --transfer-mode=memory --unicode-placeholder --stdin=no \
		--place=\"\${FZF_PREVIEW_COLUMNS}x\${FZF_PREVIEW_LINES}@0x0\" \"\$ICON_DIR\"/{1}.png" \
	--preview-window='right,22,border-left'
```

One gotcha: `<40(hidden)` in `--preview-window` checks the width of the **preview pane**,
not the terminal. With a 22 column pane it was always hidden.

## Emoji picker

The emoji list comes from [emojibase](https://emojibase.dev/) so every emoji has a readable
name and search tags. Each line is `emoji<TAB>name<TAB>tags` with the tags dimmed, and
fzf only returns the first field.

```sh
kitty-pick -p emoji -s 20 -- \
	--ansi --delimiter=$'\t' --accept-nth=1 --no-hscroll < emoji.tsv
```

`--no-hscroll` matters: without it fzf scrolls long lines to show the match and the emoji
slides off the left edge.

I also dropped emoji newer than the system font supports, by checking
`Apple Color Emoji`'s `coveredCharacterSet` instead of guessing.

**Paste gave me `??`**

`pbcopy` and `pbpaste` turn emoji into `?` when there is no UTF-8 locale, and apps started
from the Dock or a window manager don't get one.

```sh
env -i /usr/bin/pbpaste                    # ??
env -i LANG=en_US.UTF-8 /usr/bin/pbpaste   # 😀
```

## Keyboard: Ctrl for apps, Cmd for the window manager

Karabiner maps Ctrl+letter to Cmd+letter outside terminals, so copy and paste work like Linux.
On my external keyboard, Cmd+letters that aren't a Rift binding do nothing, so Cmd only means
"window manager".

```json
{
  "from": { "key_code": "v", "modifiers": { "mandatory": ["command"] } },
  "to": [{ "key_code": "vk_none" }],
  "conditions": [{ "type": "device_if", "identifiers": [{ "vendor_id": 12625, "product_id": 16386 }] }]
}
```

## Bonus: shell startup

New terminals still felt slow, and it turned out each `$(...)` in my `.zshrc` cost about 0.15s.
Caching `starship init` and `dircolors`, reading files with `$(<file)` instead of `$(cat file)`,
and fixing a `compinit` check that never matched took startup from **1.3 - 2.2s** to **~0.5s**.

```zsh
# source a command's output from a cache, regenerate when the dependency is newer
_zcache() {
  local f="$HOME/.cache/zsh/$1.zsh" dep=$2; shift 2
  if [[ ! -s $f || ( -n $dep && $dep -nt $f ) ]]; then
    mkdir -p "${f:h}" && "$@" >| "$f"
  fi
  source "$f"
}
_zcache starship /opt/homebrew/bin/starship starship init zsh --print-full-init
```

Find timing gaps line by line with:

```sh
PS4='+%D{%s.%6.} %N:%i> ' zsh -i -x -c exit 2>&1 >/dev/null | less
```

Careful, that trace prints the expanded value of every variable, secrets included.
