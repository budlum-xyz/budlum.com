#!/usr/bin/env python3
"""Three phones on one Wi-Fi: a garden from its founding to its founder's absence.

    sudo python3 garden/tests/phones.py <garden-dev> [scenario ...]

Each phone is the app's native half in a network namespace of its own, on one
bridge. The ports are the phone's own (127.0.0.1:47613 for the page), the nodes
are real, and everything is asked the way the page asks it: over the same door,
with the same origin and secret. Nothing here is a stand-in but the phone.
"""
import base64
import json
import os
import queue
import shutil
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

    def __init__(self, n, name, program, home):
        self.n, self.name, self.program = n, name, program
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
        self.app = subprocess.Popen(
            [*(["ip", "netns", "exec", f"g{self.n}"] if self.n else []), self.program, "--dir", self.dir],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=self.log,
            env=dict(os.environ, RUST_LOG="info"))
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

    def switch_off(self):
        self.app.stdin.close()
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
                with urllib.request.urlopen(request, timeout=90) as answer:
                    return answer.status, answer.read()
            except urllib.error.HTTPError as error:
                return error.code, error.read()
        return self._there(go)

    def ask(self, method, **params):
        status, body = self.http("POST", "/v1/call", json.dumps({"method": method, "params": params}).encode())
        answer = json.loads(body or b"{}")
        if "result" not in answer:
            raise SystemExit(f"{self.name}: {method} answered {status} {answer}\n{self.tail()}")
        return answer["result"]

    def open(self):
        return (self.ask("status")["garden"] or {}).get("state") == "open"

    def feed(self):
        return [post["text"] for post in self.ask("feed")["posts"]]

    def share_picture(self, text, picture):
        status, body = self.http("POST", "/v1/upload", picture)
        assert status == 200, body
        upload = json.loads(body)["result"]
        self.ask("post", text=text, media=[{
            "upload": upload["upload"], "type": "image/webp", "width": 100, "height": 80, "bytes": upload["bytes"]}])

    def chat_ending_in(self, text):
        """The chat whose last words are `text`."""
        return next((c["session"] for c in self.ask("chats")["chats"] if (c["last"] or {}).get("text") == text), None)

    def here(self):
        return sorted(str(member["name"]) for member in self.ask("members")["members"] if member["here"])

    def gathered(self, folder):
        """The posts of a list, once nothing of it is on its way any more."""
        lists = self.ask("lists")["lists"]
        settled = [post["id"] for post in self.ask("list", id=folder)["posts"]]
        return settled if [one["posts"] for one in lists if one["id"] == folder] == [settled] else None

    def names(self):
        return sorted(str(member["name"]) for member in self.ask("members")["members"])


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
        rosa.ask("garden.found", name="The garden")
        until("Rosa founds a garden", rosa.open, 60)
        rosa.ask("profile.set", name="Rosa", about="Tomatoes")
        rosa.ask("post", text="The first tomatoes are ripe")
        until("her first post is in it", lambda: rosa.feed() == ["The first tomatoes are ripe"], 120)

        picture = os.urandom(400_000)
        rosa.share_picture("A picture of them", picture)
        until("and one with a picture", lambda: len(rosa.feed()) == 2, 120)
        media = rosa.ask("feed")["posts"][0]["media"][0]

        rosa.switch_off()
        rosa.switch_on()
        until("the garden is there after a restart", lambda: rosa.open() and len(rosa.feed()) == 2, 60)

        # Her phone meets his in a garden of his own before he is invited into
        # hers. A phone has one node for all its gardens, and it is not held
        # against it where it has been.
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
        until("a garden with nothing to do makes no blocks", lambda: quiet(PHONES), 60)

        sh("ip", "link", "set", "gv2", "down")
        until("Milo walks out of the Wi-Fi", lambda: all(p.here() == ["Ines", "Rosa"] for p in (rosa, ines)), 120)
        sh("ip", "link", "set", "gv2", "up")
        until("and is here again when he is back in it", lambda: all(p.here() == everyone for p in PHONES), 120)

        address = milo.ask("status")["address"]
        chat = rosa.ask("chat.open", **{"with": [address]})["session"]
        rosa.ask("chat.send", session=chat, text="Hello Milo")
        until("Milo reads a message", lambda: milo.chat_ending_in("Hello Milo"), 60)
        # No page is open on his phone: the app itself tells him.
        until("and his phone told him", lambda: any(n["from"] == "Rosa" and n["text"] == "Hello Milo" for n in milo.notices), 15)
        milo.ask("chat.send", session=chat, text="Hello Rosa")
        until("Rosa reads his answer", lambda: rosa.chat_ending_in("Hello Rosa"), 60)
        assert not ines.ask("chats")["chats"], "a chat of two is on the third phone"
        call = rosa.ask("call.start", **{"with": [address], "video": False})["session"]
        until("Milo's phone knows of a call", lambda: milo.http("POST", "/v1/call", json.dumps(
            {"method": "call.say", "params": {"session": call, "word": "here"}}).encode())[0] == 200, 30)
        until("which rings", lambda: any(n["kind"] == "call" for n in milo.notices), 20)
        until("he answers it", lambda: any(f.get("word") == "here" for f in rosa.ask("call.next", session=call)["frames"]), 30)
        sound = base64.urlsafe_b64encode(b"a piece of sound").decode().rstrip("=")
        rosa.ask("call.push", session=call, media=sound)
        until("and hears her", lambda: any(f.get("media") == sound for f in milo.ask("call.next", session=call)["frames"]), 30)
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
        until("and Rosa has it too", lambda: "Written with nobody here" in rosa.feed(), 200)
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
