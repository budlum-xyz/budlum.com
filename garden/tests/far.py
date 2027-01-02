#!/usr/bin/env python3
"""Two phones that are not on one Wi-Fi, and nobody's server between them.

    sudo python3 garden/tests/far.py <garden-dev> <garden-public> [direct|relay|code|apart|leave|three|outage|crowd|large|together|live]
    sudo python3 garden/tests/far.py <garden-dev> <meeting.json> world

A small internet of its own stands in network namespaces: a few peers of the
open network with public addresses (`garden-public`), two homes with a router
each that translates addresses and lets nobody in, and a phone in each. With
`direct` the routers give an outgoing connection the port it asked for, as most
homes do, and the phones find a way through both. With `relay` every connection
gets another port, as many mobile networks do, and they stay on relays.

What is handed from phone to phone is the invite and nothing else. The testnet
of the phones is looked at in the same go: both are in it, and on one chain.
With `code` the invite is not handed over either, but the twelve letters it can
be said in.

With `apart` both homes are cut off while each phone begins a testnet of its
own, and it is one chain once the homes are back in the open network.

With `leave` both phones are on one Wi-Fi first. One walks out of it into its
mobile network in the middle of a talk, and later comes back.

With `three` there is a third home, and nothing but relays between any two. The
third phone knows nobody in the open network, and has only its invite.

With `outage` the internet is gone at one home and then at both, and comes back.
Nobody tells the phones, as in a lift or behind a router that lost its line.

With `crowd` the open network is as full as the real one: three hundred peers,
and more than a third of whom they tell are gone without a word. A phone that
asks its way through them has room for the other phone all the same. In the end
three in five of those that were there go at once.

With `large` something large goes from one home to the other, which has nothing
but relays; then a friend comes who both reach, and it goes through that phone.

With `together` two phones take the same invite at the same moment, and know of
each other as soon as whoever has met both tells them.

With `live` three homes play the game of their garden and call each other, and
what is measured is how late one is seen by the others. Their ways take as long
as real ones, lose a packet now and then, and carry eight megabits in a second.

With `world` nothing is made up but the homes: their routers go out through this
computer into the open network itself, and the phones ask those the app is
delivered with first. The testnet out there is real too, so they stay out of it.
"""
import base64
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import time

import phones
from phones import PHONES, Now, Phone, sh, until

PEERS = 5


def internet(program, home, crowd=False):
    """The open network: a bridge, and peers on it that know each other."""
    clear()
    sh("ip", "netns", "add", "gnet")
    net = ("ip", "-n", "gnet")
    sh(*net, "link", "set", "lo", "up")
    sh(*net, "link", "add", "wide", "type", "bridge", "mcast_snooping", "0")
    sh(*net, "link", "set", "wide", "up")
    for n in range(PEERS):
        sh(*net, "addr", "add", f"203.0.113.{10 + n}/24", "dev", "wide")
        if crowd:
            sh(*net, "addr", "add", f"203.0.113.{60 + n}/24", "dev", "wide")
            sh("ip", "netns", "exec", "gnet", "iptables", "-A", "INPUT", "-d", f"203.0.113.{60 + n}", "-j", "DROP")
    time.sleep(1)
    first = []
    for n in range(PEERS):
        ask = [word for one in first[:2] for word in ("--first", one)]
        if crowd:
            ask += ["--many", "60"]
            for other in range(PEERS):
                ask += ["--gone", f"203.0.113.{60 + other}/36"]
                if other != n:
                    ask += ["--with", f"203.0.113.{10 + other}/60"]
        log = open(os.path.join(home, f"peer{n}.log"), "ab")
        peer = subprocess.Popen(["ip", "netns", "exec", "gnet", program, "--address", f"203.0.113.{10 + n}", "--port", "4001", *ask],
                                stdout=subprocess.PIPE, stderr=log)
        SERVED.append(peer)
        first.append(peer.stdout.readline().decode().strip())
    meeting = os.path.join(home, "meeting.json")
    with open(meeting, "w") as out:
        json.dump({"first": first[:3]}, out)
    return meeting


SERVED = []


def home_of(n, every_connection_another_port, through=None):
    """A router with one address in the internet, and a phone behind it.
    `through` is this computer's own way out, for the internet itself."""
    router, phone = f"gr{n}", f"g{n}"
    sh("ip", "netns", "add", router)
    sh("ip", "netns", "add", phone)
    r, p = ("ip", "-n", router), ("ip", "-n", phone)
    if through:
        sh("ip", "link", "add", f"up{n}", "type", "veth", "peer", "name", "wan", "netns", router)
        sh("ip", "addr", "add", f"10.77.{n}.1/24", "dev", f"up{n}")
        sh("ip", "link", "set", f"up{n}", "up")
    else:
        sh("ip", "-n", "gnet", "link", "add", f"up{n}", "type", "veth", "peer", "name", "wan", "netns", router)
        sh("ip", "-n", "gnet", "link", "set", f"up{n}", "master", "wide", "up")
    sh(*r, "link", "add", "lan", "type", "veth", "peer", "name", "wlan0", "netns", phone)
    # Every home has the same addresses inside, as homes do.
    for at, device, address in ((r, "wan", f"10.77.{n}.2/24" if through else f"203.0.113.{100 + n}/24"), (r, "lan", "192.168.1.1/24"), (p, "wlan0", "192.168.1.20/24")):
        sh(*at, "addr", "add", address, "dev", device)
        sh(*at, "link", "set", device, "up")
    sh(*r, "link", "set", "lo", "up")
    sh(*p, "link", "set", "lo", "up")
    sh(*p, "route", "add", "default", "via", "192.168.1.1")
    if through:
        sh(*r, "route", "add", "default", "via", f"10.77.{n}.1")
    inside = ("ip", "netns", "exec", router)
    sh(*inside, "sysctl", "-qw", "net.ipv4.ip_forward=1")
    more = ("--random-fully",) if every_connection_another_port else ()
    sh(*inside, "iptables", "-t", "nat", "-A", "POSTROUTING", "-o", "wan", "-j", "MASQUERADE", *more)
    # Nobody comes in who was not spoken to first.
    for chain in ("FORWARD", "INPUT"):
        sh(*inside, "iptables", "-A", chain, "-i", "wan", "-m", "conntrack", "--ctstate", "ESTABLISHED,RELATED", "-j", "ACCEPT")
        sh(*inside, "iptables", "-A", chain, "-i", "wan", "-j", "DROP")


def far_off(n):
    """The way from home `n` to the others takes as long as a real one."""
    g = ("ip", "-n", "gnet")
    slow = os.path.join(os.path.dirname(os.path.abspath(__file__)), "slow.py")
    sh(*g, "link", "add", f"in{n}", "type", "veth", "peer", "name", f"at{n}")
    sh(*g, "link", "set", f"up{n}", "nomaster")
    sh(*g, "link", "set", f"at{n}", "master", "wide", "up")
    sh(*g, "link", "set", f"in{n}", "up")
    # The two ends in the middle belong to nobody: whoever asks for an address
    # there hears from the internet beyond, and not from this computer at once.
    for end in ("up", "in"):
        sh(*g, "link", "set", f"{end}{n}", "arp", "off")
    for where, device in ((f"gr{n}", "wan"), ("gnet", f"at{n}")):
        sh("ip", "netns", "exec", where, sys.executable, slow, "whole", device)
    SERVED.append(subprocess.Popen(["ip", "netns", "exec", "gnet", sys.executable, slow, f"up{n}", f"in{n}"]))
    began = time.time()
    while "bytes from" not in sh("ip", "netns", "exec", f"gr{n}", "ping", "-c", "1", "-W", "1", "203.0.113.10", check=False):
        assert time.time() - began < 20, f"nothing comes over the way from home {n}"
    for peer in range(PEERS):
        said = sh("ip", "netns", "exec", f"gr{n}", "ping", "-c", "3", "-i", "0.1", "-W", "1", f"203.0.113.{10 + peer}", check=False)
        quickest = float(re.search(r"= ([\d.]+)/", said).group(1))
        assert quickest > 26, f"home {n} is {quickest} ms from peer {peer} and back, which is no way at all"


def in_the_open(n):
    """A phone with an address of its own in the internet, and no router before it."""
    phone = f"g{n}"
    sh("ip", "netns", "add", phone)
    sh("ip", "-n", "gnet", "link", "add", f"up{n}", "type", "veth", "peer", "name", "wlan0", "netns", phone)
    sh("ip", "-n", "gnet", "link", "set", f"up{n}", "master", "wide", "up")
    p = ("ip", "-n", phone)
    sh(*p, "addr", "add", f"203.0.113.{100 + n}/24", "dev", "wlan0")
    sh(*p, "link", "set", "lo", "up")
    sh(*p, "link", "set", "wlan0", "up")
    sh(*p, "route", "add", "default", "dev", "wlan0")


HOMES = "10.77.0.0/16"


def doors(through, do):
    """This computer lets both homes out into the internet, and not to each other."""
    sh("iptables", "-t", "nat", do, "POSTROUTING", "-s", HOMES, "-o", through, "-j", "MASQUERADE", check=False)
    for rule in (("-s", HOMES, "-j", "ACCEPT"), ("-d", HOMES, "-j", "ACCEPT"), ("-s", HOMES, "-d", HOMES, "-j", "DROP")):
        sh("iptables", "-I" if do == "-A" else do, "FORWARD", *rule, check=False)


MOST = 16


def clear():
    for name in [f"{kind}{n}" for n in range(1, MOST + 1) for kind in ("g", "gr")] + ["gnet"]:
        sh("ip", "netns", "del", name, check=False)


def way(phone, name):
    return next((m["way"] for m in phone.ask("members")["members"] if m["name"] == name), None)


def cut(off, homes=(1, 2)):
    """Take homes out of the open network, or give it back to them."""
    for n in homes:
        sh("ip", "-n", "gnet", "link", "set", f"up{n}", "down" if off else "up")


def apart(program, meeting, home):
    """Two phones that begin the testnet each for itself, and then meet."""
    for n in (1, 2):
        home_of(n, False)
    cut(True)
    both = [Phone(n, name, program, home, "--meeting", meeting) for n, name in ((1, "Rosa"), (2, "Milo"))]
    PHONES.extend(both)
    for phone in both:
        until(f"{phone.name} is a validator of a testnet of one", lambda p=phone: p.ask("testnet")["state"] == "validator", 150)
    alone = [phone.ask("testnet") for phone in both]
    assert [t["members"] for t in alone] == [1, 1] and alone[0]["chain_id"] == alone[1]["chain_id"], alone
    cut(False)
    for phone in both:
        phone.moves()
    until("they meet, and it is one testnet with both of them", lambda: (lambda a, b: a["state"] == b["state"] == "validator"
          and a["members"] == b["members"] == 2 and a["height"] == b["height"])(*(p.ask("testnet") for p in both)), 300)
    until("and each has something to try things with", lambda: all(p.ask("wallet")["balance"] for p in both), 90)
    before = both[1].ask("wallet")["balance"]
    both[0].confirmed("wallet.send", to=both[1].ask("status")["address"], amount=3_000_000)
    until("which one gives the other", lambda: both[1].ask("wallet")["balance"] == before + 3_000_000, 60)


def code(program, meeting, home):
    """Twelve letters go from one phone to the other, and nothing else."""
    for n in (1, 2):
        home_of(n, True)
    rosa, milo = (Phone(n, name, program, home, "--meeting", meeting) for n, name in ((1, "Rosa"), (2, "Milo")))
    PHONES.extend((rosa, milo))
    rosa.ask("garden.found", name="Far")
    until("Rosa founds a garden", rosa.open, 60)
    until("and is in the open network", lambda: (rosa.ask("status")["wide"] or {}).get("relays", 0) > 0, 60)
    given = rosa.ask("garden.invite")
    assert re.fullmatch(r"[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){2}", given["code"]), given
    # The same letters while they are good for another day.
    assert rosa.ask("garden.invite")["code"] == given["code"]
    # Read out over a telephone and written down as it was heard.
    heard = given["code"].lower().replace("-", " ").replace("0", "o").replace("1", "l")
    began = time.time()
    milo.ask("garden.join", invite=heard)
    until("Milo joins from another home by what he heard", milo.open, 60)
    print(f"  {time.time() - began:5.1f} s  from twelve letters to the garden", flush=True)
    for phone in PHONES:
        phone.ask("profile.set", name=phone.name)
    until("they know each other", lambda: rosa.names() == milo.names() == ["Milo", "Rosa"], 60)
    # Letters nobody has given lead nowhere, and the page is told so.
    status, body = milo.http("POST", "/v1/call", json.dumps({"method": "garden.join", "params": {"invite": "ZZZZ-ZZZZ-ZZZZ"}}).encode())
    assert json.loads(body)["error"]["code"] == "code_unknown", (status, body)
    print("         and letters nobody gave lead nowhere", flush=True)
    assert all(p.app.poll() is None for p in PHONES)


def wifi_and_mobile():
    """Both phones on the Wi-Fi of home 1; the second has a leg in home 2 too,
    which is its mobile network, and one of the two is up."""
    for n in (1, 2):
        home_of(n, True)
    r, p = ("ip", "-n", "gr1"), ("ip", "-n", "g2")
    sh(*r, "link", "add", "wifi", "type", "bridge", "mcast_snooping", "0")
    sh(*r, "addr", "del", "192.168.1.1/24", "dev", "lan")
    sh(*r, "addr", "add", "192.168.1.1/24", "dev", "wifi")
    sh(*r, "link", "set", "lan", "master", "wifi")
    sh(*r, "link", "set", "wifi", "up")
    sh(*p, "link", "set", "wlan0", "down")
    sh(*p, "link", "set", "wlan0", "name", "rmnet0")
    sh(*p, "addr", "flush", "dev", "rmnet0")
    sh(*p, "addr", "add", "10.9.9.20/24", "dev", "rmnet0")
    sh("ip", "-n", "gr2", "addr", "flush", "dev", "lan")
    sh("ip", "-n", "gr2", "addr", "add", "10.9.9.1/24", "dev", "lan")
    sh(*r, "link", "add", "lan2", "type", "veth", "peer", "name", "wlan0", "netns", "g2")
    sh(*r, "link", "set", "lan2", "master", "wifi", "up")
    sh(*p, "addr", "add", "192.168.1.21/24", "dev", "wlan0")
    on_the_wifi(True)


def on_the_wifi(there):
    ways = (("rmnet0", "10.9.9.1"), ("wlan0", "192.168.1.1"))
    (off, _), (on, router) = ways if there else reversed(ways)
    sh("ip", "-n", "g2", "link", "set", off, "down")
    sh("ip", "-n", "g2", "link", "set", on, "up")
    sh("ip", "-n", "g2", "route", "replace", "default", "via", router)


def leave(program, meeting, home):
    """Two phones on one Wi-Fi, and one of them walks out of it."""
    wifi_and_mobile()
    rosa = Phone(1, "Rosa", program, home, "--meeting", meeting)
    PHONES.append(rosa)
    rosa.ask("garden.found", name="At home")
    until("Rosa founds a garden", rosa.open, 60)
    until("and is in the open network", lambda: (rosa.ask("status")["wide"] or {}).get("relays", 0) > 0, 60)
    milo = Phone(2, "Milo", program, home, "--meeting", meeting)
    PHONES.append(milo)
    milo.ask("garden.join", invite=rosa.ask("garden.invite")["invite"])
    until("Milo joins on the same Wi-Fi", milo.open, 120)
    for phone in PHONES:
        phone.ask("profile.set", name=phone.name)
    until("they know each other", lambda: rosa.names() == milo.names() == ["Milo", "Rosa"], 120)
    until("their way is near", lambda: way(rosa, "Milo") == way(milo, "Rosa") == "near", 60)
    chat = rosa.ask("chat.open", **{"with": [milo.ask("status")["address"]]})["session"]
    rosa.ask("chat.send", session=chat, text="Are you at home")
    until("he reads a message", lambda: milo.chat_ending_in("Are you at home"), 60)

    # Neither of them waits for the other's pings to go unanswered.
    for speaker, hearer, text in ((rosa, milo, "Bring some bread"), (milo, rosa, "They have none left")):
        time.sleep(5)
        on_the_wifi(False)
        milo.moves()
        speaker.ask("chat.send", session=chat, text=text)
        until(f"he walks out of it, and {hearer.name} reads what {speaker.name} says", lambda: hearer.chat_ending_in(text), 45)
        until("over the internet", lambda: way(rosa, "Milo") in ("direct", "relay") and way(milo, "Rosa") in ("direct", "relay"), 30)
        time.sleep(5)
        on_the_wifi(True)
        milo.moves()
        speaker.ask("chat.send", session=chat, text=text + ", yes")
        until(f"he comes back into it, and {hearer.name} reads on", lambda: hearer.chat_ending_in(text + ", yes"), 45)
        until("near by again", lambda: way(rosa, "Milo") == way(milo, "Rosa") == "near", 60)
    assert all(p.app.poll() is None for p in PHONES)


def three(program, meeting, home):
    """Three phones in three homes, each reached by the others over relays."""
    for n in (1, 2, 3):
        home_of(n, True)
    rosa = Phone(1, "Rosa", program, home, "--meeting", meeting)
    PHONES.append(rosa)
    rosa.ask("garden.found", name="Three homes")
    until("Rosa founds a garden", rosa.open, 60)
    until("and is in the open network", lambda: (rosa.ask("status")["wide"] or {}).get("relays", 0) > 0, 60)
    rosa.ask("post", text="From my home")
    until("she writes something", lambda: rosa.feed() == ["From my home"], 60)
    # An invite says at which relay the phone is that gave it.
    nobody = os.path.join(home, "nobody.json")
    with open(nobody, "w") as out:
        json.dump({"first": ["/ip4/203.0.113.250/tcp/4001/p2p/12D3KooWRwcJjzcbrb6qHqhDYPWjhXsz5yQbaL4sCS6LAgjaQdVp"]}, out)
    for n, name in ((2, "Milo"), (3, "Ines")):
        phone = Phone(n, name, program, home, "--meeting", meeting if n == 2 else nobody)
        phone.ask("garden.join", invite=PHONES[-1].ask("garden.invite")["invite"])
        PHONES.append(phone)
        until(f"{name} joins from another home{'' if n == 2 else ', knowing nobody out there,'} and reads it", lambda p=phone: p.open() and p.feed() == ["From my home"], 60)
    milo, ines = PHONES[1:]
    for phone in PHONES:
        phone.ask("profile.set", name=phone.name)
    names = ["Ines", "Milo", "Rosa"]
    until("everyone is here", lambda: all(p.here() == names for p in PHONES), 120)
    assert {way(p, name) for p in PHONES for name in names if name != p.name} == {"relay"}
    picture = os.urandom(300_000)
    began = time.time()
    milo.share_picture("From mine", picture)
    until("a picture of his", lambda: all(len(p.feed()) == 2 for p in PHONES), 120)
    media = rosa.ask("feed")["posts"][0]["media"][0]
    until("arrives whole at both others", lambda: all(p.http("GET", "/v1/object/" + media["object"]) == (200, picture) for p in PHONES), 120)
    print(f"  {time.time() - began:5.1f} s  for {len(picture) // 1000} kB", flush=True)
    chat = rosa.ask("chat.open", **{"with": [p.ask("status")["address"] for p in (milo, ines)]})["session"]
    rosa.ask("chat.send", session=chat, text="All of us")
    until("they read what she says to both", lambda: all(p.chat_ending_in("All of us") for p in (milo, ines)), 60)
    # Whoever is switched off says so: nobody waits for an answer first.
    rosa.switch_off()
    until("Rosa is seen to leave", lambda: all(p.here() == ["Ines", "Milo"] for p in (milo, ines)), 30)
    milo.ask("post", text="She is away")
    until("and the garden goes on", lambda: "She is away" in ines.feed(), 60)
    rosa.switch_on()
    until("she reads it when she is back", lambda: rosa.open() and "She is away" in rosa.feed(), 90)
    until("and everyone is here", lambda: all(p.here() == names for p in PHONES), 60)
    assert all(p.app.poll() is None for p in PHONES)


def founded(program, meeting, home):
    rosa = Phone(1, "Rosa", program, home, "--meeting", meeting)
    PHONES.append(rosa)
    rosa.ask("garden.found", name="Far")
    until("Rosa founds a garden", rosa.open, 60)
    until("and is in the open network", lambda: (rosa.ask("status")["wide"] or {}).get("relays", 0) > 0, 60)
    rosa.ask("profile.set", name="Rosa")
    return rosa


def sends(one, other, bytes_, seconds):
    """Something of so many bytes goes from one to the other, and is whole there."""
    file = os.urandom(bytes_)
    text = f"{bytes_} of {one.name} {time.time():.0f}"
    began = time.time()
    one.share_picture(text, file)
    until(f"{one.name} shares {bytes_ // 1000} kB", lambda: other.post(text), 240)
    media = other.post(text)["media"][0]
    until(f"it is whole at {other.name}'s", lambda: other.http("GET", "/v1/object/" + media["object"]) == (200, file), seconds)
    took = time.time() - began
    print(f"  {took:5.1f} s  for {bytes_ // 1000} kB, {bytes_ / 1000 / took:.0f} kB/s", flush=True)
    # Nobody else had to keep it.
    return media


def large(program, meeting, home):
    for n in (1, 2):
        home_of(n, True)
    in_the_open(3)
    rosa = founded(program, meeting, home)
    milo = Phone(2, "Milo", program, home, "--meeting", meeting)
    PHONES.append(milo)
    invite = rosa.ask("garden.invite")["invite"]
    milo.ask("garden.join", invite=invite)
    until("Milo joins", milo.open, 240)
    milo.ask("profile.set", name="Milo")
    until("they know each other", lambda: rosa.names() == milo.names() == ["Milo", "Rosa"], 120)
    until("over relays", lambda: way(rosa, "Milo") == way(milo, "Rosa") == "relay", 90)
    sends(milo, rosa, 600_000, 240)
    sends(rosa, milo, 4_000_000, 600)
    theo = Phone(3, "Theo", program, home, "--meeting", meeting)
    PHONES.append(theo)
    theo.ask("garden.join", invite=rosa.ask("garden.invite")["invite"])
    until("Theo joins from the open", theo.open, 240)
    theo.ask("profile.set", name="Theo")
    until("he has a direct way to both", lambda: way(rosa, "Theo") == way(milo, "Theo") == "direct", 120)
    time.sleep(5)
    media = sends(milo, rosa, 60_000_000, 300)
    name = media["object"].removeprefix("0x")
    assert not any(name in file for _, _, files in os.walk(theo.dir) for file in files), "Theo keeps what he only passed on"


def together(program, meeting, home):
    for n in (1, 2, 3):
        home_of(n, True)
    rosa = founded(program, meeting, home)
    invites = [rosa.ask("garden.invite")["invite"] for _ in range(2)]
    milo, ines = (Phone(n, name, program, home, "--meeting", meeting) for n, name in ((2, "Milo"), (3, "Ines")))
    PHONES.extend((milo, ines))
    time.sleep(12)
    began = time.time()
    for phone, invite in zip((milo, ines), invites):
        phone.ask("garden.join", invite=invite)
    until("two join at once", lambda: milo.open() and ines.open(), 240)
    joined = time.time()
    milo.ask("profile.set", name="Milo")
    ines.ask("profile.set", name="Ines")
    until("and each has a way to the other", lambda: way(milo, "Ines") and way(ines, "Milo"), 90)
    print(f"  {time.time() - began:5.1f} s  from the invites, {time.time() - joined:.1f} s from the last of them", flush=True)


def live(program, meeting, home):
    """Three in three homes walk about in the game of their garden, and call each
    other with a picture: what one does now, the others see now."""
    # The first two reach each other by themselves, and the third over a relay.
    for n in (1, 2, 3):
        home_of(n, n == 3)
        far_off(n)
    rosa = founded(program, meeting, home)
    invites = [rosa.ask("garden.invite")["invite"] for _ in range(2)]
    milo, ines = (Phone(n, name, program, home, "--meeting", meeting) for n, name in ((2, "Milo"), (3, "Ines")))
    PHONES.extend((milo, ines))
    for phone, invite in zip((milo, ines), invites):
        phone.ask("garden.join", invite=invite)
        until(f"{phone.name} joins", phone.open, 240)
        phone.ask("profile.set", name=phone.name)
    until("everyone has a way to everyone", lambda: all(way(p, q.name) for p in PHONES for q in PHONES if p is not q), 120)
    print("         " + ", ".join(f"{p.name} to {q.name} {way(p, q.name)}" for p in PHONES for q in PHONES if p.n < q.n), flush=True)
    garden = rosa.ask("status")["gardens"][0]["chain_id"]
    key = {p.name: bytes.fromhex(p.ask("status")["address"][2:]) for p in PHONES}
    pages = {p.name: Now(p, garden) for p in PHONES}
    walks = True

    def walk(name):
        while walks:
            pages[name].say(Now.LAND, struct.pack(">d", time.time()))
            time.sleep(0.1)
    for name in ("Rosa", "Milo", "Ines"):
        threading.Thread(target=walk, args=(name,), daemon=True).start()
    everybody = lambda: all(len({body[:32] for _, body in pages[p.name].of(Now.LAND)}) == 2 for p in PHONES)
    until("each sees the two others walk", everybody, 60)
    time.sleep(6)
    for p in PHONES:
        for q in PHONES:
            if p is q:
                continue
            seen = [at - struct.unpack(">d", body[32:])[0] for at, body in pages[p.name].of(Now.LAND) if body[:32] == key[q.name]][-40:]
            seen.sort()
            print(f"         {p.name} sees {q.name} {seen[len(seen) // 2] * 1000:.0f} ms ago, at most {seen[-1] * 1000:.0f} ms ({len(seen)} times)", flush=True)
            assert len(seen) == 40 and seen[20] < 0.4, seen
    assert sorted(rosa.ask("land.who")["people"]) == sorted(p.ask("status")["address"] for p in PHONES)
    # One closes the page: the others see them go.
    walks = False
    time.sleep(0.3)
    pages["Milo"].close()
    until("Milo is seen to go", lambda: all(any(body[:32] == key["Milo"] for _, body in pages[n].of(Now.LEFT)) for n in ("Rosa", "Ines")), 5)
    pages["Milo"] = Now(milo, garden)

    # A word is read as soon as it is said, and not when a phone looks next.
    chat = rosa.ask("chat.open", **{"with": [p.ask("status")["address"] for p in (milo, ines)]})["session"]
    rosa.ask("chat.send", session=chat, text="Hello")
    until("both read hello", lambda: all(p.chat_ending_in("Hello") for p in (milo, ines)), 30)
    for n in range(4):
        time.sleep(3)
        text = f"And this is {n}"
        ines.ask("chat.send", session=chat, text=text)
        until(f"{text} is read", lambda: all(p.chat_ending_in(text) for p in (rosa, milo)), 5)

    # A call, as a page holds it: twenty pictures a second, a whole one now and
    # then and whenever something was lost, and larger ones or smaller ones as
    # the way allows (src/garden/talk.ts).
    call = rosa.ask("call.start", **{"with": [p.ask("status")["address"] for p in (milo, ines)], "video": True})["session"]
    until("both phones ring", lambda: all(any(n["kind"] == "call" for n in p.notices) for p in (milo, ines)), 40)
    for phone in (milo, ines):
        phone.ask("call.say", session=call, word="here")
    raw = bytes.fromhex(call.removeprefix("0x"))
    for page in pages.values():
        page.say(Now.LOOKS, raw + b"\0")
    time.sleep(2)
    sizes = (1_400, 3_000, 6_900, 13_700)
    step, fell, well, least, wholes, sent = ({p.name: of for p in PHONES} for of in (1, 0, 0.0, 9.0, 0, 0))

    def lateness(p, q, since):
        came = pages[p.name].of(Now.CALL)
        return [at - struct.unpack(">d", body[68:76])[0] for at, body in came if body[32:64] == key[q.name] and at > since]

    def worse(name, now):
        if now - well[name] > 0.7:
            step[name], well[name] = max(0, step[name] - 1), now
            fell[name] += 1

    began = time.time()
    n = 0
    while time.time() - began < 20:
        now = time.time()
        for p in PHONES:
            name = p.name
            lost = len(pages[name].of(Now.WHOLE))
            whole = n % 60 == 0 or lost > wholes[name]
            if lost > wholes[name]:
                worse(name, now)
            wholes[name] = lost
            if n % 10 == 9:
                late = max((max(lateness(q, p, now - 0.5), default=0) for q in PHONES if q is not p))
                least[name] = min(least[name] + 0.002, late or 9.0)
                over = late - least[name]
                if over > 0.52:
                    worse(name, now)
                elif over > 0.16:
                    well[name] = now
                elif now - well[name] > 2.6 * min(6, 1 + fell[name]):
                    step[name], well[name] = min(len(sizes) - 1, step[name] + 1), now
            picture = os.urandom(sizes[step[name]] * (5 if whole else 1))
            sent[name] += len(picture)
            pages[name].say(Now.CALL, raw + struct.pack(">d", now) + picture)
        n += 1
        time.sleep(max(0, began + n / 20 - time.time()))
    time.sleep(2)
    print("         " + ", ".join(f"{name} showed {much * 8 / 20_000:.0f} kbit/s and began anew {wholes[name]} times" for name, much in sent.items()), flush=True)
    for p in PHONES:
        for q in PHONES:
            if p is q:
                continue
            late = sorted(lateness(p, q, began))
            print(f"         {p.name} sees {len(late)} of {n} pictures of {q.name}, {late[len(late) // 2] * 1000:.0f} ms late, 95 of 100 within {late[len(late) * 95 // 100] * 1000:.0f} ms", flush=True)
            assert len(late) > n * 0.7 and late[len(late) // 2] < 0.3 and late[len(late) * 95 // 100] < 2.0, late
    # Whoever looks at the codes sees them, their own too.
    assert not pages["Rosa"].of(Now.SYMBOL)
    pages["Rosa"].say(Now.LOOKS, raw + b"\1")
    time.sleep(0.3)
    pages["Rosa"].say(Now.CALL, raw + os.urandom(3_000))
    pages["Milo"].say(Now.CALL, raw + os.urandom(3_000))
    until("the codes are drawn for whoever looks", lambda: pages["Rosa"].of(Now.SYMBOL) and len(pages["Rosa"].of(Now.CALL)[-1][1]) > 3_100, 5)
    rosa.ask("call.end", session=call)
    assert all(p.app.poll() is None for p in PHONES)


def outage(program, meeting, home):
    """The internet goes and comes back, and the phones find out by themselves."""
    for n in (1, 2):
        home_of(n, True)
    rosa, milo = (Phone(n, name, program, home, "--meeting", meeting) for n, name in ((1, "Rosa"), (2, "Milo")))
    PHONES.extend((rosa, milo))
    rosa.ask("garden.found", name="Far")
    until("Rosa founds a garden", rosa.open, 60)
    until("and is in the open network", lambda: (rosa.ask("status")["wide"] or {}).get("relays", 0) > 0, 60)
    milo.ask("garden.join", invite=rosa.ask("garden.invite")["invite"])
    until("Milo joins from another home", milo.open, 60)
    for phone in PHONES:
        phone.ask("profile.set", name=phone.name)
    names = ["Milo", "Rosa"]
    until("they know each other", lambda: rosa.names() == milo.names() == names, 60)
    chat = rosa.ask("chat.open", **{"with": [milo.ask("status")["address"]]})["session"]
    rosa.ask("chat.send", session=chat, text="Are you there")
    until("he reads a message", lambda: milo.chat_ending_in("Are you there"), 60)
    for homes, where in (((2,), "his home"), ((1, 2), "both homes")):
        cut(True, homes)
        gone = time.time()
        # Neither of them knows it yet. What she says is said all the same.
        rosa.ask("chat.send", session=chat, text=f"Cut off at {where}")
        assert time.time() - gone < 6, f"her words were held up for {time.time() - gone:.1f} s"
        with rosa.looks(), milo.looks():
            until(f"the internet is gone at {where}, and they see it", lambda: rosa.here() == ["Rosa"] and milo.here() == ["Milo"], 100)
        rosa.ask("chat.send", session=chat, text=f"No internet at {where}")
        time.sleep(max(0, 100 - (time.time() - gone)))
        cut(False, homes)
        until("it is back, and he reads what she said meanwhile", lambda: milo.said(chat)[-2:] == [f"Cut off at {where}", f"No internet at {where}"], 30)
        until("and both are here", lambda: rosa.here() == milo.here() == names, 30)
    assert all(p.app.poll() is None for p in PHONES)


def told(phone, last):
    """What a phone wrote down of its ways."""
    phone.log.flush()
    text = open(phone.dir + ".log", errors="replace").read()
    words = re.compile(r"Relay|Word|phone|way|router|testnet|circuit|network again|ERROR|panick")
    lines = [line for line in text.splitlines() if words.search(line) and "Cannot compute" not in line]
    print(f"--- {phone.name}\n" + "\n".join(lines[-last:]), flush=True)


def crowd(program, meeting, home):
    """Two phones in an open network of hundreds, which all have to be asked."""
    for n in (1, 2):
        home_of(n, True)
    rosa, milo = (Phone(n, name, program, home, "--meeting", meeting) for n, name in ((1, "Rosa"), (2, "Milo")))
    PHONES.extend((rosa, milo))
    rosa.ask("garden.found", name="Far")
    until("Rosa founds a garden", rosa.open, 60)
    until("and others in the open network relay for her", lambda: (rosa.ask("status")["wide"] or {}).get("relays", 0) > 0, 60)
    # By now the phones have asked their way through the crowd.
    time.sleep(8)
    milo.ask("garden.join", invite=rosa.ask("garden.invite")["invite"])
    until("Milo joins from another home", milo.open, 40)
    for phone in PHONES:
        phone.ask("profile.set", name=phone.name)
    until("they know each other", lambda: rosa.names() == milo.names() == ["Milo", "Rosa"], 60)
    chat = rosa.ask("chat.open", **{"with": [milo.ask("status")["address"]]})["session"]

    def move(n, last=[101, 102, 200]):
        sh("ip", "-n", f"gr{n}", "addr", "del", f"203.0.113.{last[n - 1]}/24", "dev", "wan")
        last[n - 1], last[2] = last[2], last[2] + 1
        sh("ip", "-n", f"gr{n}", "addr", "add", f"203.0.113.{last[n - 1]}/24", "dev", "wan")
        sh("ip", "netns", "exec", f"gr{n}", "conntrack", "-F", check=False)
        PHONES[n - 1].moves()

    def elsewhere(homes, text, seconds):
        for n in homes:
            move(n)
        rosa.ask("chat.send", session=chat, text=text)
        until(text, lambda: milo.chat_ending_in(text), seconds)

    rosa.ask("chat.send", session=chat, text="Here")
    until("he reads a message", lambda: milo.chat_ending_in("Here"), 60)
    for text in ("he is in another network and reads on", "and in the next one"):
        elsewhere((2,), text, 25)
        time.sleep(10)
    elsewhere((1, 2), "both are in other networks at once, and he reads on", 60)
    # She moves while his phone is off. All that leads him to her is her word.
    milo.switch_off()
    move(1)
    time.sleep(10)
    text = "she moved while his phone was off, and he reads on"
    rosa.ask("chat.send", session=chat, text=text)
    milo.switch_on()
    until(text, lambda: milo.chat_ending_in(text), 60)
    # Relays come and go out there. Here most of them go at once, and those
    # the phones began with are among them.
    time.sleep(15)
    for peer in SERVED[:3]:
        peer.kill()
    text = "most of the others are gone, and he reads on"
    rosa.ask("chat.send", session=chat, text=text)
    until(text, lambda: milo.chat_ending_in(text), 150)


def world(program, meeting, home):
    """Two phones in the open network itself: nobody in it knows of them."""
    through = json.loads(sh("ip", "-j", "route", "show", "default"))[0]["dev"]
    clear()
    sh("sysctl", "-qw", "net.ipv4.ip_forward=1")
    doors(through, "-A")
    try:
        for n in (1, 2):
            home_of(n, False, through)
        both = []
        for n, name in ((1, "Rosa"), (2, "Milo")):
            phone = Phone(n, name, program, home, "--meeting", meeting)
            both.append(phone)
            PHONES.append(phone)
            phone.confirmed("testnet.set", serve=False)
            # A phone is told its name servers by the network it is on.
            phone.moves("1.1.1.1", "8.8.8.8")
        rosa, milo = both
        rosa.ask("garden.found", name="Far")
        until("Rosa founds a garden", rosa.open, 60)
        until("and others in the open network relay for her", lambda: (rosa.ask("status")["wide"] or {}).get("relays", 0) > 0, 240)
        rosa.ask("profile.set", name="Rosa")
        rosa.ask("post", text="From my home")
        until("she writes something", lambda: rosa.feed() == ["From my home"], 60)
        invite = rosa.ask("garden.invite")["invite"]
        print(f"         an invite of {len(invite)} letters", flush=True)
        began = time.time()
        milo.ask("garden.join", invite=invite)
        until("Milo joins from another home, by the invite alone", milo.open, 600)
        until("and reads what she wrote", lambda: milo.feed() == ["From my home"], 300)
        print(f"  {time.time() - began:5.1f} s  from the invite to the first post", flush=True)
        milo.ask("profile.set", name="Milo")
        until("they know each other", lambda: rosa.names() == milo.names() == ["Milo", "Rosa"], 240)
        print(f"         their way is {way(rosa, 'Milo')}", flush=True)
        picture = os.urandom(200_000)
        began = time.time()
        milo.share_picture("From mine", picture)
        until("a picture of his", lambda: len(rosa.feed()) == 2, 400)
        media = rosa.ask("feed")["posts"][0]["media"][0]
        until("arrives whole at hers", lambda: rosa.http("GET", "/v1/object/" + media["object"]) == (200, picture), 400)
        print(f"  {time.time() - began:5.1f} s  for {len(picture) // 1000} kB", flush=True)
        chat = rosa.ask("chat.open", **{"with": [milo.ask("status")["address"]]})["session"]
        rosa.ask("chat.send", session=chat, text="Can you hear me")
        until("he reads a message", lambda: milo.chat_ending_in("Can you hear me"), 120)
        # From here on neither knows where the other is, nor its name out
        # there. All that is left is the word each leaves in the open network.
        for text in ("both come back under other names at once, and he reads on", "and once more"):
            time.sleep(20)
            for phone in both:
                phone.moves("1.1.1.1", "8.8.8.8")
            rosa.ask("chat.send", session=chat, text=text)
            until(text, lambda: milo.chat_ending_in(text), 300)
        milo.switch_off()
        rosa.moves("1.1.1.1", "8.8.8.8")
        time.sleep(40)
        text = "she did so while his phone was off, and he reads on"
        rosa.ask("chat.send", session=chat, text=text)
        milo.switch_on()
        milo.moves("1.1.1.1", "8.8.8.8")
        until(text, lambda: milo.chat_ending_in(text), 300)
        # Nobody made this network up: how it went is worth reading every time.
        for phone in both:
            told(phone, 150)
        print("two homes in the open network: done")
    finally:
        doors(through, "-D")


def main():
    program, public = (os.path.abspath(p) for p in sys.argv[1:3])
    kind = sys.argv[3] if len(sys.argv) > 3 else "direct"
    home = tempfile.mkdtemp(prefix="garden-far-")
    try:
        if kind == "world":
            world(program, public, home)
            return
        meeting = internet(public, home, kind == "crowd")
        alone = {"apart": apart, "code": code, "leave": leave, "three": three, "outage": outage, "crowd": crowd, "large": large, "together": together, "live": live}
        if kind in alone:
            alone[kind](program, meeting, home)
            print(f"{'three' if kind in ('three', 'large', 'together', 'live') else 'two'} homes, {kind}: done")
            return
        for n in (1, 2):
            home_of(n, kind == "relay")
        rosa = Phone(1, "Rosa", program, home, "--meeting", meeting)
        PHONES.append(rosa)
        rosa.ask("garden.found", name="Far")
        until("Rosa founds a garden", rosa.open, 60)
        until("and is in the open network", lambda: (rosa.ask("status")["wide"] or {}).get("relays", 0) > 0, 60)
        rosa.ask("profile.set", name="Rosa")
        rosa.ask("post", text="From my home")
        until("she writes something", lambda: rosa.feed() == ["From my home"], 60)
        until("she is a validator of the testnet, its first", lambda: rosa.ask("testnet")["state"] == "validator", 150)
        until("and was given something to try it with", lambda: rosa.ask("wallet")["balance"] == 1_000_000_000, 60)

        milo = Phone(2, "Milo", program, home, "--meeting", meeting)
        PHONES.append(milo)
        began = time.time()
        milo.ask("garden.join", invite=rosa.ask("garden.invite")["invite"])
        until("Milo joins from another home, by the invite alone", milo.open, 240)
        until("and reads what she wrote", lambda: milo.feed() == ["From my home"], 120)
        print(f"  {time.time() - began:5.1f} s  from the invite to the first post", flush=True)
        milo.ask("profile.set", name="Milo")
        until("they know each other", lambda: rosa.names() == milo.names() == ["Milo", "Rosa"], 120)
        wanted = "direct" if kind == "direct" else "relay"
        until(f"their way is {wanted}", lambda: way(rosa, "Milo") == way(milo, "Rosa") == wanted, 90)

        picture = os.urandom(600_000)
        began = time.time()
        milo.share_picture("From mine", picture)
        until("a picture of his", lambda: len(rosa.feed()) == 2, 240)
        media = rosa.ask("feed")["posts"][0]["media"][0]
        until("arrives whole at hers", lambda: rosa.http("GET", "/v1/object/" + media["object"]) == (200, picture), 240)
        print(f"  {time.time() - began:5.1f} s  for {len(picture) // 1000} kB", flush=True)

        address = milo.ask("status")["address"]
        chat = rosa.ask("chat.open", **{"with": [address]})["session"]
        rosa.ask("chat.send", session=chat, text="Can you hear me")
        until("he reads a message", lambda: milo.chat_ending_in("Can you hear me"), 60)
        call = rosa.ask("call.start", **{"with": [address], "video": False})["session"]
        until("his phone rings", lambda: any(n["kind"] == "call" for n in milo.notices), 40)
        milo.ask("call.say", session=call, word="here")
        until("he answers", lambda: any(f.get("word") == "here" for f in rosa.ask("call.next", session=call)["frames"]), 30)
        late = []
        for n in range(20):
            sound = base64.urlsafe_b64encode(b"%04d" % n + os.urandom(300)).decode().rstrip("=")
            sent = time.time()
            rosa.ask("call.push", session=call, media=sound)
            while not any(f.get("media") == sound for f in milo.ask("call.next", session=call)["frames"]):
                assert time.time() - sent < 20, "a piece of the call is lost"
                time.sleep(0.02)
            late.append(time.time() - sent)
        late.sort()
        print(f"  {late[10]:5.2f} s  a piece of the call on its way, the slowest {late[-1]:.2f} s", flush=True)
        rosa.ask("call.end", session=call)

        until("he is a validator of the testnet too", lambda: milo.ask("testnet")["state"] == "validator", 180)
        one = until("and it is one chain", lambda: (lambda a, b: a if a["members"] == b["members"] == 2 and a["height"] == b["height"]
                    and a["here"] == b["here"] == 2 else None)(rosa.ask("testnet"), milo.ask("testnet")), 120)
        print(f"         testnet {one['month']}, chain {one['chain_id']}, height {one['height']}", flush=True)
        until("he was given something too", lambda: milo.ask("wallet")["balance"] == 1_000_000_000, 60)
        rosa.confirmed("wallet.send", to=address, amount=5_000_000)
        until("and gets five BUD of hers", lambda: milo.ask("wallet")["balance"] == 1_005_000_000, 60)

        # His phone changes networks: the router gives it another address.
        sh("ip", "-n", "gr2", "addr", "del", "203.0.113.102/24", "dev", "wan")
        sh("ip", "-n", "gr2", "addr", "add", "203.0.113.202/24", "dev", "wan")
        sh("ip", "netns", "exec", "gr2", "conntrack", "-F", check=False)
        milo.moves()
        rosa.ask("chat.send", session=chat, text="Where are you now")
        until("he changes networks and reads on", lambda: milo.chat_ending_in("Where are you now"), 150)
        assert all(p.app.poll() is None for p in PHONES)
        print(f"two homes, {kind}: done")
    except BaseException:
        for phone in PHONES:
            told(phone, 60)
        raise
    finally:
        for phone in PHONES:
            if phone.app.poll() is None:
                phone.switch_off()
        for peer in SERVED:
            peer.kill()
        clear()
        if os.environ.get("KEEP"):
            print(home)
        else:
            shutil.rmtree(home, ignore_errors=True)


if __name__ == "__main__":
    main()
