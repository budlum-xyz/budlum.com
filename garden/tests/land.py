#!/usr/bin/env python3
"""Strangers on the land of the testnet: each in a home of their own, in no
garden together, and nobody's server between them.

    sudo python3 garden/tests/land.py <garden-dev> <garden-public> [two|crowd|month] [how many]

The homes and the open network between them are those of far.py. What is asked
is what the page of the game asks, over the same door.

With `two` two of them stand on one land, hear each other where they walk,
write, call, and see what the other looks like. One who is not answered is held
back, one who is blocked is gone, and what is said to somebody who is away comes
once they are back. Somebody from far off is found by their address alone.

With `crowd` so many of them gather on a few lots. Everybody hears those next to
them as often as a game needs it, and no phone has to have a way to all.

With `month` the month ends: the chain begins anew, and cube, character and what
two said to each other are there in the next one.
"""
import datetime
import json
import os
import shutil
import struct
import sys
import tempfile
import threading
import time

import far
from far import SERVED, home_of, internet, told
from phones import PHONES, Now, Phone, sh, until

LOT, WEARS = 8, 9
LOOK = {"v": 1, "name": "Ayaz", "hair": [[0, 1, 2]], "ink": "#c0ffee"}
# The hour of the day alone is another one.
CLOCK = r"""
#define _GNU_SOURCE
#include <dlfcn.h>
#include <stdlib.h>
#include <sys/time.h>
#include <time.h>
static long later(void) { const char *said = getenv("LATER"); return said ? atol(said) : 0; }
int clock_gettime(clockid_t which, struct timespec *at) {
  static int (*real)(clockid_t, struct timespec *);
  if (!real) real = dlsym(RTLD_NEXT, "clock_gettime");
  int said = real(which, at);
  if (!said && which == CLOCK_REALTIME) at->tv_sec += later();
  return said;
}
int gettimeofday(struct timeval *at, void *zone) { struct timespec now; clock_gettime(CLOCK_REALTIME, &now); at->tv_sec = now.tv_sec; at->tv_usec = now.tv_nsec / 1000; return 0; }
time_t time(time_t *at) { struct timespec now; clock_gettime(CLOCK_REALTIME, &now); if (at) *at = now.tv_sec; return now.tv_sec; }
"""


class Wanderer(Phone):
    """A phone whose user is out on the land."""

    def land(self):
        return self.ask("status").get("land")

    def address(self):
        if not hasattr(self, "me"):
            self.me = self.ask("status")["address"]
        return self.me

    def lot(self, who=None):
        """Where somebody stands, as this phone has it."""
        return self.ask("land.find", address=who or self.address())["lot"]

    def spot(self, who=None):
        lot = self.lot(who)
        return lot and (lot[1], lot[2])

    def out(self, spot):
        """The page is open and its user is on that lot: it says so as it does."""
        self.at = spot
        if not hasattr(self, "now"):
            self.now = Now(self, self.land()["chain_id"])
            self.walks = True
            threading.Thread(target=self._walk, daemon=True).start()
        self.now.say(LOT, struct.pack(">ii", *spot))

    def _walk(self):
        told_ = 0
        while self.walks:
            try:
                self.now.say(Now.LAND, struct.pack(">dii", time.time(), *self.at))
                if time.time() - told_ > 9:
                    told_ = time.time()
                    self.now.say(LOT, struct.pack(">ii", *self.at))
            except OSError:
                return
            time.sleep(0.1)

    def home(self):
        """They leave the game."""
        self.walks = False
        time.sleep(0.15)
        self.now.say(Now.LEFT)
        self.now.close()
        del self.now

    def hears(self, who, within=3.0):
        """How late, and how often, somebody was heard in the last seconds."""
        key, since = bytes.fromhex(who[2:]), time.time() - within
        return [at - struct.unpack(">d", body[32:40])[0] for at, body in self.now.of(Now.LAND) if body[:32] == key and at > since]

    def write(self, chat, text):
        """Say something out there, and hear what stands against it."""
        status, body = self.http("POST", "/v1/call", json.dumps({"method": "chat.send", "params": {"session": chat, "text": text, "garden": self.land()["chain_id"]}}).encode())
        return json.loads(body).get("error", {}).get("code")

    def chats(self):
        return self.ask("chats", garden=self.land()["chain_id"])["chats"]

    def talk_with(self, who):
        """What was said with somebody, over the months."""
        for chat in self.chats():
            if [one["address"] for one in chat["with"]] == [who]:
                return chat["session"], self.ask("chat.messages", session=chat["session"], garden=self.land()["chain_id"])["messages"]
        return None, []

    def texts(self, who):
        return [message["text"] for message in self.talk_with(who)[1]]


def settle(phones, seconds=300):
    """All of them are validators of one testnet, and have read the same land."""
    until("all of them are in the testnet", lambda: all((p.land() or {}).get("chain_id") and p.ask("testnet")["state"] == "validator" for p in phones), seconds)
    until("it is one chain", lambda: len({(t["chain_id"], t["height"], t["members"]) for t in (p.ask("testnet") for p in phones)}) == 1
          and phones[0].ask("testnet")["members"] == len(phones), seconds)
    until("and all have the same land", lambda: len({json.dumps([p.lot(q.address()) for q in phones]) for p in phones}) == 1 and all(p.lot() for p in phones), 60)


def begin(program, meeting, home, names, relayed=()):
    """Everybody in a home of their own, and in the testnet."""
    for n in range(1, len(names) + 1):
        home_of(n, n in relayed)
    for n, name in enumerate(names, 1):
        PHONES.append(Wanderer(n, name, program, home, "--meeting", meeting))
    settle(PHONES)
    return PHONES


def two(program, meeting, home):
    rosa, milo = begin(program, meeting, home, ("Rosa", "Milo"), relayed=(2,))
    for p in PHONES:
        assert p.ask("status")["gardens"] == [], "they share nothing but the testnet"
    print("         " + ", ".join(f"{p.name} stands on {p.spot()}" for p in PHONES), flush=True)

    # Cubes. Nobody stands on one of Budlum's, and the first who says one has it.
    far_, near = (812_345, -7), (812_347, -6)
    for p, at in ((rosa, far_), (milo, near)):
        began = time.time()
        assert p.ask("land.take", at=at)["lot"][6] == 1
        print(f"  {time.time() - began:5.1f} s  {p.name} takes {at}", flush=True)
    for at, why in (((0, 0), "land_ours"), (far_, "land_taken"), (near, None)):
        status, body = milo.http("POST", "/v1/call", json.dumps({"method": "land.take", "params": {"at": at}}).encode())
        assert json.loads(body).get("error", {}).get("code") == why, (at, body)
    until("both see who stands where", lambda: all(p.spot(rosa.address()) == far_ and p.spot(milo.address()) == near for p in PHONES), 30)
    lots = rosa.ask("land.lots", **{"from": [far_[0] - 4, far_[1] - 4], "to": [far_[0] + 4, far_[1] + 4]})["lots"]
    assert sorted((lot[1], lot[2]) for lot in lots) == sorted((far_, near)), lots

    # What somebody made of themselves stands on the chain, and is read by all.
    made = milo.ask("made.keep", look=LOOK)["name"]
    milo.ask("made.wear", worn=made)
    until("Milo looks like what he made, for everybody", lambda: (rosa.lot(milo.address()) or [None] * 6)[5] == made, 60)
    assert rosa.ask("land.looks", names=[made])["looks"][made] == LOOK, "and it is what he made"
    assert rosa.lot(milo.address())[4] == "Ayaz", "his name there is his character's"

    # They walk, and hear each other. Nobody else has to be asked for it.
    began = time.time()
    rosa.out(far_)
    milo.out(near)
    until("they hear each other walk", lambda: rosa.hears(milo.address()) and milo.hears(rosa.address()), 90)
    time.sleep(6)
    for p, q in ((rosa, milo), (milo, rosa)):
        late = sorted(p.hears(q.address()))
        print(f"         {p.name} hears {q.name} {len(late) / 3:.0f} times a second, {late[len(late) // 2] * 1000:.0f} ms late, at most {late[-1] * 1000:.0f} ms", flush=True)
        assert len(late) > 6 and late[len(late) // 2] < 0.5
    until("she hears what he wears", lambda: any(body[:32].hex() == milo.address()[2:] and json.loads(body[40:]) == LOOK for _, body in rosa.now.of(WEARS)), 20)

    # A stranger says a few words, and then waits for an answer.
    chat = rosa.ask("chat.open", garden=rosa.land()["chain_id"], **{"with": [milo.address()]})["session"]
    assert rosa.write(chat, "Your flowers need water") is None
    until("he reads what she writes", lambda: milo.texts(rosa.address()) == ["Your flowers need water"], 60)
    held = None
    for n in range(12):
        held = rosa.write(chat, f"Hello {n}")
        if held:
            break
        time.sleep(0.3)
    assert held == "unanswered" and n == 7, (held, n)
    until("eight of them came, and no more", lambda: len(milo.texts(rosa.address())) == 8, 60)
    answers = milo.talk_with(rosa.address())[0]
    assert milo.write(answers, "I was away, come in") is None
    until("she reads his answer", lambda: rosa.texts(milo.address())[-1] == "I was away, come in", 60)
    assert rosa.write(chat, "Thank you") is None
    until("and may go on", lambda: milo.texts(rosa.address())[-1] == "Thank you", 60)
    # In none of the gardens is anything of it: there is none here, and the chats of the land are those of the land.
    assert all(p.ask("status")["gardens"] == [] for p in PHONES)

    # A file stays with whoever sent it until the other opens it.
    picture = os.urandom(70_000)
    upload = rosa.upload(picture)
    rosa.ask("chat.attach", session=chat, garden=rosa.land()["chain_id"], kind="image", **upload)
    until("he sees that she sent a picture", lambda: milo.talk_with(rosa.address())[1][-1]["kind"] == "image", 60)
    time.sleep(8)
    session, messages = milo.talk_with(rosa.address())
    assert messages[-1]["away"] is True and not milo.has_in_the_open(picture[:64]), messages[-1]
    until("and it comes when he opens it", lambda: milo.http("GET", f"/v1/chat/{session}/{messages[-1]['id']}") == (200, picture), 60)

    # A call rings, and is a call.
    call = rosa.ask("call.start", garden=rosa.land()["chain_id"], **{"with": [milo.address()], "video": False})["session"]
    until("his phone rings", lambda: any(n["kind"] == "call" for n in milo.notices), 40)
    milo.ask("call.say", session=call, garden=milo.land()["chain_id"], word="here")
    until("he answers", lambda: any(f.get("word") == "here" for f in rosa.ask("call.next", session=call, garden=rosa.land()["chain_id"])["frames"]), 30)
    sound = os.urandom(300)
    rosa.now.say(Now.CALL, bytes.fromhex(call[2:]) + sound)
    until("and hears her", lambda: any(sound in body for _, body in milo.now.of(Now.CALL)), 20)
    rosa.ask("call.end", session=call, garden=rosa.land()["chain_id"])

    # Something of the testnet's goes from one to the other.
    has = milo.ask("wallet")["balance"]
    rosa.confirmed("wallet.send", to=milo.address(), amount=2_000_000)
    until("and gives him two BUD", lambda: milo.ask("wallet")["balance"] == has + 2_000_000, 60)

    # Whoever is away reads it once they are back.
    milo.home()
    until("she sees him go", lambda: not rosa.hears(milo.address(), 1.5), 30)
    rosa.home()
    milo.switch_off()
    time.sleep(3)
    assert rosa.write(chat, "Are you still there") is None
    time.sleep(20)
    milo.switch_on()
    until("what she said while he was off comes when he is back", lambda: milo.texts(rosa.address())[-1:] == ["Are you still there"], 180)

    # Nothing of her comes any more once he wants nothing to do with her.
    milo.out(near)
    rosa.out(far_)
    until("they are out again", lambda: rosa.hears(milo.address()) and milo.hears(rosa.address()), 120)
    milo.ask("block", address=rosa.address())
    until("he blocks her, and neither hears the other", lambda: not rosa.hears(milo.address(), 2) and not milo.hears(rosa.address(), 2), 60)
    before = milo.texts(rosa.address())
    rosa.write(chat, "Why")
    time.sleep(25)
    assert milo.texts(rosa.address()) == before, "and he reads nothing of her"
    lot = next(lot for lot in milo.ask("land.lots", **{"from": far_, "to": far_})["lots"])
    assert lot[5] is None and lot[7] is True, lot
    milo.ask("unblock", address=rosa.address())
    until("until he lets her again", lambda: milo.texts(rosa.address())[-1:] == ["Why"] and milo.hears(rosa.address()), 180)
    assert all(p.app.poll() is None for p in PHONES)


def crowd(program, meeting, home, many):
    """So many on a few lots, in as many homes."""
    names = [f"W{n}" for n in range(1, many + 1)]
    everybody = begin(program, meeting, home, names, relayed=tuple(range(3, many + 1, 3)))
    spots = [(500_000 + n % 4, 500_000 + n // 4) for n in range(many)]
    for p, spot in zip(everybody, spots):
        p.ask("land.take", at=spot)
    settle(everybody)
    began = time.time()
    for p, spot in zip(everybody, spots):
        p.out(spot)
    key = {p.name: p.address() for p in everybody}
    heard = lambda p: [q for q in everybody if q is not p and p.hears(key[q.name])]
    until("everybody hears all the others", lambda: all(len(heard(p)) == many - 1 for p in everybody), 240)
    print(f"  {time.time() - began:5.1f} s  until the last was heard by the last", flush=True)
    # How it is once it stands, and what it takes.
    used = lambda p: sum(float(x) for x in open(f"/proc/{pid_of(p)}/stat").read().split()[13:15]) / os.sysconf("SC_CLK_TCK")
    bytes_ = lambda p: [int(x) for x in sh("ip", "-n", f"g{p.n}", "-s", "-j", "link", "show", "wlan0") and json_bytes(p)]
    before = {p.name: (used(p), bytes_(p)) for p in everybody}
    time.sleep(20)
    late, often = [], []
    for p in everybody:
        for q in everybody:
            if p is not q:
                one = sorted(p.hears(key[q.name], 10))
                often.append(len(one) / 10)
                late.extend(one)
    late.sort()
    often.sort()
    print(f"         {many} of them: each heard {often[0]:.1f} to {often[-1]:.1f} times a second, {late[len(late) // 2] * 1000:.0f} ms late, {late[len(late) * 95 // 100] * 1000:.0f} ms at most in 19 of 20", flush=True)
    for p in everybody:
        cpu, (came, went) = used(p) - before[p.name][0], (now_ - was for now_, was in zip(bytes_(p), before[p.name][1]))
        print(f"         {p.name}: {cpu / 20 * 100:.0f}% of a processor, {came / 20 / 1000:.0f} kB in and {went / 20 / 1000:.0f} kB out a second", flush=True)
    assert often[0] >= 1, "somebody is hardly heard"
    # One closes their page: all see them go. Another's phone dies without a word.
    everybody[0].home()
    until("one goes, and everybody sees it", lambda: not any(p.hears(key["W1"], 1.5) for p in everybody[1:]), 20)
    everybody[1].app.kill()
    until("one breaks off, and nobody waits for them", lambda: not any(p.hears(key["W2"], 1.5) for p in everybody[2:]), 40)
    chat = everybody[2].ask("chat.open", garden=everybody[2].land()["chain_id"], **{"with": [key[names[-1]]]})["session"]
    everybody[2].write(chat, "In all this crowd")
    until("and two talk in the middle of it", lambda: everybody[-1].texts(key["W3"]) == ["In all this crowd"], 60)
    assert all(p.app.poll() is None for p in everybody if p.name != "W2")


def soon_over(home, programs):
    """The same programs at the end of a month: what o'clock it is for them is
    another thing than how much time goes by."""
    now = datetime.datetime.now(datetime.timezone.utc)
    first = (now.replace(day=1, hour=0, minute=0, second=0, microsecond=0) + datetime.timedelta(days=32)).replace(day=1)
    clock = os.path.join(home, "clock")
    with open(clock + ".c", "w") as out:
        out.write(CLOCK)
    sh("cc", "-shared", "-fPIC", "-O1", "-o", clock + ".so", clock + ".c", "-ldl")
    for n, program in enumerate(programs):
        late = os.path.join(home, f"late{n}")
        with open(late, "w") as out:
            out.write(f'#!/bin/sh\nLD_PRELOAD={clock}.so LATER={int((first - now).total_seconds()) - 240} exec {program} "$@"\n')
        os.chmod(late, 0o755)
        yield late


def month(program, meeting, home):
    """The month ends a few minutes after they have begun."""
    rosa, milo = begin(program, meeting, home, ("Rosa", "Milo"))
    began = [p.land()["chain_id"] for p in PHONES]
    spots = {rosa: (70_001, 9), milo: (70_003, 9)}
    for p, at in spots.items():
        p.ask("land.take", at=at)
    made = milo.ask("made.keep", look=LOOK)["name"]
    milo.ask("made.wear", worn=made)
    until("Milo looks like what he made", lambda: (rosa.lot(milo.address()) or [None] * 6)[5] == made, 60)
    chat = rosa.ask("chat.open", garden=began[0], **{"with": [milo.address()]})["session"]
    assert rosa.write(chat, "See you next month") is None
    until("he reads what she writes", lambda: milo.texts(rosa.address()) == ["See you next month"], 60)
    milo.switch_off()
    assert rosa.write(chat, "This one is for then") is None
    print("         the month ends, and he is away", flush=True)
    until("another chain begins", lambda: (rosa.land() or {}).get("chain_id") not in (None, began[0]), 400)
    milo.switch_on()
    settle(PHONES)
    assert rosa.land()["chain_id"] == milo.land()["chain_id"] not in began
    until("they stand where they stood", lambda: all(p.spot(q.address()) == spots[q] for p in PHONES for q in PHONES), 90)
    until("and he looks as he did", lambda: rosa.lot(milo.address())[5] == made, 60)
    until("what they said is there, and what waited for him comes", lambda: milo.texts(rosa.address()) == ["See you next month", "This one is for then"], 180)
    for p, q, text in ((milo, rosa, "Here I am"), (rosa, milo, "Good")):
        session = p.ask("chat.open", garden=p.land()["chain_id"], **{"with": [q.address()]})["session"]
        assert p.write(session, text) is None
        until(f"{q.name} reads on", lambda: q.texts(p.address())[-1:] == [text], 90)


def pid_of(phone):
    """The app itself, under what put it into its namespace."""
    kids = open(f"/proc/{phone.app.pid}/task/{phone.app.pid}/children").read().split()
    return kids[0] if kids else phone.app.pid


def json_bytes(phone):
    one = json.loads(sh("ip", "-n", f"g{phone.n}", "-s", "-j", "link", "show", "wlan0"))[0]["stats64"]
    return [one["rx"]["bytes"], one["tx"]["bytes"]]


def main():
    program, public = (os.path.abspath(p) for p in sys.argv[1:3])
    kind = sys.argv[3] if len(sys.argv) > 3 else "two"
    home = tempfile.mkdtemp(prefix="garden-land-")
    try:
        if kind == "month":
            program, public = soon_over(home, (program, public))
        meeting = internet(public, home)
        if kind == "two":
            two(program, meeting, home)
        elif kind == "crowd":
            crowd(program, meeting, home, int(sys.argv[4]) if len(sys.argv) > 4 else 8)
        elif kind == "month":
            month(program, meeting, home)
        else:
            raise SystemExit(f"{kind}: there is no such trial")
        print(f"the land, {kind}: done")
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
        far.clear()
        if os.environ.get("KEEP"):
            print(home)
        else:
            shutil.rmtree(home, ignore_errors=True)


if __name__ == "__main__":
    main()
