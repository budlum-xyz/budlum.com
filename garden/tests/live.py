#!/usr/bin/env python3
"""The walk of pages.py once more, with nothing of this computer's own between
the two but their apps: the page is the one that is published, and the open
network and the testnet are those everybody is in.

    sudo env "PATH=$PATH" SITE=https://budlum.com python3 garden/tests/live.py <garden-dev> garden/android/app/src/main/assets/meeting.json
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time

import far
from far import clear, doors, home_of, told
from land import Wanderer
from pages import Page, friends, meet
from phones import PHONES, sh, until


def after(rosa, milo, hers, his, spots):
    """What the two sites and the game say of one another, and of whoever is away."""
    # Her app is off altogether, and who she is is there all the same.
    rosa.switch_off()
    his("waits", 30_000)
    assert his("texts", ".play-world .name") == ["Ayaz"], his("texts", ".play-world .name")
    his("leaves")
    his("pair", "budlum-com-plays-net")
    his("there")
    his("seek", f"{spots[rosa][0] + 1}, {spots[rosa][1] + 1}")
    until("with her app off he finds her character on her lot, in a page that is new", lambda: his("texts", ".play-world .name") == ["Ayaz"], 90)
    print("  ok     and her character is there without her", flush=True)

    # Both sites say the same of where she stands, and who she is.
    text, links, tells = his("beside", rosa.address().removeprefix("0x"))
    print(f"         budlum.xyz: {text[:160]} | {links} | {tells!r}", flush=True)
    x, y = (n + (n >= 0) for n in spots[rosa])
    assert f"x {x:,} y {y}".replace(",", ".") in text or f"x {x} y {y}" in text or f"x {x:,} y {y}" in text, (x, y, text)
    assert "Ayaz" in text and "example" not in text
    talk = next(link for link in links if link and "budlum-com-plays-talk-a" in link)
    print("  ok     budlum.xyz has her at the same cube, by the same name", flush=True)

    # The sign there opens the game on her lot, with the chat open.
    his("leaves")
    his("pair", talk.split("invite=")[1])
    his("there")
    until("from there the chat with her is open", lambda: his("texts", ".play-pane .bar-words strong") == ["Ayaz"] and his("count", ".play-pane textarea") == 1, 90)
    his("press", "Close Ayaz")
    until("and he stands before her", lambda: his("texts", ".play-world .name") == ["Ayaz"], 90)

    # Somebody who is an example says so here as well, and nobody writes to them.
    his("seek", "62, -40")
    until("an example is called one in the game", lambda: his("texts", ".play-world .name") == ["Ayaz (example wallet)"], 90)
    text, links, _ = his("beside", "ayaz.example")
    print(f"         budlum.xyz: {text[:120]} | {links}", flush=True)
    assert "Ayaz (example wallet)" in text and not any("talk" in (link or "") for link in links), (text, links)
    rosa.switch_on()
    hers("secret", rosa.secret)
    until("she is back", lambda: (rosa.land() or {}).get("chain_id") and rosa.ask("testnet")["state"] == "validator", 300)


def main():
    program, meeting = (os.path.abspath(p) for p in sys.argv[1:3])
    through = json.loads(sh("ip", "-j", "route", "show", "default"))[0]["dev"]
    clear()
    sh("sysctl", "-qw", "net.ipv4.ip_forward=1")
    doors(through, "-A")
    home = tempfile.mkdtemp(prefix="garden-live-")
    pages = []
    try:
        for n in (1, 2):
            home_of(n, False, through)
            os.makedirs(f"/etc/netns/g{n}", exist_ok=True)
            with open(f"/etc/netns/g{n}/resolv.conf", "w") as names:
                names.write("nameserver 1.1.1.1\nnameserver 8.8.8.8\n")
        for n, name in ((1, "Rosa"), (2, "Milo")):
            phone = Wanderer(n, name, program, home, "--meeting", meeting)
            PHONES.append(phone)
            phone.moves("1.1.1.1", "8.8.8.8")
        rosa, milo = PHONES
        until("both are validators of the testnet", lambda: all((p.land() or {}).get("chain_id") and p.ask("testnet")["state"] == "validator" for p in PHONES), 900)
        for p in PHONES:
            t = p.ask("testnet")
            print(f"         {p.name}: chain {t['chain_id']}, block {t['height']}, {t['members']} validators", flush=True)
        until("it is one chain", lambda: len({p.ask("testnet")["chain_id"] for p in PHONES}) == 1 and abs(rosa.ask("testnet")["height"] - milo.ask("testnet")["height"]) < 3 and rosa.ask("testnet")["members"] == milo.ask("testnet")["members"], 900)
        until("and both have the same land", lambda: all(p.lot(q.address()) for p in PHONES for q in PHONES) and len({json.dumps([p.lot(q.address()) for q in PHONES]) for p in PHONES}) == 1, 300)
        t = rosa.ask("testnet")
        print(f"         chain {t['chain_id']}, block {t['height']}, {t['members']} validators; she stands on {rosa.spot()}, he on {milo.spot()}", flush=True)
        # Who was here in another trial still stands there: the testnet keeps them until the month is over.
        x = 600_000 + int(time.time()) // 60 % 100_000
        spots = {rosa: (x, 12), milo: (x + 700, -12)}
        for p, at in spots.items():
            p.ask("land.take", at=at)
        until("each takes a cube, and both see who stands where", lambda: all(p.spot(q.address()) == spots[q] for p in PHONES for q in PHONES), 180)
        hers, his = Page(rosa, 760, 470), Page(milo, 390, 720, "touch")
        pages += [hers, his]
        meet(rosa, milo, hers, his)
        after(rosa, milo, hers, his, spots)
        friends(rosa, milo, hers, his)
        for n, page in enumerate(pages):
            page("shot", os.path.join(tempfile.gettempdir(), f"garden-live-{n}.png"))
        assert all(p.app.poll() is None for p in PHONES)
        print("the land, two pages, the site and the network themselves: done")
    except BaseException:
        for phone in PHONES:
            told(phone, 40)
        for n, page in enumerate(pages):
            try:
                page("shot", os.path.join(tempfile.gettempdir(), f"garden-live-{n}.png"))
            except BaseException:  # noqa: BLE001: what went wrong is told below
                pass
        raise
    finally:
        for page in pages:
            page.end()
        for phone in PHONES:
            if phone.app.poll() is None:
                phone.switch_off()
        doors(through, "-D")
        clear()
        shutil.rmtree(home, ignore_errors=True)


if __name__ == "__main__":
    main()
