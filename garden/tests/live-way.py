#!/usr/bin/env python3
"""How well those who walk about together hear each other in the open network,
where no two of them reach each other without a relay: the worst there is.

    sudo python3 garden/tests/live-way.py <garden-dev> garden/android/app/src/main/assets/meeting.json [how many] [seconds]

Each has a home of their own behind one and the same router. They come into the
game of their garden, walk, leave, and come again; and then the same out on the
land. What is measured is when everybody is heard by everybody, how late and how
often, and every silence of more than two seconds.
"""
import json
import os
import shutil
import struct
import sys
import tempfile
import threading
import time

from far import clear, doors, home_of, told, way
from land import LOT, Wanderer
from phones import PHONES, Now, sh, until

NAMES = ("Rosa", "Milo", "Ines", "Theo", "Lena", "Deniz")


def walk(phones, garden, spot=None, seconds=90):
    """All of them come in at once, walk about, and leave."""
    began = time.time()
    pages = {p.name: Now(p, garden) for p in phones}
    key = {p.name: bytes.fromhex(p.address()[2:]) for p in phones}
    goes = [True]

    def steps(p):
        told_ = 0.0
        while goes[0]:
            try:
                if spot and time.time() - told_ > 9:
                    told_ = time.time()
                    pages[p.name].say(LOT, struct.pack(">ii", *spot[p.name]))
                pages[p.name].say(Now.LAND, struct.pack(">d", time.time()) + bytes(60))
            except OSError:
                return
            time.sleep(0.1)

    threads = [threading.Thread(target=steps, args=(p,), daemon=True) for p in phones]
    for thread in threads:
        thread.start()
    pairs = [(p.name, q.name) for p in phones for q in phones if p is not q]
    first = {}
    while len(first) < len(pairs) and time.time() - began < 240:
        for p, q in pairs:
            if (p, q) not in first and any(body[:32] == key[q] for _, body in pages[p].of(Now.LAND)):
                first[p, q] = time.time() - began
        time.sleep(0.2)
    for p, q in pairs:
        print(f"         {p} hears {q} after {first.get((p, q), float('nan')):.1f} s", flush=True)
    since = time.time()
    time.sleep(seconds)
    until_ = time.time()
    worst = 0.0
    for p, q in pairs:
        came = sorted((at, at - struct.unpack(">d", body[32:40])[0]) for at, body in pages[p].of(Now.LAND) if body[:32] == key[q] and at >= since)
        times = [since, *(at for at, _ in came), until_]
        gaps = [(a - since, b - a) for a, b in zip(times, times[1:]) if b - a > 2]
        late = sorted(l for _, l in came) or [float("nan")]
        worst = max([worst, *(long for _, long in gaps)])
        print(f"         {p} hears {q} {len(came) / (until_ - since):.1f} times a second, {late[len(late) // 2] * 1000:.0f} ms late, {late[len(late) * 95 // 100] * 1000:.0f} ms at most in 19 of 20; silences {', '.join(f'{long:.1f} s at {at:.0f}' for at, long in gaps) or 'none'}", flush=True)
    goes[0] = False
    time.sleep(0.3)
    for p in phones:
        pages[p.name].say(Now.LEFT)
        pages[p.name].close()
    return max(first.values(), default=float("nan")), worst


def ways(phones):
    """What each of them goes over, as its app says."""
    for p in phones:
        with open(p.dir + ".log", errors="replace") as log:
            lines = [line for line in log if "wide::host" in line]
        for line in lines[-14:]:
            print(f"         {p.name}: {line.strip()[:210]}", flush=True)


def main():
    program, meeting = (os.path.abspath(p) for p in sys.argv[1:3])
    many, seconds = (int(n) for n in [*sys.argv[3:], "3", "90"][:2]) if len(sys.argv) > 3 else (3, 90)
    through = json.loads(sh("ip", "-j", "route", "show", "default"))[0]["dev"]
    clear()
    sh("sysctl", "-qw", "net.ipv4.ip_forward=1")
    doors(through, "-A")
    home = tempfile.mkdtemp(prefix="garden-way-")
    try:
        for n in range(1, many + 1):
            home_of(n, False, through)
            os.makedirs(f"/etc/netns/g{n}", exist_ok=True)
            with open(f"/etc/netns/g{n}/resolv.conf", "w") as names:
                names.write("nameserver 1.1.1.1\nnameserver 8.8.8.8\n")
        for n, name in enumerate(NAMES[:many], 1):
            phone = Wanderer(n, name, program, home, "--meeting", meeting)
            PHONES.append(phone)
            phone.moves("1.1.1.1", "8.8.8.8")
        rosa = PHONES[0]
        rosa.ask("garden.found", name="Home")
        until("Rosa founds a garden", rosa.open, 120)
        garden = rosa.ask("status")["current"]
        for p in PHONES[1:]:
            p.ask("garden.join", invite=rosa.ask("garden.invite", garden=garden)["invite"])
            until(f"{p.name} joins it", lambda p=p: p.line(garden) and p.line(garden)["state"] == "open", 300)
        for p in PHONES:
            p.ask("profile.set", garden=garden, name=p.name)
        until("everybody knows everybody", lambda: all({m["name"] for m in p.ask("members", garden=garden)["members"]} == set(NAMES[:many]) for p in PHONES), 300)
        until("and all of them are validators of the testnet", lambda: all((p.land() or {}).get("chain_id") and p.ask("testnet")["state"] == "validator" for p in PHONES), 600)
        print("         " + ", ".join(f"{p.name} to {q.name} {way(p, q.name)}" for p in PHONES for q in PHONES if p.n < q.n), flush=True)
        time.sleep(60)
        for n in range(3):
            print(f"  the game of their garden, {n + 1}", flush=True)
            first, worst = walk(PHONES, garden, seconds=seconds)
            print(f"  ok     {first:.1f} s until the last is heard by the last, the longest silence {worst:.1f} s", flush=True)
            time.sleep(20)
        ways(PHONES)
        x = 600_000 + int(time.time()) // 60 % 100_000
        spots = {p.name: (x + n, 300) for n, p in enumerate(PHONES)}
        for n in range(3):
            print(f"  out on the land, {n + 1}", flush=True)
            first, worst = walk(PHONES, rosa.land()["chain_id"], spots, seconds)
            print(f"  ok     {first:.1f} s until the last is heard by the last, the longest silence {worst:.1f} s", flush=True)
            time.sleep(20)
        ways(PHONES)
        print("done", flush=True)
    except BaseException:
        for phone in PHONES:
            told(phone, 60)
        raise
    finally:
        for phone in PHONES:
            if phone.app.poll() is None:
                phone.switch_off()
        doors(through, "-D")
        clear()
        shutil.rmtree(home, ignore_errors=True)


if __name__ == "__main__":
    main()
