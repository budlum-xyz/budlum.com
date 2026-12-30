#!/usr/bin/env python3
"""Three phones of which two cannot reach each other.

    sudo python3 garden/tests/parted.py <garden-dev>

They are on one Wi-Fi, and nothing of what Rosa and Ines send comes to the
other one: a router that keeps guests apart does that, and so do two mobile
networks. Milo has a way to both.

A call of all three goes on for everybody there is a way to, however long
somebody is without one, and what is said is not kept for later.
"""
import base64
import os
import shutil
import struct
import sys
import tempfile
import threading
import time

from phones import PHONES, Now, Phone, sh, until, wifi


def apart(one, other):
    """Nothing of either comes to the other."""
    for here, there in ((one, other), (other, one)):
        sh("ip", "netns", "exec", f"g{here}", "iptables", "-I", "INPUT", "-s", f"10.47.0.{10 + there}", "-j", "DROP")


def main():
    program = os.path.abspath(sys.argv[1])
    home = tempfile.mkdtemp(prefix="garden-parted-")
    try:
        wifi(3)
        apart(1, 3)
        rosa = Phone(1, "Rosa", program, home)
        PHONES.append(rosa)
        rosa.ask("garden.found", name="Parted")
        until("Rosa founds a garden", rosa.open, 60)
        rosa.ask("profile.set", name="Rosa")
        milo = Phone(2, "Milo", program, home)
        PHONES.append(milo)
        milo.ask("garden.join", invite=rosa.ask("garden.invite")["invite"])
        until("Milo joins", milo.open, 120)
        milo.ask("profile.set", name="Milo")
        until("Milo has his name", lambda: milo.names() == ["Milo", "Rosa"], 60)
        ines = Phone(3, "Ines", program, home)
        PHONES.append(ines)
        ines.ask("garden.join", invite=milo.ask("garden.invite")["invite"])
        until("Ines joins through Milo", ines.open, 180)
        ines.ask("profile.set", name="Ines")
        until("everybody knows everybody", lambda: all(len(p.names()) == 3 and "Ines" in p.names() for p in PHONES), 120)
        until("Milo is beside both", lambda: milo.here() == ["Ines", "Milo", "Rosa"], 60)
        assert rosa.here() == ["Milo", "Rosa"] and ines.here() == ["Ines", "Milo"], (rosa.here(), ines.here())

        garden = rosa.ask("status")["gardens"][0]["chain_id"]
        key = {p.name: bytes.fromhex(p.ask("status")["address"][2:]) for p in PHONES}
        name = {k: n for n, k in key.items()}
        pages = {p.name: Now(p, garden) for p in PHONES}

        def heard(page, kind, since, at=0):
            all_ = {}
            for when, body in pages[page].of(kind):
                if when > since:
                    all_.setdefault(name[body[at:at + 32]], []).append((when, body))
            return all_

        # In the game a page hears those there is a way to. The rest is the
        # page's own to pass on: src/garden/carry.ts.
        began = time.time()
        while time.time() - began < 5:
            for page in pages.values():
                page.say(Now.LAND, struct.pack(">d", time.time()))
            time.sleep(0.1)
        seen = {p: sorted(heard(p, Now.LAND, began)) for p in pages}
        print(f"         in the game: {seen}", flush=True)
        assert seen == {"Rosa": ["Milo"], "Milo": ["Ines", "Rosa"], "Ines": ["Milo"]}, seen

        # A call of all three. Who cannot be reached by one of them holds up nobody.
        call = milo.ask("call.start", **{"with": [p.ask("status")["address"] for p in (rosa, ines)], "video": False})["session"]
        until("both phones ring", lambda: all(any(n["kind"] == "call" for n in p.notices) for p in (rosa, ines)), 40)
        for phone in (rosa, ines):
            phone.ask("call.say", session=call, word="here")
        raw = bytes.fromhex(call.removeprefix("0x"))
        for page in pages.values():
            page.say(Now.LOOKS, raw + b"\0")
        # A page also asks for what came in the call's own session.
        goes_on, kept = True, {p.name: [] for p in PHONES}

        def asks(phone):
            while goes_on:
                for frame in phone.ask("call.next", session=call)["frames"]:
                    if frame.get("media"):
                        media = base64.urlsafe_b64decode(frame["media"] + "==")
                        kept[phone.name].append((time.time(), name[bytes.fromhex(frame["from"][2:])], media))
                time.sleep(0.1)
        for phone in PHONES:
            threading.Thread(target=asks, args=(phone,), daemon=True).start()
        time.sleep(1)
        began = time.time()
        while time.time() - began < 14:
            for page in pages.values():
                page.say(Now.CALL, raw + struct.pack(">d", time.time()) + os.urandom(320))
            time.sleep(0.04)
        time.sleep(1)
        goes_on = False
        # What came in the last four seconds, and how late it was.
        ends = began + 10
        for one, others in (("Rosa", ["Milo"]), ("Milo", ["Ines", "Rosa"]), ("Ines", ["Milo"])):
            came = heard(one, Now.CALL, ends, 32)
            for other in others:
                late = [when - struct.unpack(">d", body[68:76])[0] for when, body in came.get(other, [])]
                late = sorted(late + [when - struct.unpack(">d", media[:8])[0] for when, who, media in kept[one] if who == other and when > ends])
                print(f"         {one} hears {len(late)} pieces of {other} at the end" + (f", {late[len(late) // 2] * 1000:.0f} ms late" if late else ""), flush=True)
                assert len(late) > 50 and late[len(late) // 2] < 0.3, f"{one} does not hear {other}"
        milo.ask("call.end", session=call)
        assert all(p.app.poll() is None for p in PHONES)
        print("three phones, two of them apart: done")
    finally:
        for phone in PHONES:
            if phone.app.poll() is None:
                phone.switch_off()
        for n in range(1, 4):
            sh("ip", "netns", "del", f"g{n}", check=False)
        sh("ip", "link", "del", "gwifi", check=False)
        shutil.rmtree(home, ignore_errors=True)


if __name__ == "__main__":
    main()
