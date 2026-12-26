#!/usr/bin/env bash
# The desktop app as its user meets it, on a screen of its own: the window
# comes, a press on its switch opens the door the page talks to, a link of the
# page is taken by the app that runs, and the window can go without the garden.
#
#   garden/tests/desktop.sh <budlum-garden> [directory for pictures]
set -euo pipefail
app="$(realpath "$1")"
pictures="${2:-}"
[ -z "$pictures" ] || pictures="$(realpath "$pictures")"
if [ -z "${GARDEN_DESKTOP_INSIDE:-}" ]; then
  home="$(mktemp -d)"
  export HOME="$home" XDG_DATA_HOME="$home/data" XDG_CONFIG_HOME="$home/config" XDG_CACHE_HOME="$home/cache" XDG_RUNTIME_DIR="$home/run"
  mkdir -p "$XDG_DATA_HOME" "$XDG_CONFIG_HOME" "$XDG_CACHE_HOME" "$XDG_RUNTIME_DIR"
  chmod 700 "$XDG_RUNTIME_DIR"
  export GARDEN_DESKTOP_INSIDE=1 LIBGL_ALWAYS_SOFTWARE=1 WEBKIT_DISABLE_DMABUF_RENDERER=1 LANG=C.UTF-8
  exec xvfb-run -a -s '-screen 0 1280x800x24' dbus-run-session -- "$0" "$app" ${pictures:+"$pictures"}
fi

hello() { curl -sf -m 3 -H 'Origin: https://budlum.com' http://127.0.0.1:47613/v1/hello; }
wait_for() { for _ in $(seq "$1"); do if eval "$2" > /dev/null 2>&1; then return 0; fi; sleep 1; done; echo "waited for: $2" >&2; return 1; }
shot() { [ -z "$pictures" ] || import -window root "$pictures/$1.png"; }
window() { xdotool search --onlyvisible --name '^Garden$' | head -1; }

# Without a keeper of secrets nothing opens: that is a rule of the app.
eval "$(printf 'garden' | gnome-keyring-daemon --unlock --components=secrets 2> /dev/null | sed 's/^/export /')"
if hello; then echo 'something has the door already' >&2; exit 1; fi

"$app" &
pid=$!
trap 'kill "$pid" 2> /dev/null || true' EXIT
wait_for 60 'test -n "$(window)"'
sleep 4
shot closed
if hello; then echo 'the door is open before anybody pressed' >&2; exit 1; fi

# The switch is in the middle of the ninth row of cubes.
eval "$(xdotool getwindowgeometry --shell "$(window)")"
xdotool mousemove $((X + 180)) $((Y + 178)) click 1
wait_for 90 hello
hello
echo
sleep 3
shot open

# The cross takes the window, and the garden stays.
xdotool mousemove $((X + 340)) $((Y + 20)) click 1
wait_for 20 'test -z "$(window)"'
hello > /dev/null
kill -0 "$pid"
# Started again it is the same app, and its window is back.
timeout 30 "$app"
wait_for 20 'test -n "$(window)"'
sleep 3
shot again

# Off: the door closes, and the app ends with its window.
eval "$(xdotool getwindowgeometry --shell "$(window)")"
xdotool mousemove $((X + 180)) $((Y + 178)) click 1
wait_for 30 '! hello'
xdotool mousemove $((X + 340)) $((Y + 20)) click 1
wait_for 20 '! kill -0 "$pid"'
echo 'the desktop app opens, stays and closes'
