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


def friends(rosa, milo, hers, his):
    """Two who have two gardens together, each in the game from their own page:
    their group, the other one, and the land of all over both."""
    rosa.ask("garden.found", name="Home")
    until("Rosa founds a garden", rosa.open, 120)
    home = rosa.ask("status")["current"]
    milo.ask("garden.join", invite=rosa.ask("garden.invite", garden=home)["invite"])
    until("Milo joins it from his own home", lambda: milo.line(home) and milo.line(home)["state"] == "open", 300)
    rosa.ask("garden.found", name="Orchard")
    until("she founds a second one", lambda: rosa.ask("status")["current"] != home and rosa.open(), 120)
    orchard = rosa.ask("status")["current"]
    milo.ask("garden.join", invite=rosa.ask("garden.invite", garden=orchard)["invite"])
    until("and he joins that too", lambda: milo.line(orchard) and milo.line(orchard)["state"] == "open", 300)
    for p in (rosa, milo):
        for garden in (home, orchard):
            p.ask("profile.set", garden=garden, name=p.name)
        p.ask("garden.open", chain_id=home)
    until("each knows the other by name in both", lambda: all({m["name"] for m in p.ask("members", garden=g)["members"]} == {"Milo", "Rosa"} for p in (rosa, milo) for g in (home, orchard)), 240)

    # They come as the page at /soon/ sends them: with Garden open.
    his("leaves")
    both(lambda: hers("pair", "budlum-com-plays"), lambda: his("pair", "budlum-com-plays"))
    both(lambda: hers("there"), lambda: his("there"))
    assert hers("hash") == his("hash") == f"#/d.land={home}", (hers("hash"), his("hash"))
    seen = lambda: [one["name"] for page in (hers, his) for one in page("names")]
    until("in their group each has a lot, one beside the other", lambda: seen() == ["Milo", "Rosa"], 90)
    spot, other = hers("at"), his("at")
    assert sorted(abs(a - b) for a, b in zip(spot, other)) == [0, 256], (spot, other)

    # A name leads to whoever has it. What is written here is their group's, and nobody's out there.
    before = [p.chats() for p in (rosa, milo)]
    hers("seek", "Milo")
    until("she stands before him", lambda: hers.near() == ["Milo"] and his.near() == ["Rosa"], 90)
    hers("key", "c")
    hers("sees", ".play-pane.is-beside .tab.is-chat textarea")
    hers("waits", 600)
    hers("type", "Shall we walk")
    hers("key", "Enter")
    his("tap", ".play-world .talk-key")
    until("he reads her", lambda: his("texts", ".play-pane .said .bubble") == ["Shall we walk"], 60)
    assert [p.chats() for p in (rosa, milo)] == before, "nothing of it is on the land of all"

    # From one group to the other, without leaving the world.
    hers("press", "Close Milo")
    his("press", "Close Rosa")
    for page in (hers, his):
        page("click", ".play-world .layers-key")
        page("sees", ".play-world .layer-groups button")
        page("press", "Orchard")
        until("there is the other group", lambda page=page: page("hash") == f"#/d.land={orchard}", 30)
    until("and there they are together as well", lambda: seen() == ["Milo", "Rosa"], 90)

    # The land of all comes over it, and who was together is together.
    for page in (hers, his):
        page("switch", "Budlum network")
        until("the land of all is there too", lambda page=page: page("hash") == f"#/d.land={orchard}.n", 30)
    until("they see each other with both open", lambda: seen() == ["Milo", "Rosa"], 90)
    for page in (hers, his):
        page("switch", "Garden")
        until("and with the land of all alone", lambda page=page: page("hash") == f"#/d.land={orchard}.o", 30)
    # A cube nobody has is a place as well, and two who go there meet.
    both(lambda: hers("seek", "3000, -3000"), lambda: his("seek", "3000, -3000"))
    called = lambda p: p.lot()[4] or short(p.address())
    until("there they meet as who they are out there", lambda: hers.near() == [called(milo)] and his.near() == [called(rosa)], 90)
    for page in (hers, his):
        page("click", ".play-world .layers-key")
        page("switch", "Budlum network")
    until("and with nothing open each of them is alone", lambda: hers("names") == his("names") == [], 60)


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

        for walk in (meet, friends):
            if walk.__name__ in (sys.argv[3:] or ("meet", "friends")):
                walk(rosa, milo, hers, his)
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
