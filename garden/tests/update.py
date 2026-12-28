#!/usr/bin/env python3
"""Two phones that have used an earlier version, and the update they are given.

    sudo python3 garden/tests/update.py <garden-dev before> <garden-dev>

They found a garden, write, share a picture and talk with the version before.
Then one phone after the other opens the same garden with this one: everything
that was there is there, and both go on together.
"""
import os
import shutil
import sys
import tempfile

from phones import PHONES, Phone, sh, until, wifi


def main():
    before, now = (os.path.abspath(p) for p in sys.argv[1:3])
    home = tempfile.mkdtemp(prefix="garden-update-")
    wifi(2)
    Phone.before = True
    try:
        rosa = Phone(1, "Rosa", before, home)
        PHONES.append(rosa)
        rosa.ask("garden.found", name="The garden")
        until("Rosa founds a garden with the version before", rosa.open, 60)
        rosa.ask("profile.set", name="Rosa", about="Tomatoes")
        rosa.ask("post", text="The first tomatoes are ripe")
        picture = os.urandom(300_000)
        rosa.share_picture("A picture of them", picture)
        until("writes and shares a picture", lambda: len(rosa.feed()) == 2, 120)
        milo = Phone(2, "Milo", before, home)
        PHONES.append(milo)
        milo.ask("garden.join", invite=rosa.ask("garden.invite")["invite"])
        until("Milo joins", lambda: milo.open() and len(milo.feed()) == 2, 200)
        milo.ask("profile.set", name="Milo")
        until("they know each other", lambda: rosa.names() == milo.names() == ["Milo", "Rosa"], 120)
        address = milo.ask("status")["address"]
        chat = rosa.ask("chat.open", **{"with": [address]})["session"]
        rosa.ask("chat.send", session=chat, text="Hello Milo")
        until("he reads a message", lambda: milo.chat_ending_in("Hello Milo"), 60)
        milo.ask("chat.send", session=chat, text="Hello Rosa")
        until("she reads his answer", lambda: rosa.chat_ending_in("Hello Rosa"), 60)
        garden = rosa.ask("status")["current"]
        words = {p.name: p.ask("status")["address"] for p in PHONES}
        posts = rosa.feed()

        # The updates come one after another, as they do.
        for phone in (rosa, milo):
            phone.switch_off()
            phone.program, phone.before = now, False
            phone.switch_on()
            until(f"{phone.name}'s phone opens the garden with this one", phone.open, 90)
            assert phone.ask("status")["current"] == garden and phone.ask("status")["address"] == words[phone.name]
            until("with every post in it", lambda p=phone: p.feed() == posts, 60)
        until("they see each other", lambda: all(p.here() == ["Milo", "Rosa"] for p in PHONES), 120)
        media = next(post for post in milo.ask("feed")["posts"] if post["media"])["media"][0]
        until("the picture still opens", lambda: all(p.http("GET", "/v1/object/" + media["object"]) == (200, picture) for p in PHONES), 60)
        # A phone that has only just started reads its chats right after its garden.
        until("each finds the chat again", lambda: all(p.chat_ending_in("Hello Rosa") == chat for p in PHONES), 60)
        until("and so does what they said", lambda: all(p.said(chat) == ["Hello Milo", "Hello Rosa"] for p in PHONES), 60)

        rosa.ask("chat.send", session=chat, text="Are you there")
        until("the chat goes on", lambda: milo.chat_ending_in("Are you there"), 60)
        milo.share_picture("From the new one", picture[:100_000])
        until("and so does the garden", lambda: "From the new one" in rosa.feed(), 120)
        first = rosa.post("The first tomatoes are ripe")["id"]
        rosa.ask("post.remove", id=first)
        until("what was written before can be taken back", lambda: all("The first tomatoes are ripe" not in p.feed() for p in PHONES), 120)
        assert all(p.app.poll() is None for p in PHONES)
        print("an update, one garden: done")
    finally:
        for phone in PHONES:
            if phone.app.poll() is None:
                phone.switch_off()
        for n in (1, 2):
            sh("ip", "netns", "del", f"g{n}", check=False)
        sh("ip", "link", "del", "gwifi", check=False)
        shutil.rmtree(home, ignore_errors=True)


if __name__ == "__main__":
    main()
