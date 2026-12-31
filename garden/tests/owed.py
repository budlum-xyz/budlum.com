#!/usr/bin/env python3
"""What is said to a whole garden is said, whoever can hear it now.

    sudo python3 garden/tests/owed.py <garden-dev> [<garden-dev of the version before>]

Rosa speaks in her garden before anybody else is in it, while somebody is away
and while she is out of reach herself, and switches her phone off right after.
Nothing of it is refused and nothing waits: it stands on her own phone at once,
and comes to everybody else once, in the order it was said. Milo has the
version before, where one is given.
"""
import json
import os
import shutil
import sys
import tempfile
import time

from phones import PHONES, Phone, sh, until, wifi


def main():
    now = os.path.abspath(sys.argv[1])
    before = os.path.abspath(sys.argv[2]) if len(sys.argv) > 2 else now
    home = tempfile.mkdtemp(prefix="garden-owed-")
    said = []

    def says(phone, text, slow=4):
        began = time.time()
        phone.ask("chat.send", group=True, text=text)
        assert text in phone.talk(), f"{text} does not stand there"
        took = time.time() - began
        assert took < slow, f"{text} took {took:.1f} s"
        said.append(text)

    def gives(phone, name, body, kind="file", slow=6):
        began = time.time()
        upload = json.loads(phone.http("POST", "/v1/upload", body)[1])["result"]["upload"]
        phone.ask("chat.attach", group=True, kind=kind, upload=upload, type="application/octet-stream", name=name)
        one = next(m for m in phone.ask("talk")["messages"] if m["text"] == name)
        took = time.time() - began
        assert took < slow, f"{name} took {took:.1f} s"
        assert phone.http("GET", f"/v1/chat/{one['session']}/{one['id']}") == (200, body), "not even she has it"
        said.append(name)

    def has(phone, name, body):
        one = next((m for m in phone.ask("talk")["messages"] if m["text"] == name), None)
        return one and phone.http("GET", f"/v1/chat/{one['session']}/{one['id']}") == (200, body)

    try:
        wifi(3)
        rosa = Phone(1, "Rosa", now, home)
        PHONES.append(rosa)
        rosa.ask("garden.found", name="Owed")
        until("Rosa founds a garden", rosa.open, 60)
        rosa.ask("profile.set", name="Rosa")

        # Nobody else is in it.
        small, large = os.urandom(60_000), os.urandom(900_000)
        says(rosa, "Is anybody here")
        gives(rosa, "small.bin", small)
        gives(rosa, "large.bin", large)
        says(rosa, "Never mind this")
        mistake = next(m for m in rosa.ask("talk")["messages"] if m["text"] == "Never mind this")
        assert mistake["waiting"], mistake
        rosa.ask("chat.unsay", session=mistake["session"], id=mistake["id"])
        said.remove("Never mind this")
        assert rosa.talk() == said, rosa.talk()
        rosa.switch_off()
        rosa.switch_on()
        until("it stands there after her phone was off", lambda: rosa.open() and rosa.talk() == said, 90)

        milo = Phone(2, "Milo", before, home)
        PHONES.append(milo)
        milo.ask("garden.join", invite=rosa.ask("garden.invite")["invite"])
        until("Milo joins", milo.open, 150)
        milo.ask("profile.set", name="Milo")
        until("and has all that was said before", lambda: milo.talk() == said, 90)
        until("and what it carries", lambda: has(milo, "small.bin", small) and has(milo, "large.bin", large), 60)
        ines = Phone(3, "Ines", now, home)
        PHONES.append(ines)
        ines.ask("garden.join", invite=rosa.ask("garden.invite")["invite"])
        until("Ines joins", ines.open, 180)
        ines.ask("profile.set", name="Ines")
        everyone = ["Ines", "Milo", "Rosa"]
        until("everybody is here by name", lambda: all(p.names() == everyone and p.here() == everyone for p in PHONES), 180)
        since = len(said)

        # Somebody is away: nobody waits for them.
        milo.switch_off()
        says(rosa, "Milo sleeps")
        gives(rosa, "voice.bin", small[:9_000], kind="voice")
        says(ines, "Let him")
        until("Rosa and Ines go on without him", lambda: rosa.talk()[since:] == ines.talk() == said[since:], 60)
        milo.switch_on()
        until("he hears all of it when he is back", lambda: milo.open() and milo.talk() == said, 120)

        # Rosa is out of reach herself, and switches her phone off with the last word.
        sh("ip", "link", "set", "gv1", "down")
        says(rosa, "I am in the cellar")
        gives(rosa, "cellar.bin", large[:700_000])
        says(rosa, "It is dark here")
        rosa.switch_off()
        sh("ip", "link", "set", "gv1", "up")
        rosa.switch_on()
        until("she has what she said in the cellar", lambda: rosa.open() and rosa.talk() == said, 90)
        until("and so has everybody else", lambda: milo.talk() == said and ines.talk() == said[since:], 180)
        until("with what it carries", lambda: has(milo, "cellar.bin", large[:700_000]) and has(ines, "cellar.bin", large[:700_000]), 60)
        until("and nothing waits any more", lambda: not any(m["waiting"] for m in rosa.ask("talk")["messages"]), 90)
        owes = os.path.join(rosa.dir, "gardens", os.listdir(os.path.join(rosa.dir, "gardens"))[0], "outbox")
        until("nor is anything owed", lambda: not os.listdir(owes), 30)
        assert all(p.app.poll() is None for p in PHONES)
        print("nothing is refused, and everything arrives: done")
    finally:
        for phone in PHONES:
            if phone.app.poll() is None:
                phone.switch_off()
        for n in (1, 2, 3):
            sh("ip", "netns", "del", f"g{n}", check=False)
        sh("ip", "link", "del", "gwifi", check=False)
        shutil.rmtree(home, ignore_errors=True)


if __name__ == "__main__":
    main()
