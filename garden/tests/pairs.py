#!/usr/bin/env python3
"""People who write to and call each other while one of them comes and goes.

    sudo python3 garden/tests/pairs.py <garden-dev>

Three phones on one Wi-Fi. Two of them write to each other for the first time
while one is away, so that each begins a session of its own. It is one chat all
the same: on both phones, by one name, in one order. A call of three goes on in
its session while the third is gone, and whoever hangs up is heard to do so.
"""
import base64
import json
import os
import shutil
import sys
import tempfile
import time

from phones import PHONES, Phone, sh, until, wifi


def chats(phone):
    return phone.ask("chats")["chats"]


def messages(phone, session):
    return phone.ask("chat.messages", session=session)["messages"]


def main():
    program = os.path.abspath(sys.argv[1])
    home = tempfile.mkdtemp(prefix="garden-pairs-")
    try:
        wifi(3)
        rosa = Phone(1, "Rosa", program, home)
        PHONES.append(rosa)
        rosa.ask("garden.found", name="Pairs")
        until("Rosa founds a garden", rosa.open, 60)
        for n, name in ((2, "Milo"), (3, "Ines")):
            phone = Phone(n, name, program, home)
            PHONES.append(phone)
            phone.ask("garden.join", invite=rosa.ask("garden.invite")["invite"])
            until(f"{name} joins", phone.open, 150)
        milo, ines = PHONES[1:]
        for phone in PHONES:
            phone.ask("profile.set", name=phone.name)
        everyone = ["Ines", "Milo", "Rosa"]
        until("everybody is here by name", lambda: all(p.names() == everyone and p.here() == everyone for p in PHONES), 180)
        address = {p.name: p.ask("status")["address"] for p in PHONES}

        # Milo is out of the Wi-Fi, and both write to the other one first.
        sh("ip", "link", "set", "gv2", "down")
        with rosa.looks(), milo.looks():
            until("Milo is away", lambda: "Milo" not in rosa.here() and milo.here() == ["Milo"], 120)
        own = {}
        for one, other in ((rosa, "Milo"), (milo, "Rosa")):
            own[one.name] = one.ask("chat.open", **{"with": [address[other]]})["session"]
            one.ask("chat.send", session=own[one.name], text=f"{one.name} is the first")
        assert own["Rosa"] != own["Milo"], "nobody could know of the other's"
        sh("ip", "link", "set", "gv2", "up")
        first = min(own.values())
        both = sorted(f"{name} is the first" for name in own)
        for phone in (rosa, milo):
            until(f"{phone.name} has one chat with both", lambda: [c["session"] for c in chats(phone)] == [first] and sorted(phone.said(first)) == both, 120)
        assert rosa.said(first) == milo.said(first), "in another order"
        # By the name it was opened with it is the same one.
        for phone in (rosa, milo):
            for name in own.values():
                answer = phone.ask("chat.messages", session=name)
                assert answer["session"] == first and len(answer["messages"]) == 2, answer
            until("it is read under every name", lambda: chats(phone)[0]["unread"] == 0, 10)
        ids = [m["id"] for m in messages(rosa, first)]
        assert len(set(ids)) == 2 and ids == [m["id"] for m in messages(milo, first)], ids

        # An answer means the right one of two that stand in the same place.
        for one, other in ((rosa, milo), (milo, rosa)):
            asked = next(m for m in messages(one, first) if m["text"] == f"{other.name} is the first")
            to = asked["id"]
            one.ask("chat.send", session=own[one.name], text=f"{one.name} answers", to=to, of=asked["session"])
            until(f"{other.name} sees what {one.name} answers", lambda: next((m["to"] for m in messages(other, first) if m["text"] == f"{one.name} answers"), None) == to, 60)
        # Whoever chose it before there was another session, which comes first
        # now, called it by its place there.
        asked = next(m for m in messages(rosa, first) if m["session"] != first)
        rosa.ask("chat.send", session=first, text="To the other one", to=asked["id"].split("-")[0] + "-0", of=asked["session"])
        until("an answer means the one it was chosen for", lambda: next((m["to"] for m in messages(milo, first) if m["text"] == "To the other one"), None) == asked["id"], 60)
        # What it carries is found, and what is taken back goes, in either session.
        voice = os.urandom(40_000)
        upload = json.loads(milo.http("POST", "/v1/upload", voice)[1])["result"]["upload"]
        milo.ask("chat.attach", session=own["Milo"], kind="voice", upload=upload, type="audio/webm")
        came = until("Rosa hears his voice", lambda: next((m for m in messages(rosa, first) if m["kind"] == "voice"), None), 60)
        assert rosa.http("GET", f"/v1/chat/{came['session']}/{came['id']}") == (200, voice)
        for one, other in ((rosa, milo), (milo, rosa)):
            mine = next(m for m in messages(one, first) if m["text"] == f"{one.name} is the first")
            one.ask("chat.unsay", session=mine["session"], id=mine["id"])
            until(f"what {one.name} takes back goes", lambda: f"{one.name} is the first" not in other.said(first) + one.said(first), 60)
            # What comes after it is new, though there are no more messages than before.
            one.ask("chat.send", session=mine["session"], text=f"{one.name} thinks again")
            until(f"and what {one.name} says after it is unread", lambda: other.chat_ending_in(f"{one.name} thinks again") and chats(other)[0]["unread"] == 1, 60)
            other.said(first)
            until("until it is read", lambda: chats(other)[0]["unread"] == 0, 10)
        # Muted is muted, whichever session it comes in.
        milo.ask("chat.prefs", session=own["Rosa"], pinned=True)
        assert [c["pinned"] for c in chats(milo)] == [True]
        milo.ask("chat.prefs", session=own["Milo"], pinned=False)
        assert [c["pinned"] for c in chats(milo)] == [False]

        # A page shows what comes, and one that is open behind something else
        # for a call does not: then the phone itself tells of it.
        def told(text):
            return any(n["text"] == text for n in milo.notices)
        with milo.looks():
            time.sleep(1)
            rosa.ask("chat.send", session=first, text="You see this")
            until("Milo has it on his page", lambda: milo.chat_ending_in("You see this"), 60)
            time.sleep(1)
            assert not told("You see this")
        with milo.looks(seen=False):
            time.sleep(1)
            rosa.ask("chat.send", session=first, text="You do not see this")
            until("and is told of what he does not see", lambda: told("You do not see this"), 30)

        # A call of three, of whom one is out of reach before it begins to be
        # one. What is said in it goes to the other one all the same.
        call = rosa.ask("call.start", **{"with": [address["Milo"], address["Ines"]], "video": False})["session"]
        until("both phones ring", lambda: all(any(n["kind"] == "call" for n in p.notices) for p in (milo, ines)), 20)
        milo.ask("call.say", session=call, word="here")
        ines.ask("call.say", session=call, word="here")
        sh("ip", "link", "set", "gv3", "down")
        said, heard, slow = [], [], 0.0
        began = time.time()
        while time.time() - began < 45:
            media = base64.urlsafe_b64encode(os.urandom(300)).decode().rstrip("=")
            at = time.time()
            rosa.ask("call.push", session=call, media=media)
            slow = max(slow, time.time() - at)
            said.append(media)
            heard += [f["media"] for f in milo.ask("call.next", session=call)["frames"] if f.get("media")]
            time.sleep(0.15)
        print(f"         {len(said)} pieces said, {len(heard)} heard, and the slowest took {slow:.1f} s", flush=True)
        assert slow < 6, "somebody out of reach held it up"
        until("Milo hears all of it", lambda: heard.extend(f["media"] for f in milo.ask("call.next", session=call)["frames"] if f.get("media")) or heard == said, 10)
        at = time.time()
        rosa.ask("call.end", session=call)
        assert time.time() - at < 1, "whoever hangs up waits for somebody"
        until("and that she hangs up", lambda: any(f["from"] == address["Rosa"] and f.get("word") == "bye" for f in milo.ask("call.next", session=call)["frames"]), 5)
        milo.ask("call.end", session=call)
        # The call that is over rings on no phone that comes back.
        rang = len([n for n in ines.notices if n["kind"] == "call"])
        sh("ip", "link", "set", "gv3", "up")
        until("Ines is back", lambda: all(p.here() == everyone for p in PHONES), 120)
        time.sleep(5)
        assert len([n for n in ines.notices if n["kind"] == "call"]) == rang, "it rang again"
        rosa.ask("chat.send", session=first, text="Good night")
        until("and the chat goes on", lambda: milo.said(first)[-1] == "Good night" and len(chats(milo)) == 1, 60)
        # Emptied on one phone, it is empty there under every name, and stays with the other one.
        milo.ask("chat.delete", session=own["Rosa"])
        until("Milo empties it", lambda: all(milo.said(name) == [] for name in own.values()), 10)
        assert rosa.said(first)[-1] == "Good night"
        rosa.ask("chat.send", session=own["Rosa"], text="Good morning")
        until("and it is unread", lambda: [c["unread"] for c in chats(milo) if (c["last"] or {}).get("text") == "Good morning"] == [1], 60)
        until("and hears what comes after it", lambda: milo.said(first) == ["Good morning"] and len(chats(milo)) == 1, 60)
        assert all(p.app.poll() is None for p in PHONES)
        print("people who come and go: done")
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
