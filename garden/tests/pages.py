#!/usr/bin/env python3
"""Two who do not know each other, on the land of the testnet, with all that is
between them: the app on each of their devices, the open network between those,
and the page each of them has open in a browser.

    npm run build
    sudo env "PATH=$PATH" python3 garden/tests/pages.py garden/ffi/target/release/garden-dev garden/ffi/target/release/garden-public

What the apps do is tried in land.py, and what the page does beside a stand-in
for the app. Neither of those sees what one page says and another one reads:
that is here. Each of them begins on their own lot, one looks the other up by
their address, they see each other, write, and call with a picture. One makes a
character of her own, and he sees who she is now. She goes to the end of the
land, and her lot is empty; she leaves, and her character lives on it. He blocks
her, and she is not there any more, comes through to him no more, and does not
ring. It needs Chrome, the built page, and root for the namespaces of the two
homes.
"""

import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading

import far
from far import SERVED, internet, told
from land import begin
from phones import PHONES, until

HERE = os.path.dirname(os.path.abspath(__file__))
DIST = os.path.join(HERE, "..", "..", "dist")
SERVE = """
import http.server, os, sys
os.chdir(sys.argv[1])
class Says(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".webp": "image/webp", ".woff2": "font/woff2"}
    def log_message(self, *_): pass
http.server.ThreadingHTTPServer(("127.0.0.1", 8787), Says).serve_forever()
"""


class Page:
    """A browser on the same device as somebody's app."""

    def __init__(self, phone, *look):
        inside = ["ip", "netns", "exec", f"g{phone.n}"]
        self.name = phone.name
        self.server = subprocess.Popen([*inside, sys.executable, "-c", SERVE, DIST], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        browser = [*inside, "node", os.path.join(HERE, "page.mjs"), phone.secret, *map(str, look)]
        self.browser = subprocess.Popen(browser, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        self._heard()

    def _heard(self):
        for line in self.browser.stdout:
            line = line.strip()
            if line == "ready":
                return None
            if line.startswith(". "):
                return json.loads(line[2:])
            if line.startswith(("x ", "! ")):
                raise SystemExit(f"{self.name}'s page: {line}")
        raise SystemExit(f"{self.name}'s browser is gone")

    def __call__(self, what, with_=""):
        self.browser.stdin.write(f"{what} {with_}\n")
        self.browser.stdin.flush()
        return self._heard()

    def near(self):
        """Who stands close by, by what is written over them."""
        return [one["name"] for one in self("names") if not one["far"]]

    def end(self):
        try:
            self.browser.stdin.write("end\n")
            self.browser.stdin.flush()
            self.browser.wait(10)
        except (OSError, subprocess.TimeoutExpired):
            self.browser.kill()
        self.server.kill()


def both(*jobs):
    """Both of them at once, and neither alone when it goes wrong."""
    wrong = []

    def does(job):
        try:
            job()
        except BaseException as error:  # noqa: BLE001: it is raised below
            wrong.append(error)

    threads = [threading.Thread(target=does, args=(job,)) for job in jobs]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    if wrong:
        raise wrong[0]


def short(address):
    return f"{address[:6]}\u2026{address[-4:]}"


def meet(rosa, milo, hers, his):
    """All that two strangers can do on the land, each from their own page."""
    # They come as the page at /soon/ sends them: with the land open.
    both(lambda: hers("pair", "budlum-com-plays-net"), lambda: his("pair", "budlum-com-plays-net"))
    both(lambda: hers("there"), lambda: his("there"))
    assert hers("hash") == his("hash") == "#/d.land=.o", hers("hash")
    assert hers("names") == his("names") == [], "nobody is near, and nobody far away is shown"

    # She looks him up by his address, and stands before him on his own lot.
    hers("seek", milo.address())
    until("they see each other", lambda: hers.near() == [short(milo.address())] and his.near() == [short(rosa.address())], 90)
    hers("key", "c")
    hers("sees", ".play-pane.is-beside .tab.is-chat textarea")
    hers("waits", 600)
    hers("type", "Is this your lot")
    hers("key", "Enter")
    his("tap", ".play-world .talk-key")
    until("he reads her", lambda: his("texts", ".play-pane .said .bubble") == ["Is this your lot"], 60)
    his("tap", ".play-pane textarea")
    his("type", "It is, come in")
    his("press", "Send")
    until("and she reads him", lambda: hers("texts", ".play-pane .said .bubble") == ["Is this your lot", "It is, come in"], 60)

    # They see and hear each other, and it ends for both of them.
    hers("press", "Video")
    his("press", "Answer")
    until("each of them is seen by the other", lambda: hers("films") and his("films"), 90)
    hers("press", "End")
    until("and she ends it for both", lambda: all(page("count", ".tab.is-call") == 0 or "Ended" in "".join(page("texts", ".tab.is-call .bar")) for page in (hers, his)), 30)
    hers("press", f"Close {short(milo.address())}")

    # Somebody of her own: the app keeps them, and he sees who she is now.
    hers("click", ".play-world .open")
    hers("click", ".play-world .plus")
    hers("sees", ".play-world .maker-name:focus")
    hers("type", "Ayaz")
    hers("key", "Escape")
    until("she looks like what she made", lambda: [one[1]["name"] for one in rosa.ask("made")["made"]] == ["Ayaz"] and rosa.ask("made")["worn"] == rosa.ask("made")["made"][0][0], 60)
    until("and he sees it, and reads on with Ayaz", lambda: his.near() == his("texts", ".play-pane .bar-words strong") == ["Ayaz"], 90)

    # He wants nothing to do with her: she is not there any more, does not
    # ring, and comes through to him no more. Then he does again.
    his("tap", ".play-pane .bar-words.is-link")
    his("press", "Block")
    his("press", "Press again")
    until("he blocks her, and she is not there", lambda: his.near() == [], 60)
    hers("seek", milo.address())
    hers("key", "c")
    hers("press", "Video")
    hers("waits", 9000)
    assert his("count", ".tab.is-call") == 0, "she does not ring"
    hers("press", "End")
    hers("press", f"Close {short(milo.address())}")
    assert rosa.write(rosa.talk_with(milo.address())[0], "Why") in (None, "unanswered", "away")
    hers("waits", 6000)
    assert "Why" not in milo.texts(rosa.address()), "and he reads nothing of her"
    his("press", "Unblock")
    until("until he lets her again", lambda: his.near() == ["Ayaz"], 120)

    # Where somebody is concerns those who are near, and nobody else.
    his("press", "Close Ayaz")
    his("tap", ".play-world .layers-key")
    his("waits", 500)
    his("tap", ".play-world .layers-key")
    his("seek", rosa.address())
    hers("seek", "999999, -999999")
    until("she is at the end of the land, and her lot is empty", lambda: his("names") == [] and hers("names") == [], 60)
    his("waits", 6000)
    assert his("texts", ".play-world .name") == [], "nobody stands in for her while she is out"
    hers("leaves")
    until("she leaves, and her character lives on her lot", lambda: his("texts", ".play-world .name") == ["Ayaz"], 60)


def main():
    program, public = (os.path.abspath(p) for p in sys.argv[1:3])
    if not os.path.isfile(os.path.join(DIST, "garden", "index.html")):
        raise SystemExit("npm run build comes first")
    home = tempfile.mkdtemp(prefix="garden-pages-")
    pages = []
    try:
        rosa, milo = begin(program, internet(public, home), home, ("Rosa", "Milo"), relayed=(2,))
        spots = {rosa: (4000, 12), milo: (4700, -12)}
        for p, at in spots.items():
            p.ask("land.take", at=at)
        until("both see who stands where", lambda: all(p.spot(q.address()) == spots[q] for p in PHONES for q in PHONES), 60)
        hers, his = Page(rosa, 760, 470), Page(milo, 390, 720, "touch")
        pages += [hers, his]

        meet(rosa, milo, hers, his)
        assert all(p.app.poll() is None for p in PHONES)
        print("the land, two pages: done")
    except BaseException:
        for phone in PHONES:
            told(phone, 30)
        for n, page in enumerate(pages):
            try:
                page("shot", os.path.join(tempfile.gettempdir(), f"garden-page-{n}.png"))
            except BaseException:  # noqa: BLE001: what went wrong is told below
                pass
        raise
    finally:
        for page in pages:
            page.end()
        for phone in PHONES:
            if phone.app.poll() is None:
                phone.switch_off()
        for peer in SERVED:
            peer.kill()
        far.clear()
        shutil.rmtree(home, ignore_errors=True)


if __name__ == "__main__":
    main()
