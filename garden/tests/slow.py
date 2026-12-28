#!/usr/bin/env python3
"""A way as it is between two homes: it takes a while, and loses something.

    ip netns exec <where> python3 garden/tests/slow.py <one device> <another>

What comes in at one of the two devices goes out at the other a little later,
in its order, and as much of it as a home's own line carries. The kernel has
`netem` for that, and not every computer's kernel has `netem`.
"""
import array
import fcntl
import heapq
import random
import select
import socket
import struct
import sys
import time

# How long one takes, how much that varies, in seconds; what is lost of a
# hundred; how many bytes go in a second, and for how long something may wait.
LATE, SPREAD, LOST, RATE, WAITS = 0.020, 0.003, 0.5, 1_000_000, 0.4
OUTGOING = 4


def whole(device):
    """Every packet leaves `device` as it goes over a line: of its own size, and
    with its own sum. Otherwise a kernel hands on large ones that never were."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as ask:
        for what in (0x17, 0x1F, 0x22, 0x24):  # sums, TCP and UDP in one piece, and any other
            value = array.array("B", struct.pack("II", what, 0))
            try:
                fcntl.ioctl(ask, 0x8946, struct.pack("16sP", device.encode(), value.buffer_info()[0]))
            except OSError:
                pass


def carry(one, another):
    ends = []
    for device in (one, another):
        end = socket.socket(socket.AF_PACKET, socket.SOCK_RAW, socket.htons(3))
        end.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 8 << 20)
        end.bind((device, 0))
        end.setblocking(False)
        ends.append(end)
    waits, free, last, n = [], [0.0, 0.0], [0.0, 0.0], 0
    while True:
        now = time.monotonic()
        while waits and waits[0][0] <= now:
            _, _, to, packet = heapq.heappop(waits)
            try:
                ends[to].send(packet)
            except OSError:
                pass  # The line is cut.
        ready = select.select(ends, [], [], max(0, waits[0][0] - now) if waits else 1)[0]
        now = time.monotonic()
        for end in ready:
            to = 1 - ends.index(end)
            for _ in range(256):
                try:
                    packet, (_, _, kind, *_) = end.recvfrom(65536)
                except OSError:
                    break
                if kind == OUTGOING or random.random() * 100 < LOST or free[to] - now > WAITS:
                    continue
                free[to] = max(free[to], now) + len(packet) / RATE
                last[to] = max(last[to], free[to] + max(0, random.gauss(LATE, SPREAD)))
                n += 1
                heapq.heappush(waits, (last[to], n, to, packet))


if __name__ == "__main__":
    if sys.argv[1] == "whole":
        whole(sys.argv[2])
    else:
        carry(sys.argv[1], sys.argv[2])
