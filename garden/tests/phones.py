#!/usr/bin/env python3
"""Three phones on one Wi-Fi: a garden from its founding to its founder's absence.

    sudo python3 garden/tests/phones.py <garden-dev>

Each phone is the app's native half in a network namespace of its own, on one
bridge. The ports are the phone's own (127.0.0.1:47613 for the page), the nodes
are real, and everything is asked the way the page asks it: over the same door,
with the same origin and secret. Nothing here is a stand-in but the phone.
"""
import base64
import contextlib
import json
import os
import queue
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request

NEW_NET = 0x40000000
ORIGIN = "http://127.0.0.1:8787"


def sh(*args, check=True):
    return subprocess.run(args, check=check, stdout=subprocess.PIPE, stderr=subprocess.STDOUT).stdout.decode()


def wifi(phones):
    """A bridge with one namespace for each phone, and no way out of it."""
    for n in range(1, phones + 1):
        sh("ip", "netns", "del", f"g{n}", check=False)
        # What was in a namespace goes a moment after it, and the next trial
        # may begin sooner than that.
        for _ in range(100):
            sh("ip", "link", "del", f"gv{n}", check=False)
            if not os.path.exists(f"/sys/class/net/gv{n}"):
                break
            time.sleep(0.1)
    sh("ip", "link", "del", "gwifi", check=False)
    sh("ip", "link", "add", "gwifi", "type", "bridge", "mcast_snooping", "0")
    sh("ip", "link", "set", "gwifi", "up")
    for n in range(1, phones + 1):
        sh("ip", "netns", "add", f"g{n}")
        sh("ip", "link", "add", f"gv{n}", "type", "veth", "peer", "name", "wlan0", "netns", f"g{n}")
        sh("ip", "link", "set", f"gv{n}", "master", "gwifi", "up")
        inside = ("ip", "-n", f"g{n}")
        sh(*inside, "addr", "add", f"10.47.0.{10 + n}/24", "dev", "wlan0")
        sh(*inside, "link", "set", "lo", "up")
        sh(*inside, "link", "set", "wlan0", "up")
        sh(*inside, "route", "add", "default", "dev", "wlan0")
    # A bridge port forwards once the link has settled.
    time.sleep(1)


class Phone:
    """One phone: its app, and a page that is paired with it. Phone 0 is this
    computer itself, in no namespace."""

    # A version from before 1.1.0 takes its orders on its input.
    before = False

    def __init__(self, n, name, program, home, *more):
        self.n, self.name, self.program, self.more = n, name, program, more
        self.dir = os.path.join(home, name.lower())
        self.jobs = queue.Queue()
        self.notices = []
        threading.Thread(target=self._stand_in_the_namespace, daemon=True).start()
        self.switch_on()

    def _stand_in_the_namespace(self):
        if self.n:
            os.setns(os.open(f"/var/run/netns/g{self.n}", os.O_RDONLY), NEW_NET)
        while True:
            job, answer = self.jobs.get()
            try:
                answer.put((True, job()))
            except BaseException as error:  # handed to the caller below
                answer.put((False, error))

    def _there(self, job):
        answer = queue.Queue()
        self.jobs.put((job, answer))
        ok, value = answer.get()
        if not ok:
            raise value
        return value

    def switch_on(self):
        os.makedirs(self.dir, exist_ok=True)
        self.log = open(self.dir + ".log", "ab")
        # On its input the nodes have a console, and a phone has none.
        orders, given = os.pipe()
        more = ("--dir", self.dir, *(() if self.before else ("--orders", f"/dev/fd/{orders}")), *self.more)
        self.app = subprocess.Popen(
            [*(["ip", "netns", "exec", f"g{self.n}"] if self.n else []), self.program, *more],
            stdin=orders if self.before else subprocess.DEVNULL, pass_fds=(orders,), stdout=subprocess.PIPE, stderr=self.log,
            env={"RUST_LOG": "info", **os.environ})
        os.close(orders)
        self.orders = os.fdopen(given, "wb", buffering=0)
        for line in self.app.stdout:
            if line.startswith(b'{"paired"'):
                self.secret = json.loads(line)["paired"].split("=")[-1]
                break
            self.log.write(line)
        else:
            raise SystemExit(f"{self.name}: the app did not start\n{self.tail()}")
        threading.Thread(target=self._read, args=(self.app.stdout,), daemon=True).start()

    def _read(self, lines):
        for line in lines:
            if line.startswith(b'{"notice"'):
                self.notices.append(json.loads(line)["notice"])
            self.log.write(line)

    def lends(self, port):
        """Something on this phone that is connected from this port of it."""
        def go():
            other = socket.socket()
            other.bind(("127.0.0.1", port))
            other.connect(("127.0.0.1", 47613))
            return other
        return self._there(go)

    def moves(self, *name_servers):
        """The phone is on another network now, and is told so."""
        self.orders.write(" ".join(("network", *name_servers, "\n")).encode())

    def switch_off(self):
        self.orders.close()
        try:
            self.app.wait(40)
        except subprocess.TimeoutExpired:
            self.app.kill()

    def tail(self):
        with open(self.dir + ".log", errors="replace") as log:
            return "".join(log.readlines()[-60:])

    def http(self, method, path, body=None):
        def go():
            request = urllib.request.Request("http://127.0.0.1:47613" + path, data=body, method=method, headers={
                "Origin": ORIGIN, "Authorization": "Bearer " + self.secret, "Content-Type": "application/json"})
            try:
                with urllib.request.urlopen(request, timeout=130) as answer:
                    return answer.status, answer.read()
            except urllib.error.HTTPError as error:
                return error.code, error.read()
        return self._there(go)

    @contextlib.contextmanager
    def looks(self, seen=True):
        """Its user looks at the page, which listens to the app meanwhile. Only
        then does a phone keep asking whether the others are still there. One
        that is not `seen` stays open for a call, behind something else."""
        def go():
            page = socket.create_connection(("127.0.0.1", 47613), 10)
            page.sendall("\r\n".join((
                "GET /v1/events HTTP/1.1", "Host: 127.0.0.1:47613", f"Origin: {ORIGIN}", "Upgrade: websocket", "Connection: Upgrade",
                "Sec-WebSocket-Version: 13", "Sec-WebSocket-Key: " + base64.b64encode(os.urandom(16)).decode(), "", "")).encode())
            answer = b""
            while b"\r\n\r\n" not in answer:
                more = page.recv(1024)
                assert more, answer
                answer += more
            assert answer.startswith(b"HTTP/1.1 101"), answer
            for word in ({"secret": self.secret}, {"seen": seen}):
                said, mask = json.dumps(word).encode(), os.urandom(4)
                page.sendall(bytes((0x81, 0x80 | len(said))) + mask + bytes(byte ^ mask[i % 4] for i, byte in enumerate(said)))
            page.settimeout(None)
            return page

        def listen():
            with contextlib.suppress(OSError):
                while page.recv(65536):
                    pass
        page = self._there(go)
        threading.Thread(target=listen, daemon=True).start()
        try:
            yield
        finally:
            with contextlib.suppress(OSError):
                page.shutdown(socket.SHUT_RDWR)
            page.close()

    def ask(self, method, **params):
        status, body = self.http("POST", "/v1/call", json.dumps({"method": method, "params": params}).encode())
        answer = json.loads(body or b"{}")
        if "result" not in answer:
            raise SystemExit(f"{self.name}: {method} answered {status} {answer}\n{self.tail()}")
        return answer["result"]

    def confirmed(self, method, **params):
        """A call its user confirms on the phone first, asked again as the page does."""
        body = json.dumps({"method": method, "params": params}).encode()
        for _ in range(20):
            answer = json.loads(self.http("POST", "/v1/call", body)[1])
            if (answer.get("error") or {}).get("code") != "auth_required":
                break
            time.sleep(1)
        if "result" not in answer:
            raise SystemExit(f"{self.name}: {method} answered {answer}")
        return answer["result"]

    def open(self):
        return (self.ask("status")["garden"] or {}).get("state") == "open"

    def feed(self):
        return [post["text"] for post in self.ask("feed")["posts"]]

    def upload(self, picture):
        """A picture as the page hands it over: what a share says of it."""
        status, body = self.http("POST", "/v1/upload", picture)
        assert status == 200, body
        upload = json.loads(body)["result"]
        return {"upload": upload["upload"], "type": "image/webp", "width": 100, "height": 80, "name": "bed.webp", "bytes": upload["bytes"]}

    def share_picture(self, text, picture):
        self.ask("post", text=text, media=[self.upload(picture)])

    def post(self, text):
        """The post that says `text`, if it is here."""
        return next((post for post in self.ask("feed")["posts"] if post["text"] == text), None)

    def words(self, post):
        """What is said under a post and is in the garden."""
        return {word["text"]: word for word in self.ask("words", post=post)["words"] if "id" in word}

    def said(self, session):
        """The texts of a chat."""
        return [message["text"] for message in self.ask("chat.messages", session=session)["messages"]]

    def talk(self):
        """The texts of what the whole garden says."""
        return [message["text"] for message in self.ask("talk")["messages"]]

    def line(self, garden):
        """A garden as it stands in the list of them."""
        return next(line for line in self.ask("status")["gardens"] if line["chain_id"] == garden)

    def has_in_the_open(self, piece):
        """The files of this phone that hold `piece` as it was written."""
        found = []
        for folder, _, names in os.walk(self.dir):
            for name in names:
                path = os.path.join(folder, name)
                try:
                    with open(path, "rb") as file:
                        if piece in file.read():
                            found.append(os.path.relpath(path, self.dir))
                except FileNotFoundError:
                    pass
        return found

    def chat_ending_in(self, text):
        """The chat whose last words are `text`."""
        return next((c["session"] for c in self.ask("chats")["chats"] if (c["last"] or {}).get("text") == text), None)

    def here(self, garden=None):
        """Who is here, in the garden that is open or in another one."""
        which = {"garden": garden} if garden else {}
        return sorted(str(member["name"]) for member in self.ask("members", **which)["members"] if member["here"])

    def gathered(self, folder):
        """The posts of a list, once nothing of it is on its way any more."""
        lists = self.ask("lists")["lists"]
        settled = [post["id"] for post in self.ask("list", id=folder)["posts"]]
        return settled if [one["posts"] for one in lists if one["id"] == folder] == [settled] else None

    def names(self):
        return sorted(str(member["name"]) for member in self.ask("members")["members"])


class Now:
    """The page's way for what is worth something only now: a socket of its own,
    spoken by hand so that the tests need nothing but Python."""

    LAND, LEFT, CALL, LOOKS, SYMBOL, WHOLE = range(1, 7)

    def __init__(self, phone, garden):
        self.garden = bytes.fromhex(garden[2:].rjust(16, "0"))
        self.heard = []
        self.lock = threading.Lock()
        self.socket = phone._there(lambda: socket.create_connection(("127.0.0.1", 47613)))
        self.socket.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        self.socket.sendall((f"GET /v1/live HTTP/1.1\r\nHost: 127.0.0.1:47613\r\nOrigin: {ORIGIN}\r\nUpgrade: websocket\r\n"
                             "Connection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: "
                             + base64.b64encode(os.urandom(16)).decode() + "\r\n\r\n").encode())
        self.came = self.socket.makefile("rb")
        assert b" 101 " in self.came.readline()
        while self.came.readline().strip():
            pass
        self._send(1, json.dumps({"secret": phone.secret}).encode())
        threading.Thread(target=self._read, daemon=True).start()

    def _send(self, kind, body):
        long = len(body)
        head = bytes([0x80 | kind]) + (bytes([0x80 | long]) if long < 126 else b"\xfe" + struct.pack(">H", long)
                                       if long < 65536 else b"\xff" + struct.pack(">Q", long))
        with self.lock:
            # A mask of zeros is a mask, and leaves the bytes as they are.
            self.socket.sendall(head + b"\0\0\0\0" + body)

    def say(self, kind, body=b""):
        self._send(2, bytes([kind]) + self.garden + body)

    def _read(self):
        while True:
            try:
                head = self.came.read(2)
            except OSError:
                return
            if len(head) < 2:
                return
            long = head[1] & 127
            if long > 125:
                long = int.from_bytes(self.came.read(2 if long == 126 else 8), "big")
            body = self.came.read(long)
            if head[0] & 15 == 2 and body[1:9] == self.garden:
                self.heard.append((time.time(), body[0], body[9:]))

    def of(self, kind):
        return [(at, body) for at, k, body in list(self.heard) if k == kind]

    def close(self):
        self.socket.shutdown(socket.SHUT_RDWR)


PHONES = []


def quiet(phones):
    """Whether the garden stands still for five seconds."""
    heights = [phone.ask("node")["height"] for phone in phones]
    time.sleep(5)
    return heights == [phone.ask("node")["height"] for phone in phones] and len(set(heights)) == 1


def until(what, true, seconds):
    began = time.time()
    while time.time() - began < seconds:
        value = true()
        if value:
            print(f"  {time.time() - began:5.1f} s  {what}", flush=True)
            return value
        time.sleep(0.4)
    for phone in PHONES:
        print(f"--- {phone.name}\n{phone.tail()}")
    raise SystemExit(f"not within {seconds} s: {what}")


def main():
    program = os.path.abspath(sys.argv[1])
    home = tempfile.mkdtemp(prefix="garden-phones-")
    wifi(3)
    try:
        rosa = Phone(1, "Rosa", program, home)
        PHONES.append(rosa)
        # Something on her phone is connected from a port that is the node's own,
        # as the system may lend it to anything: the node has another one then.
        lent = rosa.lends(47632)
        rosa.ask("garden.found", name="The garden")
        until("Rosa founds a garden", rosa.open, 60)
        rosa.ask("profile.set", name="Rosa", about="Tomatoes")
        rosa.ask("post", text="The first tomatoes are ripe")
        until("her first post is in it", lambda: rosa.feed() == ["The first tomatoes are ripe"], 120)

        picture = os.urandom(400_000)
        rosa.share_picture("A picture of them", picture)
        until("and one with a picture", lambda: len(rosa.feed()) == 2, 120)
        media = rosa.ask("feed")["posts"][0]["media"][0]

        lent.close()
        rosa.switch_off()
        rosa.switch_on()
        until("the garden is there after a restart", lambda: rosa.open() and len(rosa.feed()) == 2, 60)

        # Her phone meets his in a garden of his own before he is invited into
        # hers. A phone has one name for all its gardens, and it is not held
        # against it where else it is.
        milo = Phone(2, "Milo", program, home)
        PHONES.append(milo)
        milo.ask("garden.found", name="His own")
        until("Milo founds a garden on the same Wi-Fi", milo.open, 60)
        his = milo.ask("status")["current"]
        time.sleep(8)
        milo.ask("garden.join", invite=rosa.ask("garden.invite")["invite"])
        until("and joins hers by her invite", lambda: milo.open() and milo.ask("status")["current"] != his, 150)
        until("and reads what was there before him", lambda: len(milo.feed()) == 2, 90)
        until("the picture arrives whole", lambda: milo.http("GET", "/v1/object/" + media["object"]) == (200, picture), 90)

        ines = Phone(3, "Ines", program, home)
        PHONES.append(ines)
        ines.ask("garden.join", invite=milo.ask("garden.invite")["invite"])
        until("Ines joins by his: any member invites", ines.open, 200)
        milo.ask("profile.set", name="Milo")
        ines.ask("profile.set", name="Ines")
        everyone = ["Ines", "Milo", "Rosa"]
        until("everyone knows everyone", lambda: all(p.names() == everyone for p in PHONES), 240)
        until("and sees who is here", lambda: all(p.here() == everyone for p in PHONES), 60)

        # A list gathers anybody's posts: the others' by a note of them.
        first = next(post["id"] for post in ines.ask("feed")["posts"] if post["text"] == "The first tomatoes are ripe")
        ines.ask("list.create", name="Path")
        path = until("Ines makes a list", lambda: next((one["id"] for one in ines.ask("lists")["lists"]), None), 60)
        ines.ask("list.add", list=path, post=first)
        until("with a post of Rosa's in it", lambda: ines.gathered(path) == [first], 60)
        ines.ask("list.remove", list=path, post=first)
        until("and takes it out again", lambda: ines.gathered(path) == [], 60)

        # The sparkle under a post fills in four steps, and words stand under it.
        # Whoever gives one is not kept waiting until the phone looks by itself.
        milo.ask("mark", post=first, step=4)
        ines.ask("mark", post=first, step=3)
        ripe = "The first tomatoes are ripe"
        until("Rosa sees two sparkles on her post", lambda: rosa.post(ripe)["marks"] == {"sum": 7, "count": 2, "mine": 0, "given": False}, 25)
        ines.ask("mark", post=first, step=0, given=True)
        until("one of them is a nought now, which is given too", lambda: rosa.post(ripe)["marks"] == {"sum": 4, "count": 2, "mine": 0, "given": False}, 25)
        assert ines.post(ripe)["marks"]["given"]
        ines.ask("mark", post=first, step=0)
        until("and is taken back", lambda: rosa.post(ripe)["marks"] == {"sum": 4, "count": 1, "mine": 0, "given": False}, 25)
        milo.ask("word", post=first, text="May I have one?")
        asked = until("Milo says something under it", lambda: rosa.words(first).get("May I have one?"), 120)
        rosa.ask("word", post=first, to=asked["id"], text="Take two")
        until("and reads her answer", lambda: milo.words(first).get("Take two", {}).get("to") == asked["id"], 120)
        until("which the third phone counts too", lambda: ines.post(ripe)["words"] == 2, 60)
        ines.ask("nick", address=rosa.ask("status")["address"], name="Neighbour")
        assert [m["nick"] for m in ines.ask("members")["members"] if m["name"] == "Rosa"] == ["Neighbour"]
        assert all(m["nick"] is None for m in milo.ask("members")["members"]), "a nickname left its phone"

        # What is taken back is taken back everywhere: no phone keeps a copy.
        regret = os.urandom(300_000)
        rosa.share_picture("Not this one", regret)
        until("the others open a picture", lambda: all(p.post("Not this one") for p in PHONES), 120)
        gone = rosa.post("Not this one")
        path = "/v1/object/" + gone["media"][0]["object"]
        until("and look at it", lambda: all(p.http("GET", path) == (200, regret) for p in (milo, ines)), 90)
        total = int.from_bytes(milo.http("GET", f"/v1/film/{gone['media'][0]['object'].removeprefix('0x')}/0")[1][:8], "big")
        assert total > 100, f"a picture of {len(regret)} bytes in {total} symbols"
        rosa.ask("post.remove", id=gone["id"])
        until("she takes it back, and it is on no phone", lambda: not any(
            p.post("Not this one") or p.http("GET", path)[0] == 200 or p.has_in_the_open(regret[1000:1040]) for p in PHONES), 120)
        until("a garden with nothing to do makes no blocks", lambda: quiet(PHONES), 60)

        # The three have another garden together. A phone has a node for each of
        # its gardens and one name for all of them: whoever looks for it has to
        # find the right one, and is not kept out of it by the others.
        hers = rosa.ask("status")["current"]
        rosa.ask("garden.found", name="The orchard")
        until("Rosa founds a second garden", rosa.open, 60)
        orchard = rosa.ask("status")["current"]
        for phone in (milo, ines):
            phone.ask("garden.join", invite=rosa.ask("garden.invite", garden=orchard)["invite"])
        until("and the other two join it", lambda: all(p.line(orchard)["state"] == "open" for p in (milo, ines)), 150)
        for phone in PHONES:
            phone.ask("profile.set", garden=orchard, name=f"{phone.name} of the orchard")
            phone.ask("garden.open", chain_id=hers)
        among = [f"{name} of the orchard" for name in everyone]
        until("where everyone is as well", lambda: all(p.here(orchard) == among and p.here() == everyone for p in PHONES), 120)

        # The page is open on both phones that see it.
        sh("ip", "link", "set", "gv2", "down")
        with rosa.looks(), ines.looks():
            until("Milo walks out of the Wi-Fi", lambda: all(p.here() == ["Ines", "Rosa"] and len(p.here(orchard)) == 2 for p in (rosa, ines)), 120)
        sh("ip", "link", "set", "gv2", "up")
        until("and is here again when he is back in it", lambda: all(p.here() == everyone for p in PHONES), 90)
        until("and in the second one too", lambda: all(p.here(orchard) == among for p in PHONES), 60)

        address = milo.ask("status")["address"]
        chat = rosa.ask("chat.open", **{"with": [address]})["session"]
        rosa.ask("chat.send", session=chat, text="Hello Milo")
        until("Milo reads a message", lambda: milo.chat_ending_in("Hello Milo"), 60)
        # No page is open on his phone: the app itself tells him.
        until("and his phone told him", lambda: any(
            n["from"] == "Rosa" and n["text"] == "Hello Milo" and n["who"] == rosa.ask("status")["address"] for n in milo.notices), 15)
        milo.ask("chat.send", session=chat, text="Hello Rosa")
        until("Rosa reads his answer", lambda: rosa.chat_ending_in("Hello Rosa"), 60)
        assert not ines.ask("chats")["chats"], "a chat of two is on the third phone"
        question = rosa.ask("chat.messages", session=chat)["messages"][0]["id"]
        milo.ask("chat.send", session=chat, text="And good morning", to=question)
        until("which can answer one message", lambda: [m["to"] for m in rosa.ask("chat.messages", session=chat)["messages"]] == [None, None, question], 60)
        milo.ask("chat.prefs", session=chat, pinned=True)
        assert [c["pinned"] for c in milo.ask("chats")["chats"]] == [True]
        assert [c["pinned"] for c in rosa.ask("chats")["chats"]] == [False]

        # A message that is taken back goes on the other phone too, and also
        # when that phone was away while it was.
        voice = os.urandom(60_000)
        upload = json.loads(rosa.http("POST", "/v1/upload", voice)[1])["result"]["upload"]
        rosa.ask("chat.attach", session=chat, kind="voice", upload=upload, type="audio/webm")
        def heard():
            return next((m for m in milo.ask("chat.messages", session=chat)["messages"] if m["kind"] == "voice"), None)
        until("Milo hears a voice message", heard, 60)
        assert milo.http("GET", f"/v1/chat/{chat}/{heard()['id']}") == (200, voice)
        rosa.ask("chat.unsay", session=chat, id=heard()["id"])
        until("she takes it back, and he has it no more", lambda: not heard(), 60)
        rosa.ask("chat.send", session=chat, text="Not for you")
        until("he reads something", lambda: "Not for you" in milo.said(chat), 60)
        sh("ip", "link", "set", "gv2", "down")
        until("he walks away", lambda: rosa.here() == ["Ines", "Rosa"], 120)
        mine = next(m["id"] for m in rosa.ask("chat.messages", session=chat)["messages"] if m["text"] == "Not for you")
        rosa.ask("chat.unsay", session=chat, id=mine)
        assert "Not for you" not in rosa.said(chat) and "Not for you" in milo.said(chat)
        sh("ip", "link", "set", "gv2", "up")
        until("and what she took back meanwhile goes when he is back", lambda: "Not for you" not in milo.said(chat), 120)

        # What is said to the whole garden: it is read on every phone, rings
        # under the garden's own name, and is no chat of anybody's.
        ines.ask("chat.send", group=True, text="Who has the long ladder?")
        until("Ines asks everybody something", lambda: all(p.line(hers)["unread"] == 1 for p in (rosa, milo)), 60)
        until("and their phones told them", lambda: all(any(
            n["session"] == hers and n["from"] == "Ines \u00b7 The garden" and n["text"] == "Who has the long ladder?" for n in p.notices) for p in (rosa, milo)), 15)
        asked = rosa.ask("talk")["messages"][0]
        assert asked["text"] == "Who has the long ladder?" and rosa.line(hers)["unread"] == 0 and milo.line(hers)["unread"] == 1
        assert rosa.line(hers)["said"]["from"]["name"] == "Ines" and ines.line(hers)["said"]["mine"]
        rosa.ask("chat.send", group=True, text="I do", to=asked["id"])
        until("and Rosa answers her before everybody", lambda: all([m["to"] for m in p.ask("talk")["messages"]] == [None, asked["id"]] for p in PHONES), 60)
        assert all("ladder" not in str(p.ask("chats")) and "I do" not in str(p.ask("chats")) for p in PHONES), "what all say stands among the chats"
        assert [m["message"]["text"] for m in milo.ask("search", q="LADDER")["messages"]] == ["Who has the long ladder?"]
        assert milo.ask("chat.where", session=hers) == {"chain_id": hers, "group": True, "ring": None}
        mine = rosa.ask("talk")["messages"][1]
        rosa.ask("chat.unsay", session=mine["session"], id=mine["id"])
        until("and takes it back from all of them", lambda: all(p.talk() == ["Who has the long ladder?"] for p in PHONES), 60)
        milo.ask("talk.prefs", muted_until=int(time.time()) + 600)
        ines.ask("chat.send", group=True, text="Found one")
        until("one who wants to hear nothing is not rung", lambda: any(n["text"] == "Found one" for n in rosa.notices) and milo.talk()[-1] == "Found one", 60)
        assert not any(n["text"] == "Found one" for n in milo.notices)

        # Ines walks away and nobody knows it yet. What is said to all of them
        # is said at once, and is with whoever is there at once: neither whoever
        # says it nor the others wait until it is clear that she is gone. The
        # same goes for the first word in a chat with her.
        def waits():
            return rosa.ask("talk")["messages"][-1]["waiting"]
        until("nobody waits for anything", lambda: not any(m["waiting"] for p in PHONES for m in p.ask("talk")["messages"]), 60)
        sh("ip", "link", "set", "gv3", "down")
        began = time.time()
        rosa.ask("chat.send", group=True, text="It is in the shed")
        alone = rosa.ask("chat.open", **{"with": [ines.ask("status")["address"]]})["session"]
        rosa.ask("chat.send", session=alone, text="Where are you")
        assert time.time() - began < 6, f"Rosa's words were held up for {time.time() - began:.1f} s"
        assert rosa.said(alone) == ["Where are you"] and waits()
        until("Ines walks away, and Milo reads at once what is said to all", lambda: milo.talk()[-1] == "It is in the shed", 8)
        rosa.ask("chat.send", session=chat, text="She is gone")
        until("and what is said to him", lambda: milo.said(chat)[-1] == "She is gone", 8)
        assert waits(), "what Ines has not got is said to be there"
        sh("ip", "link", "set", "gv3", "up")
        until("she has it all when she is back", lambda: ines.talk()[-1] == "It is in the shed" and ines.chat_ending_in("Where are you"), 120)
        until("and it waits no more", lambda: not waits(), 30)

        # Milo's phone lives in his own garden as well, whichever was opened
        # last: each is asked by its name.
        milo.ask("post", garden=his, text="Only for me")
        until("Milo writes in his own garden beside it", lambda: [p["text"] for p in milo.ask("feed", garden=his)["posts"]] == ["Only for me"], 120)
        assert "Only for me" not in milo.feed() and milo.ask("status")["current"] == hers
        # One face for both: each garden has its own copy, and keeps it when
        # only his name changes. What the page handed over is left nowhere.
        look = os.urandom(40_000)
        seed = milo.upload(look)
        milo.ask("profile.set", garden=his, name="Milo", media=[seed], shared=True)
        milo.ask("profile.set", garden=hers, name="Milo", media=[seed])
        def faces():
            all = [milo.ask("profile", garden=garden, address=address)["member"] for garden in (his, hers)]
            return [(one["name"], one["avatar"]["object"]) for one in all] if all[0]["avatar"] and all[1]["avatar"] else None
        both = until("he shows his face in both", faces, 120)
        assert both[0][1] != both[1][1], both
        assert not [file for file in milo.has_in_the_open(look[1000:1040]) if "uploads" in file]
        for garden in (his, hers):
            milo.ask("profile.set", garden=garden, name="Milo B", keep_avatar=True)
        until("and keeps it under another name", lambda: faces() == [("Milo B", both[0][1]), ("Milo B", both[1][1])] and not milo.ask("profile", garden=his, address=address)["member"]["growing"], 120)
        milo.ask("profile.set", garden=hers, name="Milo")
        until("which he takes back", lambda: rosa.names() == ["Ines", "Milo", "Rosa"], 120)
        milo.ask("garden.leave", chain_id=his)
        left = milo.ask("status")
        assert {g["chain_id"] for g in left["gardens"]} == {hers, orchard} and left["current"] == hers
        until("and leaves it without leaving hers", milo.open, 30)

        call = rosa.ask("call.start", **{"with": [address], "video": False})["session"]
        until("Milo's phone knows of a call", lambda: milo.http("POST", "/v1/call", json.dumps(
            {"method": "call.say", "params": {"session": call, "word": "here"}}).encode())[0] == 200, 30)
        until("which rings", lambda: any(n["kind"] == "call" for n in milo.notices), 20)
        rings = milo.ask("chat.where", session=call)["ring"]
        assert rings["from"] == rosa.ask("status")["address"] and address in rings["with"], rings
        until("he answers it", lambda: any(f.get("word") == "here" for f in rosa.ask("call.next", session=call)["frames"]), 30)
        sound = base64.urlsafe_b64encode(b"a piece of sound").decode().rstrip("=")
        shown = rosa.ask("call.push", session=call, media=sound)["scene"]
        frame = until("and hears her", lambda: next((f for f in milo.ask("call.next", session=call)["frames"] if f.get("media") == sound), None), 30)
        assert shown and frame["scene"] == shown, "he saw another symbol than she showed"
        rosa.ask("call.end", session=call)
        # What the page's own tests take for the app says what the app says.
        if shutil.which("node"):
            shapes = os.path.join(os.path.dirname(os.path.abspath(__file__)), "shapes.mjs")
            said = subprocess.run(["ip", "netns", "exec", "g1", "node", shapes, rosa.secret], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
            print(said.stdout.decode().strip(), flush=True)
            if said.returncode:
                raise SystemExit("the stand-in of the page's tests is not like the app")

        rosa.switch_off()
        until("Milo sees that she left", lambda: milo.here() == ["Ines", "Milo"], 120)
        milo.ask("post", text="Rosa is away and the garden goes on")
        until("a post without the founder", lambda: all("Rosa is away and the garden goes on" in p.feed() for p in (milo, ines)), 300)
        assert ines.http("GET", "/v1/object/" + media["object"])[0] == 200, "her picture went with her"
        rosa.switch_on()
        until("she reads it when she is back", lambda: "Rosa is away and the garden goes on" in rosa.feed(), 200)

        rosa.switch_off()
        milo.switch_off()
        until("Ines is alone", lambda: ines.here() == ["Ines"], 120)
        ines.ask("post", text="Written with nobody here")
        time.sleep(12)
        waits = ines.ask("feed")["pending"]
        assert [(w["text"], w["failed"]) for w in waits] == [("Written with nobody here", None)], waits
        milo.switch_on()
        until("what she wrote alone went when he came", lambda: all("Written with nobody here" in p.feed() for p in (milo, ines)), 200)
        rosa.switch_on()
        # Written the moment it is on, before it has looked at anything: it
        # goes, and where they speak already.
        one = milo.ask("status")["address"]
        assert rosa.ask("chat.open", **{"with": [one]})["session"] == chat, "a second chat with him"
        rosa.ask("chat.send", session=chat, text="I am only just on")
        rosa.ask("chat.send", group=True, text="And so I am for all")
        until("what she says at once is heard", lambda: milo.said(chat)[-1] == "I am only just on" and all(p.talk()[-1] == "And so I am for all" for p in (milo, ines)), 120)
        until("and Rosa has it too", lambda: "Written with nobody here" in rosa.feed(), 200)

        # Milo has a new phone, made from his words: nothing is in it of what
        # he said and heard. It hears it from Rosa, and he speaks to her. What
        # he says to all waits neither for Ines, who is away, nor in the place
        # of anything he said before.
        until("they have heard the same", lambda: rosa.talk() == milo.talk() == ines.talk(), 60)
        before = ines.talk()
        ines.switch_off()
        milo.switch_off()
        shutil.rmtree(os.path.join(milo.dir, "gardens", hers[2:], "node", "chain.db"))
        milo.switch_on()
        until("Milo's new phone finds the garden", lambda: milo.open() and milo.names() == ["Ines", "Milo", "Rosa"], 200)
        rosa.ask("chat.send", session=chat, text="Is it a new one")
        until("and has what was said to him, from the beginning", lambda: milo.chat_ending_in("Is it a new one") == chat and milo.said(chat) == rosa.said(chat), 120)
        milo.ask("chat.send", session=chat, text="It is")
        until("she reads him", lambda: rosa.said(chat)[-1] == "It is", 60)
        rosa.ask("chat.send", group=True, text="He has a new phone")
        until("he has what was said to all as well", lambda: milo.talk() == [*before, "He has a new phone"], 120)
        milo.ask("chat.send", group=True, text="I am here again")
        until("and says something to all while Ines is away", lambda: rosa.talk()[-1] == "I am here again", 30)
        ines.switch_on()
        until("which she has when she is back", lambda: ines.talk() == milo.talk() == rosa.talk() == [*before, "He has a new phone", "I am here again"], 200)
        until("and it waits for nobody", lambda: not any(m["waiting"] for p in PHONES for m in p.ask("talk")["messages"]), 120)
        assert all(p.app.poll() is None for p in PHONES)
        print("three phones, one garden: done")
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
