#!/usr/bin/env python3
"""The other phone of the emulator's test: the computer the emulator runs on.

    python3 garden/tests/neighbour.py <garden-dev> <file for the invite>

Rosa founds a garden, shares a picture and leaves her invite in the file. Then
she waits for the phone that joins (GardenTest.garden_joins_another_phone): for
its post, and for its first words in a chat, which she answers.
"""
import os
import shutil
import sys
import tempfile
import time

from phones import PHONES, Phone, until


def main():
    program, invite = os.path.abspath(sys.argv[1]), sys.argv[2]
    home = tempfile.mkdtemp(prefix="garden-neighbour-")
    rosa = Phone(0, "Rosa", program, home)
    PHONES.append(rosa)
    try:
        rosa.ask("garden.found", name="Beside the emulator")
        until("Rosa founds a garden", rosa.open, 90)
        rosa.ask("profile.set", name="Rosa")
        rosa.ask("post", text="The first tomatoes are ripe")
        # The phone knows what it has to be, byte for byte.
        rosa.share_picture("A picture of them", bytes(i * 31 % 251 for i in range(300_000)))
        until("and shares a picture", lambda: len(rosa.feed()) == 2, 120)
        with open(invite + ".part", "w") as part:
            part.write(rosa.ask("garden.invite")["invite"])
        os.rename(invite + ".part", invite)
        until("the phone on the emulator joins", lambda: len(rosa.names()) == 2, 2400)
        until("its post arrives", lambda: "From a phone" in rosa.feed(), 300)
        chat = until("and its first words", lambda: rosa.chat_ending_in("Hello Rosa"), 300)
        rosa.ask("chat.send", session=chat, text="Hello Milo")
        # The phone says that it has read them, and is gone.
        until("she is alone again", lambda: rosa.here() == ["Rosa"], 300)
        print("a phone of Android and one beside it, one garden: done", flush=True)
    finally:
        if rosa.app.poll() is None:
            rosa.switch_off()
        shutil.rmtree(home, ignore_errors=True)


if __name__ == "__main__":
    main()
