//! FMD2: the difference machine.
//!
//! The machine reads a content scene by scene and, before every module, says
//! what it expects and how sure it is. The coder stores only how wrong it
//! was. The decoder holds the same machine, makes the same guesses and adds
//! the stored surprise, so the scene comes back bit for bit: nothing is
//! generated, a wrong guess costs bits and never changes the output.
//!
//! Everything is integer arithmetic. The same content, level, geometry and
//! references give the same bytes on every target.
//!
//! What it looks at, for every bit:
//!
//! * up to 76 contexts of the plane the bytes lie on ([`Geometry`]): the last
//!   bytes, the word, the row above, the field, the open bracket, the record
//!   above, the pixel's neighbours, the place inside an instruction;
//! * in each context, how the bit went before (a bit history) and the last
//!   three bytes seen there;
//! * three exact matches (5, 10 and 20 bytes) that survive a mismatch;
//! * the nearest scene: the place in everything read so far, references
//!   included, whose last 32 bytes look most like the current ones. It is
//!   followed through mismatches and realigned within 32 bytes.
//!
//! A two layer mixer weighs all of it and four correction tables adjust the
//! result.

/// Content bytes of one scene: the payload of one version 40-L symbol after
/// its 26 byte frame header.
pub const SCENE_BYTES: usize = 2911;

/// The smallest and largest table size.
const LEVELS: std::ops::RangeInclusive<u8> = 1..=6;

/// Added to a level: read lines with a third of the contexts and half the
/// weight sets. About three times as fast and a few hundredths larger, for
/// long content on a phone. Only for [`Geometry::Line`].
pub const QUICK: u8 = 16;

/// The plane the bytes of a stream lie on. The encoder finds it, the stream
/// names it, the decoder only reads it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Geometry {
    /// Lines and fields: text, code, tables, logs. `sep` is the field
    /// separator, 0 for none.
    Line {
        /// The field separator byte, 0 for none.
        sep: u8,
    },
    /// Fixed records of `step` bytes with lanes of `band` bytes (0: `step`).
    Record {
        /// The record length, 1 to 65 535.
        step: u32,
        /// The lane width, 0 for the record length.
        band: u32,
    },
    /// Whole numbers: samples of sound or pixels.
    Number(Number),
    /// x86-64 machine code.
    Code,
}

/// The layout of a stream of numbers.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Number {
    /// Bytes in a row of pixels; 0 for a one dimensional signal.
    pub row: u32,
    /// Bytes in a sample, 1 to 4.
    pub width: u8,
    /// Samples in a pixel or a sound frame, 1 to 4.
    pub channels: u8,
    /// The samples are little endian.
    pub swap: bool,
    /// The samples are signed.
    pub signed: bool,
    /// Where the first sample starts.
    pub offset: u32,
}

/// Why a stream was refused.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum MachineError {
    /// The level is outside 1 to 6.
    Level(u8),
    /// The geometry's numbers contradict each other.
    Geometry,
    /// References are not bound to a stream of numbers.
    References,
    /// Bytes after the last scene's difference.
    Trailing,
    /// The differences end before the content does.
    Short,
}

impl std::fmt::Display for MachineError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Level(l) => write!(f, "level {l} is not 1 to 6"),
            Self::Geometry => write!(f, "the geometry contradicts itself"),
            Self::References => write!(f, "a stream of numbers takes no reference"),
            Self::Trailing => write!(f, "bytes after the last scene"),
            Self::Short => write!(f, "the differences end too early"),
        }
    }
}

impl std::error::Error for MachineError {}

impl Geometry {
    /// Refuse a geometry whose numbers contradict each other.
    ///
    /// # Errors
    ///
    /// [`MachineError::Geometry`].
    pub fn check(&self) -> Result<(), MachineError> {
        let ok = match *self {
            Self::Line { .. } | Self::Code => true,
            Self::Record { step, band } => (1..=65_535).contains(&step) && band <= 65_535,
            Self::Number(n) => {
                (1..=4).contains(&n.width)
                    && (1..=4).contains(&n.channels)
                    && n.row <= 262_144
                    && n.row % (u32::from(n.width) * u32::from(n.channels)) == 0
            }
        };
        if ok {
            Ok(())
        } else {
            Err(MachineError::Geometry)
        }
    }
}

// --- tables -------------------------------------------------------------

/// The largest log-odds, in 1/256.
const DMAX: i32 = 3071;
/// 65536 / (1 + e^(-(j - 24) / 2)), the squash curve at steps of 128.
const CURVE: [i32; 49] = [
    1, 1, 1, 2, 3, 5, 8, 13, 22, 36, 60, 98, 162, 267, 439, 720, 1179, 1921, 3108, 4971, 7812,
    11955, 17625, 24743, 32768, 40793, 47911, 53581, 57724, 60565, 62428, 63615, 64357, 64816,
    65097, 65269, 65374, 65438, 65476, 65500, 65514, 65523, 65528, 65531, 65533, 65534, 65535,
    65535, 65535,
];

struct Tables {
    squash: Vec<u16>,
    stretch12: Vec<i16>,
    rate: Vec<u32>,
    next: [[u8; 2]; 256],
    seen: [[u8; 2]; 256],
}

/// The bit history states: counts of zeros and ones, bounded, with the last
/// bit while the history is short. Built once, by rule.
fn history_states() -> ([[u8; 2]; 256], [[u8; 2]; 256]) {
    const BOUND: [i32; 6] = [20, 48, 15, 8, 6, 5];
    fn width(a: i32, b: i32) -> usize {
        let (hi, lo) = if a < b { (b, a) } else { (a, b) };
        let bound = usize::try_from(lo).ok().and_then(|i| BOUND.get(i).copied());
        match bound {
            Some(limit) if hi >= 0 && hi <= limit => 1 + usize::from(lo > 0 && hi + lo <= 17),
            _ => 0,
        }
    }
    fn fade(n: i32) -> i32 {
        [1, 2, 3, 4, 5, 7, 8].iter().filter(|&&k| n >= k).count() as i32
    }
    fn step(zeros: i32, ones: i32, bit: usize) -> (i32, i32) {
        if zeros < ones {
            let (a, b) = step(ones, zeros, 1 - bit);
            return (b, a);
        }
        let (mut n0, mut n1) = if bit == 1 {
            (fade(zeros), ones + 1)
        } else {
            (zeros + 1, fade(ones))
        };
        while width(n0, n1) == 0 {
            if n1 < 2 {
                n0 -= 1;
            } else {
                n0 = (n0 * (n1 - 1) + n1 / 2) / n1;
                n1 -= 1;
            }
        }
        (n0, n1)
    }
    let mut number = std::collections::BTreeMap::new();
    let mut list = Vec::new();
    for total in 0..50i32 {
        for n1 in 0..=total {
            let n0 = total - n1;
            let w = width(n0, n1);
            if w > 0 {
                number.insert((n0, n1, 0usize), list.len());
                number.insert((n0, n1, 1usize), list.len() + w - 1);
                for _ in 0..w {
                    list.push((n0, n1));
                }
            }
        }
    }
    let mut next = [[0u8; 2]; 256];
    let mut seen = [[0u8; 2]; 256];
    for (state, &(n0, n1)) in list.iter().enumerate() {
        if let (Some(nx), Some(sn)) = (next.get_mut(state), seen.get_mut(state)) {
            *sn = [n0 as u8, n1 as u8];
            for (bit, slot) in nx.iter_mut().enumerate() {
                let (a, b) = step(n0, n1, bit);
                *slot = number.get(&(a, b, bit)).copied().unwrap_or(0) as u8;
            }
        }
    }
    (next, seen)
}

impl Tables {
    fn new() -> Self {
        let mut squash = Vec::with_capacity(2 * DMAX as usize + 1);
        for d in -DMAX..=DMAX {
            let q = d + 3072;
            let (lo, w) = ((q >> 7) as usize, q & 127);
            let v = (CURVE[lo] * (128 - w) + CURVE[lo + 1] * w + 64) >> 7;
            squash.push(v.clamp(1, 65535) as u16);
        }
        let mut stretch = vec![DMAX as i16; 65536];
        let mut from = 0i32;
        for d in -DMAX..=DMAX {
            let v = i32::from(squash[(d + DMAX) as usize]);
            for p in from..=v {
                stretch[p as usize] = d as i16;
            }
            from = from.max(v + 1);
        }
        let stretch12 = (0..4096)
            .map(|p| stretch[p * 16 + 8].clamp(-2047, 2047))
            .collect();
        let rate = (0..1024u32).map(|n| (2 * 65536) / (2 * n + 3)).collect();
        let (next, seen) = history_states();
        Self {
            squash,
            stretch12,
            rate,
            next,
            seen,
        }
    }

    #[inline]
    fn squash(&self, d: i32) -> i32 {
        i32::from(self.squash[(d.clamp(-DMAX, DMAX) + DMAX) as usize])
    }

    /// Log-odds of a counter, from its top 12 bits.
    #[inline]
    fn odds(&self, counter: u32) -> i32 {
        i32::from(self.stretch12[(counter >> 20) as usize])
    }
}

/// Move a counter (22 bits of probability, 10 bits of age) towards `bit`.
#[inline]
fn learn(counter: &mut u32, bit: u32, limit: u32, rate: &[u32]) {
    let age = *counter & 1023;
    let p = (*counter >> 10) as i32;
    let goal = if bit == 1 { 4_194_303 } else { 0 };
    let p = p + ((i64::from(goal - p) * i64::from(rate[age as usize])) >> 16) as i32;
    *counter = ((p as u32) << 10) | (age + u32::from(age < limit));
}

#[inline]
fn mixed(mut h: u32) -> u32 {
    h ^= h >> 16;
    h = h.wrapping_mul(0x7FEB_352D);
    h ^= h >> 15;
    h = h.wrapping_mul(0x846C_A68B);
    h ^= h >> 16;
    h
}

#[inline]
fn h2(a: u32, b: u32) -> u32 {
    mixed(
        a.wrapping_mul(0x9E37_79B1)
            .wrapping_add(mixed(b.wrapping_add(0x632B_E5AB))),
    )
}

fn is_word(b: u32) -> bool {
    (97..=122).contains(&b)
        || (65..=90).contains(&b)
        || (48..=57).contains(&b)
        || b == 95
        || b >= 128
}

/// The character class: letter, capital, digit, blank, line end,
/// punctuation, other, control.
fn class(b: u32) -> u32 {
    match b {
        97..=122 | 128.. => 0,
        65..=90 => 1,
        48..=57 => 2,
        32 | 9 => 3,
        10 | 13 => 4,
        46 | 44 | 59 | 58 | 33 | 63 => 5,
        0..=31 | 127 => 7,
        _ => 6,
    }
}

fn group(b: u32) -> u32 {
    match b {
        97..=122 => 97,
        65..=90 => 65,
        48..=57 => 48,
        192.. => 0x81,
        128.. => 0x80,
        _ => b,
    }
}

/// Vowel, consonant, blank, digit, high byte, joiner, punctuation, other.
fn sound(b: u32) -> u32 {
    let l = b | 32;
    match l {
        97 | 101 | 105 | 111 | 117 => return 1,
        98..=122 => return 2,
        _ => {}
    }
    match b {
        48..=57 => 4,
        128.. => 5,
        32 | 10 | 9 | 13 => 3,
        39 | 45 => 6,
        46 | 44 | 59 | 58 | 33 | 63 => 7,
        _ => 0,
    }
}

fn run_class(n: u32) -> u32 {
    match n {
        0..=7 => n,
        8..=11 => 8,
        12..=15 => 9,
        16..=23 => 10,
        24..=31 => 11,
        32..=63 => 12,
        64..=127 => 13,
        128..=254 => 14,
        _ => 15,
    }
}

fn bits_of(mut v: u32) -> u32 {
    let mut q = 0;
    while v > 0 && q < 15 {
        q += 1;
        v >>= 1;
    }
    q
}

// --- the machine --------------------------------------------------------

/// The most contexts any geometry sets.
const CONTEXTS: usize = 96;
/// Inputs a context gives the mixer.
const PER_CONTEXT: usize = 4;
/// Inputs a mixer row holds.
const ROW: usize = PER_CONTEXT * CONTEXTS + 24;
/// The most weight sets of the first layer.
const SETS: usize = 16;
const SET_ROWS: usize = 12_288;
const FIELDS: usize = 64;
const GUESSES: usize = 8;
const SHORT_LMS: usize = 16;
const MIDDLE_LMS: usize = 32;
const LONG_LMS: usize = 128;
const MATCHES: usize = 3;
const MATCH_MIN: [u32; MATCHES] = [5, 10, 20];
/// Weight sets of the last layer: bit, match, partial byte, last byte.
const FINALS: usize = 4;

#[derive(Default, Clone, Copy)]
struct Bracket {
    kind: u32,
    at: u32,
    inside: u32,
}

/// The nearest scene: where it is and how well it has held.
struct Near {
    on: bool,
    at: u32,
    hits: u32,
    run: u32,
    last: u32,
    prior: u32,
    head: Vec<u32>,
    chain: Vec<u32>,
    byte: u32,
    slot: usize,
}

/// Where the next byte of machine code stands in its instruction.
#[derive(Default)]
struct Instruction {
    stage: u32,
    left: u32,
    opcode: u32,
    modrm: u32,
    sib: u32,
    prefix: u32,
    h1: u32,
    h2: u32,
    h3: u32,
    key: u32,
    done: u32,
    value: u32,
    immediate: u32,
    rex: u32,
    map: u32,
    last: Vec<u32>,
}

/// The words, brackets and rows around the next byte.
struct LineSight {
    word: [u32; 5],
    gap0: u32,
    gap1: u32,
    letters0: u32,
    letters1: u32,
    key: u32,
    length: u32,
    groups0: u32,
    groups1: u32,
    folded: [u32; 3],
    nibbles: u32,
    sounds: u32,
    sound_runs: u32,
    last_sound: u32,
    marks: u32,
    plain: u32,
    token: usize,
    follows: Vec<u32>,
    seen_at: Vec<u32>,
    open: Vec<Bracket>,
    closed: u32,
    closed_inside: u32,
    closed_at: u32,
}

struct Machine {
    t: Tables,
    geometry: Geometry,
    mask: u32,
    match_mask: u32,
    slots: Vec<[u8; 16]>,
    last3: Vec<u32>,
    state_p: Vec<u32>,
    run_p: Vec<u32>,
    byte_p: Vec<u32>,
    order0: Vec<u32>,
    order1: Vec<u32>,
    match_p: Vec<u32>,
    buf: Vec<u8>,
    match_at: [Vec<u32>; MATCHES],
    after1: Vec<u16>,
    after2: Vec<u32>,
    w1: Vec<i32>,
    w2: Vec<i32>,
    fix: [Vec<u16>; 4],
    c0: u32,
    bit: u32,
    c4: u32,
    c8: u32,
    c12: u32,
    c16: u32,
    c20: u32,
    pos: u32,
    bits: u64,
    word: u32,
    word1: u32,
    word2: u32,
    word_len: u32,
    word_first: u32,
    line: u32,
    line1: u32,
    line2: u32,
    line3: u32,
    first: u32,
    indent: u32,
    indenting: bool,
    classes: u32,
    field: u32,
    field_hash: u32,
    quoted: bool,
    fields: [u32; FIELDS + 1],
    above_fields: [u32; FIELDS + 1],
    above_count: u32,
    above_end: u32,
    token: u32,
    token1: u32,
    key: u32,
    value: u32,
    norm0: u32,
    norm1: u32,
    norm_gap: bool,
    first_word: u32,
    first_word_done: bool,
    nest: [u32; 32],
    nest_depth: u32,
    signs: u32,
    page: LineSight,
    ins: Instruction,
    n: Number,
    frame: u32,
    residual: bool,
    guess: [i32; GUESSES],
    code: [u32; GUESSES],
    activity: u32,
    act: i64,
    lms_a: [[i32; SHORT_LMS]; 4],
    lms_b: [[i32; MIDDLE_LMS]; 4],
    lms_l: [[i32; LONG_LMS]; 4],
    byte_of: u32,
    channel: u32,
    sample_at: u32,
    z1: [u32; 4],
    z2: [u32; 4],
    zc: [u32; 4],
    ctx: Vec<u32>,
    slot: [u32; CONTEXTS],
    hist: [u32; CONTEXTS],
    si: [u32; CONTEXTS],
    ri: [u32; CONTEXTS],
    bi: [u32; CONTEXTS],
    m_at: [u32; MATCHES],
    m_len: [u32; MATCHES],
    m_hist: [u32; MATCHES],
    m_slot: [usize; MATCHES],
    x: Vec<i32>,
    inputs: usize,
    sets: usize,
    set: [usize; SETS],
    s1: [i32; SETS + 1],
    p1: [i32; SETS],
    fsel: [usize; FINALS],
    fp: [i32; FINALS],
    fix_at: [usize; 4],
    near: Near,
    quick: bool,
}

/// The contexts of a quick machine, by their place among those of a line.
const QUICK_CONTEXTS: [bool; 76] = {
    let mut keep = [false; 76];
    let list = [
        1, 2, 65, 74, 69, 73, 17, 54, 24, 10, 58, 50, 71, 67, 55, 32, 0, 31, 62, 34, 66, 3, 64, 38,
    ];
    let mut i = 0;
    while i < list.len() {
        keep[list[i]] = true;
        i += 1;
    }
    keep
};

/// Its weight sets: the partial byte, the nearest scene, the last two bytes,
/// the expected byte, both halves of the last one and the kinds of the last
/// three.
const QUICK_SETS: [usize; 7] = [0, 1, 2, 5, 6, 7, 8];

#[inline]
fn dot(w: &[i32], x: &[i32]) -> i64 {
    let s = w
        .iter()
        .zip(x)
        .fold(0i32, |s, (&w, &x)| s.wrapping_add(w.wrapping_mul(x) >> 8));
    i64::from(s) << 8
}

#[inline]
fn train(w: &mut [i32], x: &[i32], e: i32) {
    for (w, &x) in w.iter_mut().zip(x) {
        let v = w.wrapping_add(x.wrapping_mul(e).wrapping_add(8192) >> 14);
        *w = v.clamp(-524_288, 524_287);
    }
}

#[inline]
fn limit(v: i64) -> i32 {
    (v >> 16).clamp(i64::from(-DMAX), i64::from(DMAX)) as i32
}

const fn clamp255(v: i32) -> u32 {
    if v < 0 {
        0
    } else if v > 255 {
        255
    } else {
        v as u32
    }
}

impl Machine {
    fn new(level: u8, geometry: Geometry) -> Result<Self, MachineError> {
        let quick = level & QUICK != 0;
        let lines = matches!(geometry, Geometry::Line { .. });
        if !LEVELS.contains(&(level & !QUICK)) || (quick && !lines) {
            return Err(MachineError::Level(level));
        }
        let level = level & !QUICK;
        geometry.check()?;
        let t = Tables::new();
        let slots = 1usize << (18 + level);
        let matches = 1usize << (16 + level);
        let n = match geometry {
            Geometry::Number(n) => n,
            _ => Number {
                row: 0,
                width: 1,
                channels: 1,
                swap: false,
                signed: false,
                offset: 0,
            },
        };
        let residual = matches!(geometry, Geometry::Number(n) if n.row == 0);
        let mut state_p = vec![0u32; CONTEXTS * 256];
        for (i, slot) in state_p.iter_mut().enumerate() {
            let [n0, n1] = t.seen[i % 256];
            let (n0, n1) = (u64::from(n0), u64::from(n1));
            let p = ((4 * n1 + 1) << 22) / (4 * (n0 + n1) + 2);
            *slot = ((p.min(4_194_303) as u32) << 10) | 6;
        }
        let toward = |i: usize, up: u32, down: u32| (if i & 1 == 1 { up } else { down }) << 20;
        let run_p = (0..=CONTEXTS * 128)
            .map(|i| toward(i.wrapping_sub(1), 3000, 1096))
            .collect();
        let match_p = (0..16_384).map(|i| toward(i, 3400, 696)).collect();
        let fix = [256usize, 65_536, 131_072, 262_144].map(|n| {
            let row: Vec<u16> = (0..49).map(|j| t.squash((j - 24) * 128) as u16).collect();
            row.iter()
                .copied()
                .cycle()
                .take(n * 49)
                .collect::<Vec<u16>>()
        });
        let mut w1 = vec![0i32; SET_ROWS * ROW];
        for row in w1.as_chunks_mut::<ROW>().0 {
            for (i, w) in row.iter_mut().enumerate() {
                *w = match i % PER_CONTEXT {
                    0 => 600,
                    2 | 3 => 500,
                    _ => 0,
                };
            }
        }
        let mut lms_a = [[0i32; SHORT_LMS]; 4];
        let mut lms_b = [[0i32; MIDDLE_LMS]; 4];
        let mut lms_l = [[0i32; LONG_LMS]; 4];
        for c in 0..4 {
            lms_a[c][0] = 32_768;
            lms_b[c][0] = 32_768;
            lms_l[c][0] = 32_768;
        }
        let mut m = Self {
            t,
            geometry,
            mask: slots as u32 - 1,
            match_mask: matches as u32 - 1,
            slots: vec![[0u8; 16]; slots],
            last3: vec![0; slots],
            state_p,
            run_p,
            byte_p: vec![2048 << 20; CONTEXTS * 12 * 32 + 1],
            order0: vec![2048 << 20; 256],
            order1: vec![2048 << 20; 65_536],
            match_p,
            buf: vec![0; slots],
            match_at: [vec![0; matches], vec![0; matches], vec![0; matches]],
            after1: vec![0; 256],
            after2: vec![0; 65_536],
            w1,
            w2: vec![0; 1280 * (SETS + 1)],
            fix,
            c0: 1,
            bit: 0,
            c4: 0,
            c8: 0,
            c12: 0,
            c16: 0,
            c20: 0,
            pos: 0,
            bits: 0,
            word: 0,
            word1: 0,
            word2: 0,
            word_len: 0,
            word_first: 0,
            line: 0,
            line1: 0,
            line2: 0,
            line3: 0,
            first: 0,
            indent: 0,
            indenting: true,
            classes: 0,
            field: 0,
            field_hash: 0,
            quoted: false,
            fields: [0; FIELDS + 1],
            above_fields: [0; FIELDS + 1],
            above_count: 0,
            above_end: 0,
            token: 0,
            token1: 0,
            key: 0,
            value: 0,
            norm0: 0,
            norm1: 0,
            norm_gap: false,
            first_word: 0,
            first_word_done: false,
            nest: [0; 32],
            nest_depth: 0,
            signs: 0,
            page: LineSight {
                word: [0; 5],
                gap0: 0,
                gap1: 0,
                letters0: 0,
                letters1: 0,
                key: 0,
                length: 0,
                groups0: 0,
                groups1: 0,
                folded: [0; 3],
                nibbles: 0,
                sounds: 0,
                sound_runs: 0,
                last_sound: 0,
                marks: 0,
                plain: 0,
                token: 0,
                follows: vec![0; 65_536],
                seen_at: vec![0; 65_536],
                open: vec![Bracket::default()],
                closed: 0,
                closed_inside: 0,
                closed_at: 0,
            },
            ins: Instruction {
                last: vec![0; 4096],
                ..Instruction::default()
            },
            n,
            frame: u32::from(n.width) * u32::from(n.channels),
            residual,
            guess: [0; GUESSES],
            code: [0; GUESSES],
            activity: 0,
            act: 0,
            lms_a,
            lms_b,
            lms_l,
            byte_of: 0,
            channel: 0,
            sample_at: 0,
            z1: [0; 4],
            z2: [0; 4],
            zc: [0; 4],
            ctx: Vec::with_capacity(CONTEXTS),
            slot: [0; CONTEXTS],
            hist: [0; CONTEXTS],
            si: [0; CONTEXTS],
            ri: [0; CONTEXTS],
            bi: [0; CONTEXTS],
            m_at: [0; MATCHES],
            m_len: [0; MATCHES],
            m_hist: [0; MATCHES],
            m_slot: [0; MATCHES],
            x: vec![0; ROW],
            inputs: 0,
            sets: 0,
            set: [0; SETS],
            s1: [0; SETS + 1],
            p1: [0; SETS],
            fsel: [0; FINALS],
            fp: [0; FINALS],
            fix_at: [0; 4],
            quick,
            near: Near {
                on: false,
                at: 0,
                hits: 0,
                run: 0,
                last: 0,
                prior: 0,
                head: vec![0; matches],
                chain: vec![0; slots],
                byte: 0,
                slot: 0,
            },
        };
        m.set_contexts();
        m.find_slots();
        m.predict();
        let share = 65_536 / m.sets as i32;
        for row in m.w2.as_chunks_mut::<{ SETS + 1 }>().0 {
            for w in row.iter_mut().take(m.sets) {
                *w = share;
            }
        }
        Ok(m)
    }

    const fn numbers(&self) -> bool {
        matches!(self.geometry, Geometry::Number(_)) && self.pos >= self.n.offset
    }

    #[inline]
    fn back(&self, n: u32) -> u32 {
        u32::from(self.buf[(self.pos.wrapping_sub(n) & self.mask) as usize])
    }

    #[inline]
    fn byte(&self, at: u32) -> u32 {
        u32::from(self.buf[(at & self.mask) as usize])
    }

    /// The slot of hash `h`: the one that carries its check byte, or the
    /// least used of three, cleared.
    #[inline]
    fn slot_of(&mut self, h: u32) -> u32 {
        let check = (h & 255) as u8;
        let at = (h >> 8) & self.mask;
        let (mut best, mut least) = (at, 999u32);
        for i in 0..3 {
            let c = at ^ i;
            let s = &self.slots[c as usize];
            if s[0] == check {
                return c;
            }
            if u32::from(s[1]) < least {
                least = u32::from(s[1]);
                best = c;
            }
        }
        self.slots[best as usize] = [check, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
        self.last3[best as usize] = 0;
        best
    }

    fn find_slots(&mut self) {
        let half = if self.bit == 0 { 0 } else { self.c0 };
        // The rows lie far apart in memory. Touching them all first lets the
        // processor fetch them side by side.
        let mut hashes = [0u32; CONTEXTS];
        let mut touched = 0u32;
        for (h, &c) in hashes.iter_mut().zip(&self.ctx) {
            *h = h2(c, half);
            touched ^= u32::from(self.slots[((*h >> 8) & self.mask) as usize][0]);
        }
        std::hint::black_box(touched);
        for (i, &h) in hashes.iter().enumerate().take(self.ctx.len()) {
            let s = self.slot_of(h);
            self.slot[i] = s;
            if self.bit == 0 {
                self.hist[i] = s;
            }
        }
    }

    // --- numbers ---

    fn sample(&self, at: u32) -> i32 {
        let w = u32::from(self.n.width);
        let mut v = 0u32;
        for i in 0..w {
            v = (v << 8) | self.byte(at.wrapping_add(i));
        }
        let top = 1u32 << (8 * w - 1);
        if self.n.signed {
            v ^= top;
        }
        (i64::from(v) - i64::from(top)) as i32
    }

    fn bound(&self, v: i64) -> i32 {
        let half = 1i64 << (8 * u32::from(self.n.width) - 1);
        v.clamp(-half, half - 1) as i32
    }

    fn lms(&self, w: &[i32], x: &[i32]) -> i32 {
        let s: i64 = w
            .iter()
            .zip(x)
            .map(|(&w, &x)| i64::from(w) * i64::from(x))
            .sum();
        self.bound(s >> 16)
    }

    fn differences(&self, at: u32) -> (i32, [i32; LONG_LMS], [i32; MIDDLE_LMS]) {
        let (f, w) = (self.frame, u32::from(self.n.width));
        let first = self.sample(at.wrapping_sub(f));
        let mut long = [0i32; LONG_LMS];
        let mut prev = first;
        for (i, slot) in long.iter_mut().enumerate() {
            let next = self.sample(at.wrapping_sub((i as u32 + 2) * f));
            *slot = prev.wrapping_sub(next);
            prev = next;
        }
        let mut middle = [0i32; MIDDLE_LMS];
        let own = if self.n.channels > 1 {
            MIDDLE_LMS - 8
        } else {
            MIDDLE_LMS
        };
        middle[..own].copy_from_slice(&long[..own]);
        for (t, slot) in middle[own..].iter_mut().enumerate() {
            let t = t as u32;
            let a = self.sample(at.wrapping_sub(w + t * f));
            let b = self.sample(at.wrapping_sub(w + (t + 1) * f));
            *slot = a.wrapping_sub(b);
        }
        (first, long, middle)
    }

    fn guess_sample(&mut self) {
        let (st, f, w) = (self.pos, self.frame, u32::from(self.n.width));
        let ch = self.channel as usize;
        let i = i64::from;
        if self.residual {
            let (s1, long, middle) = self.differences(st);
            let s2 = self.sample(st.wrapping_sub(2 * f));
            let s3 = self.sample(st.wrapping_sub(3 * f));
            let pa = self.bound(i(s1) + i(self.lms(&self.lms_a[ch], &long[..SHORT_LMS])));
            let pb = self.bound(i(s1) + i(self.lms(&self.lms_b[ch], &middle)));
            let pl = self.bound(i(s1) + i(self.lms(&self.lms_l[ch], &long)));
            self.guess[0] = s1;
            self.guess[1] = self.bound(2 * i(s1) - i(s2));
            self.guess[2] = self.bound(3 * i(s1) - 3 * i(s2) + i(s3));
            self.guess[3] = pa;
            self.guess[4] = pb;
            self.guess[5] = if ch > 0 {
                let o0 = self.sample(st.wrapping_sub(w));
                let o1 = self.sample(st.wrapping_sub(w + f));
                self.bound(i(o0) + i(s1) - i(o1))
            } else {
                self.bound((i(self.guess[1]) + i(pa)) >> 1)
            };
            self.guess[6] = self.bound((i(pa) + i(pb) + 2 * i(pl)) >> 2);
            self.guess[7] = pl;
            return;
        }
        let row = self.n.row;
        let left = self.sample(st.wrapping_sub(f));
        let up = self.sample(st.wrapping_sub(row));
        let corner = self.sample(st.wrapping_sub(row + f));
        let right = self.sample(st.wrapping_sub(row).wrapping_add(f));
        let left2 = self.sample(st.wrapping_sub(2 * f));
        let up2 = self.sample(st.wrapping_sub(2 * row));
        let plane = i(left) + i(up) - i(corner);
        let (hi, lo) = (left.max(up), left.min(up));
        self.guess[0] = left;
        self.guess[1] = up;
        self.guess[2] = self.bound(plane);
        self.guess[3] = if corner >= hi {
            lo
        } else if corner <= lo {
            hi
        } else {
            self.bound(plane)
        };
        self.guess[4] = self.bound((i(left) + i(up)) >> 1);
        self.guess[5] = self.bound((i(left) + i(right)) >> 1);
        if ch > 0 {
            let c = self.sample(st.wrapping_sub(w));
            let cl = self.sample(st.wrapping_sub(w + f));
            let cu = self.sample(st.wrapping_sub(w + row));
            self.guess[6] = self.bound(i(left) + i(c) - i(cl));
            self.guess[7] = self.bound(i(up) + i(c) - i(cu));
        } else {
            let up2r = self.sample(st.wrapping_sub(2 * row).wrapping_add(f));
            self.guess[6] = self.bound(i(up) + i(right) - i(up2r));
            self.guess[7] = self.bound(2 * i(left) - i(left2) + ((i(up) - i(up2)) >> 1));
        }
    }

    fn adjust(w: &mut [i32], x: &[i32], e: i32, rate: i64) {
        let norm: i64 = 1 + x.iter().map(|&x| i64::from(x) * i64::from(x)).sum::<i64>();
        let g = ((i64::from(e) * rate) << 24) / norm;
        for (w, &x) in w.iter_mut().zip(x) {
            let v = i64::from(*w) + ((i64::from(x) * g) >> 24);
            *w = v.clamp(-262_144, 262_143) as i32;
        }
    }

    fn learn_sample(&mut self) {
        let st = self.pos.wrapping_sub(u32::from(self.n.width));
        let v = self.sample(st);
        let ch = self.channel as usize;
        if self.residual {
            let (_, long, middle) = self.differences(st);
            let (a, b, l) = (self.guess[3], self.guess[4], self.guess[7]);
            Self::adjust(
                &mut self.lms_a[ch],
                &long[..SHORT_LMS],
                v.wrapping_sub(a),
                32_768,
            );
            Self::adjust(&mut self.lms_b[ch], &middle, v.wrapping_sub(b), 32_768);
            Self::adjust(&mut self.lms_l[ch], &long, v.wrapping_sub(l), 16_384);
        }
        let best = self.guess[if self.residual { 6 } else { 2 }];
        let e = (i64::from(v) - i64::from(best)).abs();
        self.act = (self.act * 7 + (e << 8)) >> 3;
        self.activity = bits_of((self.act >> 8) as u32);
    }

    /// The residual of a sample, folded so that small is near zero.
    fn fold(&self, r: i64) -> u32 {
        let full = 1i64 << (8 * u32::from(self.n.width));
        let half = full >> 1;
        let r = if r < -half {
            r + full
        } else if r >= half {
            r - full
        } else {
            r
        };
        (((r << 1) ^ (r >> 63)) as u64 & (full as u64 - 1)) as u32
    }

    /// The bytes the machine codes for a sample's big endian bytes.
    fn to_residual(&self, sample: &[u8]) -> [u8; 4] {
        let w = u32::from(self.n.width);
        let top = 1u32 << (8 * w - 1);
        let mut v = sample.iter().fold(0u32, |v, &b| (v << 8) | u32::from(b));
        if self.n.signed {
            v ^= top;
        }
        let z = self.fold(i64::from(v) - i64::from(top) - i64::from(self.guess[6]));
        let mut out = [0u8; 4];
        for (i, o) in out.iter_mut().take(w as usize).enumerate() {
            *o = (z >> (8 * (w - 1 - i as u32))) as u8;
        }
        out
    }

    /// Replace the residual just read by the sample it stands for.
    fn restore_sample(&mut self) {
        let w = u32::from(self.n.width);
        let st = self.pos.wrapping_sub(w);
        let mut z = 0u32;
        for i in 0..w {
            z = (z << 8) | self.byte(st.wrapping_add(i));
        }
        let r = i64::from(z >> 1) ^ -i64::from(z & 1);
        let full = 1i64 << (8 * w);
        let half = full >> 1;
        let mut c = i64::from(self.guess[6]) + r;
        if c < -half {
            c += full;
        }
        if c >= half {
            c -= full;
        }
        let mut v = (c + half) as u32;
        if self.n.signed {
            v ^= 1u32 << (8 * w - 1);
        }
        for i in 0..w {
            let at = (st.wrapping_add(i) & self.mask) as usize;
            self.buf[at] = (v >> (8 * (w - 1 - i))) as u8;
        }
        let ch = self.channel as usize;
        self.z2[ch] = self.z1[ch];
        self.z1[ch] = z;
        self.zc[ch] = z;
    }

    /// What a residual guess expects of the next byte.
    fn residual_code(&self, target: u32, so_far: u32) -> u32 {
        let (w, j) = (u32::from(self.n.width), self.byte_of);
        let sh = 8 * (w - j);
        let top = if sh >= 32 { 0 } else { target >> sh };
        let low = 8 * (w - 1 - j);
        if j == 0 || top == so_far {
            let next = (target >> low) & 255;
            let more = if low >= 2 {
                (target >> (low - 2)) & 3
            } else {
                0
            };
            next | (more << 10)
        } else if top > so_far {
            1 << 8
        } else {
            255 | (2 << 8)
        }
    }

    /// What every guess expects of the next byte of the sample.
    fn codes(&mut self) {
        let (w, j) = (u32::from(self.n.width), self.byte_of);
        let top = 1u32 << (8 * w - 1);
        let half = i64::from(top);
        let sign = if self.n.signed { top } else { 0 };
        let mut so_far = 0u32;
        for i in 0..j {
            so_far = (so_far << 8) | self.byte(self.sample_at.wrapping_add(i));
        }
        let sh = 8 * (w - j);
        let (lo, hi) = if j == 0 {
            (-half, half - 1)
        } else {
            let lo = u64::from(so_far) << sh;
            let hi = lo | ((1u64 << sh) - 1);
            (
                i64::from(lo as u32 ^ sign) - half,
                i64::from(hi as u32 ^ sign) - half,
            )
        };
        let low = 8 * (w - 1 - j);
        for k in 0..GUESSES {
            let mut p = i64::from(self.guess[k]);
            let mut flag = 0;
            if p < lo {
                p = lo;
                flag = 1;
            } else if p > hi {
                p = hi;
                flag = 2;
            }
            let ts = (p + half) as u32 ^ sign;
            let next = (ts >> low) & 255;
            let more = if low >= 2 { (ts >> (low - 2)) & 3 } else { 0 };
            self.code[k] = next | (flag << 8) | (more << 10);
        }
    }

    // --- the nearest scene ---

    /// Which of the `n` bytes before `q` equal the last `n` bytes.
    fn near_hits(&self, q: u32, n: u32) -> u32 {
        let mut h = 0;
        for i in (1..=n).rev() {
            h = (h << 1) | u32::from(self.byte(q.wrapping_sub(i)) == self.back(i));
        }
        h
    }

    fn near_score(&self, q: u32) -> u32 {
        let h = self.near_hits(q, 32);
        h.count_ones() + (h & 255).count_ones()
    }

    fn near_step(&mut self, b: u32) {
        if !self.near.on {
            return;
        }
        let e = self.byte(self.near.at);
        if e != b {
            self.near.prior = self.near.last;
            self.near.last = b.wrapping_sub(e) & 255;
        }
        self.near.hits = (self.near.hits << 1) | u32::from(e == b);
        self.near.run = if e == b { self.near.run + 1 } else { 0 };
        self.near.at += 1;
        if self.pos - self.near.at >= self.mask {
            self.near.on = false;
            return;
        }
        if self.near.hits & 7 == 7 || self.pos <= 96 {
            return;
        }
        let from = self.near.at;
        let mut best = self.near_hits(from, 8).count_ones() + 2;
        let mut found = from;
        for d in 1..=32u32 {
            for q in [from + d, from.wrapping_sub(d)] {
                if q >= self.pos || q < 16 || self.pos - q >= self.mask {
                    continue;
                }
                if self.byte(q - 1) != b {
                    continue;
                }
                let c = self.near_hits(q, 8).count_ones();
                if c > best {
                    best = c;
                    found = q;
                }
            }
        }
        if found != from {
            self.near.at = found;
            self.near.hits = self.near_hits(found, 8);
            self.near.run = 0;
        }
    }

    fn near_search(&mut self) {
        if self.pos < 8 {
            return;
        }
        let k = (h2(self.c4, self.c8 & 0xFFFF) & self.match_mask) as usize;
        if !self.near.on || (self.near.hits & 0xFFFF).count_ones() < 13 {
            let mut best = if self.near.on {
                self.near_score(self.near.at) + 1
            } else {
                6
            };
            let mut found = 0;
            let mut q = self.near.head[k];
            for _ in 0..32 {
                if q <= 32 || self.pos - q >= self.mask {
                    break;
                }
                if !self.near.on || q != self.near.at {
                    let c = self.near_score(q);
                    if c > best {
                        best = c;
                        found = q;
                    }
                }
                let next = self.near.chain[(q & self.mask) as usize];
                if next >= q {
                    break;
                }
                q = next;
            }
            if found > 0 {
                self.near.on = true;
                self.near.at = found;
                self.near.hits = self.near_hits(found, 32);
                self.near.run = (!self.near.hits).trailing_zeros().min(32);
            }
        }
        self.near.chain[(self.pos & self.mask) as usize] = self.near.head[k];
        self.near.head[k] = self.pos;
    }

    // --- reading a byte ---

    fn find_match(&mut self, m: usize, h: u32) {
        let h = (h & self.match_mask) as usize;
        if self.m_len[m] == 0 {
            let cand = self.match_at[m][h];
            if cand > 0 && self.pos - cand < self.mask {
                let mut n = 0;
                while n < 64 && n < cand && self.byte(cand - 1 - n) == self.back(1 + n) {
                    n += 1;
                }
                if n >= MATCH_MIN[m] {
                    self.m_len[m] = n;
                    self.m_at[m] = cand;
                    self.m_hist[m] = 0xFFFF;
                }
            }
        }
        self.match_at[m][h] = self.pos;
    }

    fn read_page(&mut self, b: u32) {
        let pos = self.pos;
        let before = (self.c4 >> 8) & 255;
        let low = if (65..=90).contains(&b) { b + 32 } else { b };
        let letter = (97..=122).contains(&low) || b >= 128;
        let digit = (48..=57).contains(&b);
        let number = digit || (b == 46 && (48..=57).contains(&before));
        let p = &mut self.page;
        p.follows[p.token] = (p.follows[p.token] << 8) | b;
        if letter || number {
            if p.length == 0 {
                p.gap1 = p.gap0;
                p.gap0 = 0;
            }
            p.word[0] = h2(p.word[0].wrapping_add(0x2F0B_4C47), low);
            p.length += 1;
            p.letters1 = (p.letters1 << 8) | (p.letters0 >> 24);
            p.letters0 = (p.letters0 << 8) | low;
            p.token = (p.word[0] >> 16) as usize;
        } else {
            p.gap0 = h2(
                p.gap0.wrapping_add(0x0051_ED27),
                if b == 10 { 32 } else { b },
            );
            p.token = (p.gap0 >> 16) as usize;
            let blank = |b: u32| b == 32 || b == 10;
            if b == 63 || before == 33 || before == 46 {
                p.word = [p.word[0], p.word[0], 0, 0, 0];
            } else if b != before && !(blank(b) && blank(before)) {
                p.word = [p.word[0], p.word[0], p.word[1], p.word[2], p.word[3]];
            }
            if p.length > 0 {
                p.seen_at[(p.word[0] >> 16) as usize] = pos;
                if b == 58 || b == 61 {
                    p.key = p.word[0];
                }
                p.word[0] = 0;
                p.length = 0;
            }
        }
        let g = group(b);
        p.groups1 = (p.groups1 << 8) | (p.groups0 >> 24);
        p.groups0 = (p.groups0 << 8) | g;
        if !(matches!(g, 97 | 65 | 48) && g == p.folded[0] & 255) {
            p.folded[2] = (p.folded[2] << 8) | (p.folded[1] >> 24);
            p.folded[1] = (p.folded[1] << 8) | (p.folded[0] >> 24);
            p.folded[0] = (p.folded[0] << 8) | g;
        }
        p.nibbles = (p.nibbles << 4) | if b == 32 { 0 } else { b >> 4 };
        let v = sound(b);
        p.sounds = ((p.sounds << 3) | v) & 0x7FFF;
        if v != p.last_sound {
            p.sound_runs = ((p.sound_runs << 3) | v) & 0x7FFF;
            p.last_sound = v;
        }
        p.plain = if matches!(v, 1 | 2 | 4 | 5) {
            p.plain + 1
        } else {
            0
        };
        if matches!(b, 46 | 33 | 63 | 10) {
            p.marks = 0;
        } else if b == 58 {
            p.marks = 1;
        } else if b > 32 && b < 127 && !letter && !number {
            p.marks = p.marks.wrapping_add((b + 1).wrapping_mul(0x9E37_79B1));
        }
        let mut close = matches!(b, 41 | 93 | 125 | 62);
        let mut open = matches!(b, 40 | 91 | 123 | 60);
        let depth = p.open.len() - 1;
        if matches!(b, 34 | 39 | 96) {
            if depth > 0 && p.open[depth].kind == b {
                close = true;
            } else if !is_word(before) {
                open = true;
            }
        }
        if open {
            if depth + 1 > 60 {
                p.open.truncate(1);
            }
            p.open.push(Bracket {
                kind: b,
                at: pos,
                inside: 0,
            });
        } else if close && depth > 0 {
            let want = match b {
                41 => 40,
                93 => 91,
                125 => 123,
                62 => 60,
                q => q,
            };
            let least = depth.saturating_sub(4);
            let mut i = depth;
            while i > least && p.open[i].kind != want {
                i -= 1;
            }
            if i > least {
                p.closed = b;
                p.closed_inside = p.open[i].inside;
                p.closed_at = pos;
                p.open.truncate(i);
            }
        } else if depth > 0 {
            p.open[depth].inside = h2(p.open[depth].inside.wrapping_add(3), b);
        }
        let depth = p.open.len() - 1;
        if depth > 0 && matches!(p.open[depth].kind, 39 | 34 | 60) && pos - p.open[depth].at > 4096
        {
            p.open.truncate(depth);
        }
    }

    fn read_line(&mut self, b: u32) {
        if b == 10 {
            let last = (self.field as usize + 1).min(FIELDS);
            self.fields[last] = self.pos;
            self.above_count = self.field + 1;
            let n = self.above_count as usize;
            self.above_fields[..n].copy_from_slice(&self.fields[..n]);
            self.above_end = self.pos - 1;
            self.line3 = self.line2;
            self.line2 = self.line1;
            self.line1 = self.line;
            self.line = self.pos;
            self.first_word = 0;
            self.first_word_done = false;
            self.field = 0;
            self.fields[0] = self.pos;
            self.field_hash = 0;
            self.quoted = false;
            self.first = 0;
            self.indent = 0;
            self.indenting = true;
        } else {
            if self.pos - 1 == self.line {
                self.first = b;
            }
            if self.indenting {
                if b == 32 || b == 9 {
                    self.indent += 1;
                } else {
                    self.indenting = false;
                    self.first = b;
                }
            }
            if b == 34 {
                self.quoted = !self.quoted;
            }
            let sep = match self.geometry {
                Geometry::Line { sep } => u32::from(sep),
                _ => 0,
            };
            if sep != 0 && b == sep && !self.quoted {
                if (self.field as usize) < FIELDS - 1 {
                    self.field += 1;
                }
                self.fields[self.field as usize] = self.pos;
                self.field_hash = 0;
            } else {
                self.field_hash = h2(self.field_hash.wrapping_add(1), b);
            }
        }
        if is_word(b) || b == 45 || b == 46 {
            self.token = h2(self.token.wrapping_add(0x9E37), b);
        } else if self.token != 0 {
            self.token1 = self.token;
            self.token = 0;
        }
        if b == 58 || b == 61 {
            self.key = self.token1;
            self.value = 0;
        } else if matches!(b, 44 | 10 | 123 | 125 | 59) {
            self.value = 0;
        } else {
            self.value = h2(self.value.wrapping_add(1), b);
        }
        let low = if (65..=90).contains(&b) { b + 32 } else { b };
        let digit = (48..=57).contains(&b);
        if (97..=122).contains(&low) || b >= 128 || digit {
            let c = if digit { 48 } else { low };
            if self.norm_gap {
                self.norm1 = (self.norm1 << 8) | (self.norm0 >> 24);
                self.norm0 = (self.norm0 << 8) | 32;
                self.norm_gap = false;
            }
            self.norm1 = (self.norm1 << 8) | (self.norm0 >> 24);
            self.norm0 = (self.norm0 << 8) | c;
            self.signs = 0;
        } else {
            self.norm_gap = true;
            self.signs = h2(self.signs.wrapping_add(7), b);
        }
        if matches!(b, 40 | 91 | 123 | 60) {
            self.nest_depth += 1;
            self.nest[(self.nest_depth & 31) as usize] = b | (self.pos << 8);
        } else if matches!(b, 41 | 93 | 125 | 62) && self.nest_depth > 0 {
            self.nest_depth -= 1;
        }
        if is_word(b) {
            if self.word == 0 {
                self.word_first = low;
                self.word_len = 0;
            }
            self.word_len += 1;
            self.word = h2(self.word.wrapping_add(0x0100_0193), low);
        } else if self.word != 0 {
            if !self.first_word_done {
                self.first_word = self.word;
                self.first_word_done = true;
            }
            self.word2 = self.word1;
            self.word1 = self.word;
            self.word = 0;
        }
    }

    fn read_byte(&mut self, b: u32) {
        for i in 0..self.ctx.len() {
            let r = &mut self.last3[self.hist[i] as usize];
            *r = if *r >> 24 == 0 {
                b | (b << 8) | (b << 16) | (1 << 24)
            } else if *r & 255 == b {
                if *r >> 24 < 255 {
                    *r + (1 << 24)
                } else {
                    *r
                }
            } else {
                ((*r & 0xFFFF) << 8) | b | (1 << 24)
            };
        }
        for m in 0..MATCHES {
            if self.m_len[m] == 0 {
                continue;
            }
            if self.byte(self.m_at[m]) == b {
                self.m_len[m] = (self.m_len[m] + 1).min(65_535);
                self.m_hist[m] = (self.m_hist[m] << 1) | 1;
            } else {
                self.m_hist[m] <<= 1;
                self.m_len[m] = u32::from((self.m_hist[m] & 255).count_ones() >= 5);
            }
            self.m_at[m] += 1;
        }
        let one = (self.c4 & 255) as usize;
        let two = (h2(self.c4 & 0xFFFF, 3) & 0xFFFF) as usize;
        self.after1[one] = (self.after1[one] << 8) | b as u16;
        self.after2[two] = (self.after2[two] << 8) | b;
        self.buf[(self.pos & self.mask) as usize] = b as u8;
        self.pos += 1;
        self.c20 = (self.c20 << 8) | (self.c16 >> 24);
        self.c16 = (self.c16 << 8) | (self.c12 >> 24);
        self.c12 = (self.c12 << 8) | (self.c8 >> 24);
        self.c8 = (self.c8 << 8) | (self.c4 >> 24);
        self.c4 = (self.c4 << 8) | b;
        self.classes = (self.classes << 3) | class(b);
        self.read_line(b);
        match self.geometry {
            Geometry::Code => self.ins.step(b),
            Geometry::Number(_) => {}
            Geometry::Line { .. } | Geometry::Record { .. } => self.read_page(b),
        }
        if self.numbers() {
            let rel = self.pos - self.n.offset;
            let (w, c) = (u32::from(self.n.width), u32::from(self.n.channels));
            self.byte_of = rel % w;
            let channel = (rel / w) % c;
            if self.byte_of == 0 {
                if rel > 0 {
                    self.channel = (rel / w + c - 1) % c;
                    if self.residual {
                        self.restore_sample();
                    }
                    self.learn_sample();
                }
                self.channel = channel;
                self.sample_at = self.pos;
                self.guess_sample();
            }
            self.channel = channel;
        }
        if self.residual {
            self.m_len = [0; MATCHES];
        } else {
            if self.pos >= 5 {
                self.find_match(0, h2(self.c4, self.c8 & 255));
            }
            if self.pos >= 10 {
                self.find_match(1, h2(h2(self.c4, self.c8), self.c12 & 0xFFFF));
            }
            if self.pos >= 20 {
                let h = h2(h2(self.c4, self.c8), h2(self.c12, self.c16));
                self.find_match(2, h2(h, self.c20));
            }
        }
        if !matches!(self.geometry, Geometry::Number(_)) {
            self.near_step(b);
            self.near_search();
        }
        self.c0 = 1;
        self.bit = 0;
        self.set_contexts();
        self.find_slots();
    }
}

const fn modrm_one(o: u32) -> bool {
    (o < 0x40 && o & 7 < 4)
        || matches!(o, 0x62 | 0x63 | 0x69 | 0x6B | 0x80..=0x8F | 0xC0 | 0xC1 | 0xC4..=0xC7)
        || matches!(o, 0xD0..=0xD3 | 0xD8..=0xDF | 0xF6 | 0xF7 | 0xFE | 0xFF)
}

const fn immediate_one(o: u32, narrow: bool, rex: u32) -> u32 {
    let wide = if narrow { 2 } else { 4 };
    match o {
        0..=0x3F => match o & 7 {
            4 => 1,
            5 => wide,
            _ => 0,
        },
        0x68 | 0x69 | 0x81 | 0xA9 | 0xC7 => wide,
        0xB8..=0xBF => {
            if rex & 8 != 0 {
                8
            } else {
                wide
            }
        }
        0xE8 | 0xE9 => 4,
        0x70..=0x7F | 0xB0..=0xB7 | 0x6A | 0x6B | 0x80 | 0x82 | 0x83 | 0xA8 => 1,
        0xC0 | 0xC1 | 0xC6 | 0xCD | 0xEB | 0xE0..=0xE7 => 1,
        0xC2 | 0xCA => 2,
        0xC8 => 3,
        0xA0..=0xA3 => 8,
        _ => 0,
    }
}

const fn modrm_two(o: u32) -> bool {
    !matches!(
        o,
        0x80..=0x8F | 0x05 | 0x0B | 0x30..=0x37 | 0x77 | 0xA0..=0xA2 | 0xA8 | 0xA9 | 0xC8..=0xCF
    )
}

const fn immediate_two(o: u32) -> u32 {
    match o {
        0x80..=0x8F => 4,
        0x70..=0x73 | 0xA4 | 0xAC | 0xBA | 0xC2 | 0xC4..=0xC6 => 1,
        _ => 0,
    }
}

impl Instruction {
    fn end(&mut self) {
        self.h3 = self.h2;
        self.h2 = self.h1;
        self.h1 = self.key;
        self.stage = 0;
        self.prefix = 0;
        self.rex = 0;
        self.done = 0;
        self.map = 0;
        self.modrm = 0;
        self.sib = 0;
    }

    fn operands(&mut self) {
        if self.left > 0 {
            self.stage = 5;
        } else if self.immediate > 0 {
            self.stage = 6;
            self.left = self.immediate;
            self.immediate = 0;
        } else {
            self.end();
            return;
        }
        self.done = 0;
        self.value = 0;
    }

    /// Read one byte of code. Stages: 0 opcode, 1 after 0F, 2 after 0F38 or
    /// 0F3A, 3 modrm, 4 sib, 5 displacement, 6 immediate, 7 vex.
    fn step(&mut self, b: u32) {
        match self.stage {
            0 => {
                if matches!(b, 0x66 | 0xF2 | 0xF3 | 0x2E | 0x3E | 0x64 | 0x65 | 0xF0) {
                    self.prefix = b;
                } else if b & 0xF0 == 0x40 {
                    self.rex = b & 15;
                } else if b == 0x0F {
                    self.stage = 1;
                } else if b == 0xC5 || b == 0xC4 {
                    self.stage = 7;
                    self.left = if b == 0xC5 { 1 } else { 2 };
                } else {
                    let narrow = self.prefix == 0x66;
                    self.opcode = b;
                    self.key = b | if narrow { 0x0010_0000 } else { 0 };
                    self.immediate = immediate_one(b, narrow, self.rex);
                    if modrm_one(b) {
                        self.stage = 3;
                    } else {
                        self.left = 0;
                        self.operands();
                    }
                }
            }
            7 => {
                self.left -= 1;
                if self.left == 0 {
                    self.stage = 1;
                }
                self.prefix = b;
            }
            1 => {
                if b == 0x38 || b == 0x3A {
                    self.map = b;
                    self.stage = 2;
                    return;
                }
                self.opcode = b | 0x100;
                self.key = self.opcode | (self.prefix << 12);
                self.immediate = immediate_two(b);
                if modrm_two(b) {
                    self.stage = 3;
                } else {
                    self.left = 0;
                    self.operands();
                }
            }
            2 => {
                self.opcode = b | (self.map << 8);
                self.key = self.opcode;
                self.immediate = u32::from(self.map == 0x3A);
                self.stage = 3;
            }
            3 => {
                let (mode, rm) = (b >> 6, b & 7);
                self.modrm = b;
                self.key |= b << 24;
                if matches!(self.opcode, 0xF6 | 0xF7) && b & 0x38 < 0x10 {
                    self.immediate = if self.opcode == 0xF6 { 1 } else { 4 };
                }
                self.left = match mode {
                    1 => 1,
                    2 => 4,
                    0 if rm == 5 => 4,
                    _ => 0,
                };
                if mode != 3 && rm == 4 {
                    self.stage = 4;
                } else {
                    self.operands();
                }
            }
            4 => {
                self.sib = b;
                if self.modrm >> 6 == 0 && b & 7 == 5 {
                    self.left = 4;
                }
                self.operands();
            }
            stage => {
                self.done += 1;
                self.value = (self.value << 8) | b;
                self.left -= 1;
                if self.left == 0 {
                    self.last[(h2(self.key, stage) & 4095) as usize] = self.value;
                    if stage == 5 {
                        self.operands();
                    } else {
                        self.end();
                    }
                }
            }
        }
    }
}

impl Machine {
    // --- contexts ---

    fn set_contexts(&mut self) {
        let mut c = std::mem::take(&mut self.ctx);
        c.clear();
        if self.numbers() {
            if self.residual {
                self.signal_contexts(&mut c);
            } else {
                self.pixel_contexts(&mut c);
            }
        } else {
            self.common_contexts(&mut c);
            match self.geometry {
                Geometry::Code => self.code_contexts(&mut c),
                Geometry::Record { step, band } => self.record_contexts(&mut c, step, band),
                Geometry::Line { sep } => {
                    self.line_contexts(&mut c, sep);
                    self.page_contexts(&mut c);
                    if self.quick {
                        let mut kept = QUICK_CONTEXTS.iter();
                        c.retain(|_| kept.next().is_some_and(|&k| k));
                    }
                }
                Geometry::Number(_) => {
                    self.line_contexts(&mut c, 0);
                    self.page_contexts(&mut c);
                }
            }
        }
        self.ctx = c;
    }

    fn signal_contexts(&mut self, c: &mut Vec<u32>) {
        let (j, ch) = (self.byte_of, self.channel as usize);
        let place = j | (self.channel << 4);
        let mut so_far = 0u32;
        for i in 0..j {
            so_far = (so_far << 8) | self.byte(self.sample_at.wrapping_add(i));
        }
        for (q, k) in [3usize, 4, 7, 1, 0, 5].into_iter().enumerate() {
            let r = self.fold(i64::from(self.guess[k]) - i64::from(self.guess[6]));
            self.code[q] = self.residual_code(r, so_far);
        }
        let (q1, q2) = (bits_of(self.z1[ch]), bits_of(self.z2[ch]));
        let other = if ch > 0 { bits_of(self.zc[ch - 1]) } else { 0 };
        let cj = if j > 0 { self.c4 & 255 } else { 0 };
        let a = self.activity;
        let k = self.code;
        let mut add = |tag: u32, v: u32| c.push(h2(h2(tag, place), v));
        add(300, a);
        add(301, q1 | (q2 << 4));
        add(302, a | (q1 << 4));
        for (q, &code) in k.iter().take(6).enumerate() {
            add(303 + q as u32, code);
        }
        add(309, a | (cj << 4));
        add(310, q1 | (cj << 4));
        add(311, k[0] | (k[2] << 12));
        add(312, other | (a << 4) | (cj << 8));
        add(313, self.c4 & 0xFFFF);
        add(314, a | (q1 << 4) | (q2 << 8) | (cj << 12));
        add(315, (k[0] & 0x3FF) | (a << 10) | (q1 << 14));
    }

    fn pixel_contexts(&mut self, c: &mut Vec<u32>) {
        self.codes();
        let ch = self.channel;
        let place = self.byte_of | (ch << 4);
        let (k, a, one) = (self.code, self.activity, self.c4 & 255);
        let mut add = |tag: u32, v: u32| c.push(h2(h2(tag, place), v));
        for (q, &code) in k.iter().enumerate() {
            add(200 + q as u32, code);
        }
        add(210, k[2] | (a << 12));
        add(211, k[1] | (k[3] << 12));
        add(212, k[0] | (k[2] << 12));
        add(213, k[3] | (k[4] << 12));
        add(214, k[5] | (k[2] << 12));
        add(
            215,
            (k[2] & 0x3FF) | ((k[1] & 0x3FF) << 10) | ((k[0] & 0x3FF) << 20),
        );
        add(216, one | (a << 8));
        add(217, self.c4 & 0xFFFF);
        add(218, k[6] | (k[7] << 12));
        add(219, (k[2] & 0x3FF) | (a << 10) | ((k[5] & 0x3FF) << 14));
        c.push(h2(3, self.c4 & 0x00FF_FFFF));
        c.push(h2(4, self.c4));
        c.push(h2(7, h2(self.c4, self.c8)));
        if self.n.width != 1 {
            return;
        }
        let (f, s) = (self.frame, self.n.row);
        let (w, n, nw) = (self.back(f), self.back(s), self.back(s + f));
        let ne = self.back(s.wrapping_sub(f));
        let (ww, nn) = (self.back(2 * f), self.back(2 * s));
        let i = |v: u32| v as i32;
        let plane = i(w) + i(n) - i(nw);
        let (pa, pb, pc) = (
            (plane - i(w)).abs(),
            (plane - i(n)).abs(),
            (plane - i(nw)).abs(),
        );
        let paeth = if pa <= pb && pa <= pc {
            w
        } else if pb <= pc {
            n
        } else {
            nw
        };
        let (cp, cpw, cpn) = if ch > 0 {
            (self.back(1), self.back(1 + f), self.back(1 + s))
        } else {
            (0, 0, 0)
        };
        let cw = clamp255(i(w) + i(cp) - i(cpw));
        let cn = clamp255(i(n) + i(cp) - i(cpn));
        let plane = clamp255(plane);
        let mut add = |tag: u32, v: u32| c.push(h2(h2(tag, ch), v));
        add(101, (w >> 2) | ((n >> 2) << 8));
        add(103, n | (ne << 8));
        add(104, w | (ww << 8));
        add(105, n | (nn << 8));
        add(106, paeth | (plane << 8));
        add(107, (n >> 3) | ((nw >> 3) << 8) | ((ne >> 3) << 16));
        add(
            108,
            (w >> 4) | ((n >> 4) << 4) | ((ne >> 4) << 8) | ((nw >> 4) << 12),
        );
        add(109, cw | (cn << 8));
        add(110, cp | (w << 8));
        add(111, clamp255((i(w) + i(ne)) / 2) | (plane << 8));
        add(112, w | (n << 8) | (cp << 16));
        add(113, cw | (cp << 8));
    }

    fn common_contexts(&self, c: &mut Vec<u32>) {
        let (c4, c8) = (self.c4, self.c8);
        let one = c4 & 255;
        let o8 = h2(c4, c8);
        let o16 = h2(o8, h2(self.c12, self.c16));
        c.push(h2(1, one));
        c.push(h2(2, c4 & 0xFFFF));
        c.push(h2(3, c4 & 0x00FF_FFFF));
        c.push(h2(4, c4));
        c.push(h2(h2(5, c4), c8 & 0xFF));
        c.push(h2(h2(6, c4), c8 & 0xFFFF));
        c.push(h2(h2(8, o8), self.c12));
        c.push(h2(h2(9, o16), self.c20));
        c.push(h2(10, (c4 >> 8) & 0xFFFF));
        c.push(h2(11, c4 & 0xFFFF_0000));
        c.push(h2(12, c4 & 0x00FF_00FF));
        c.push(h2(13, c4 & 0xFF00_FF00));
        c.push(h2(14, c4 & 0xFF00_00FF));
        c.push(h2(15, c4 & 0xFFFF_FF00));
        let after = self.after2[(h2(c4 & 0xFFFF, 3) & 0xFFFF) as usize];
        c.push(h2(h2(16, u32::from(self.after1[one as usize])), one));
        c.push(h2(h2(17, after & 0xFFFF), c4 & 0xFFFF));
        c.push(h2(18, self.classes & 0x00FF_FFFF));
        c.push(h2(h2(19, self.classes & 0x7FFF), one));
        c.push(h2(h2(36, after & 0xFF), c4 & 0x00FF_FFFF));
        c.push(h2(h2(37, after & 0x00FF_FFFF), 0));
        if matches!(self.geometry, Geometry::Number(_)) {
            return;
        }
        let e = if self.near.on {
            self.byte(self.near.at)
        } else {
            256
        };
        let h = self.near.hits;
        c.push(h2(h2(140, e), h & 255));
        c.push(h2(h2(141, e | (one << 9)), h & 7));
        c.push(h2(h2(142, e), h2(self.word, h & 1)));
        c.push(h2(h2(143, e), self.near.last | ((h & 15) << 8)));
    }

    fn code_contexts(&self, c: &mut Vec<u32>) {
        let i = &self.ins;
        let (c4, one) = (self.c4, self.c4 & 255);
        let st = i.stage | (i.done << 3) | (i.left << 6);
        let op = if i.stage > 0 { i.key } else { 0 };
        let full = st | (i.rex << 12) | (i.prefix << 16);
        let mut add = |tag: u32, a: u32, b: u32| c.push(h2(h2(tag, a), b));
        add(120, full, op);
        add(121, full, h2(op, i.h1));
        add(122, full, h2(op, h2(i.h1, i.h2)));
        add(123, full, h2(op, h2(i.h1, h2(i.h2, i.h3))));
        add(124, st, h2(op & 0x00FF_FFFF, one));
        add(125, st, h2(op, i.value));
        add(126, st, h2(i.h1 & 0xFFF, i.h2 & 0xFFF));
        let three = h2(i.h1 & 0xFFF, h2(i.h2 & 0xFFF, h2(i.h3 & 0xFFF, op)));
        add(127, st, three);
        let last = i.last[(h2(i.key, i.stage) & 4095) as usize];
        add(128, st, h2(last, i.value));
        add(129, st, h2(i.sib, i.modrm));
        add(130, st, h2(op, c4 & 0xFFFF));
        add(131, st, h2(i.h1, one));
        add(132, st, i.rex | (i.prefix << 4));
        add(133, c4 & 0xF8F8_F8F8, self.c8 & 0xF8F8);
        add(134, self.back(4) | (self.back(8) << 8), self.pos & 3);
        add(135, one | (self.back(4) << 8), 0);
        add(136, i.value, i.stage | (i.done << 3));
    }

    fn record_contexts(&self, c: &mut Vec<u32>, s: u32, band: u32) {
        let (c4, one) = (self.c4, self.c4 & 255);
        let lane = self.pos % s;
        let up = self.back(s);
        let up2 = self.back(2 * s);
        let upl = self.back(s + 1);
        let upr = if s > 1 { self.back(s - 1) } else { 0 };
        let b = if band > 0 { band } else { s };
        let bl = self.pos % b;
        let i = |v: u32| v as i32;
        c.push(h2(20, up | (lane << 8)));
        let mut add = |tag: u32, a: u32, b: u32| c.push(h2(h2(tag, a), b));
        add(21, up | (one << 8), lane);
        add(22, up | (up2 << 8), lane);
        add(23, up | (upr << 8), lane);
        add(24, up | (upl << 8) | (one << 16), lane);
        add(25, clamp255(i(one) + i(up) - i(upl)), lane);
        add(26, clamp255(2 * i(up) - i(up2)), lane);
        c.push(h2(27, lane));
        let mut add = |tag: u32, a: u32, b: u32| c.push(h2(h2(tag, a), b));
        add(28, c4 & 0xFFFF, lane);
        add(29, up | (self.back(s + 2) << 8) | (upl << 16), bl);
        add(30, c4 & 0x00FF_FFFF, bl);
        add(31, up | (up2 << 8) | (self.back(3 * s) << 16), lane);
        add(32, one.wrapping_sub(upl) & 255, up);
        add(33, self.back(b) | (self.back(2 * b) << 8), bl);
        add(34, self.back(b) | (one << 8), bl);
        add(35, up, c4 & 0xFFFF);
        add(38, one, lane);
        add(39, self.word, 0);
        add(40, self.word, self.word1);
        add(41, c4 & 0xF0F0_F0F0, 0);
        add(44, one | (self.back(4) << 8), self.pos & 3);
        add(45, up | (up2 << 8), h2(one, upl));
    }

    fn line_contexts(&self, c: &mut Vec<u32>, sep: u8) {
        let (c4, one) = (self.c4, self.c4 & 255);
        let place = self.pos - self.line;
        let col = place.min(255);
        let above_len = self.line.wrapping_sub(self.line1);
        let (mut above, mut above_right, mut above2, mut above3) = (0, 0, 0, 0);
        if self.line1 + place < self.line {
            above = self.byte(self.line1 + place);
            if self.line1 + place + 1 < self.line {
                above_right = self.byte(self.line1 + place + 1);
            }
        }
        if self.line2 + place < self.line1 {
            above2 = self.byte(self.line2 + place) + 256;
        }
        if self.line3 + place < self.line2 {
            above3 = self.byte(self.line3 + place) + 256;
        }
        let (mut fa, mut fan, mut fv) = (0, 0, 0);
        let f = self.field as usize;
        if sep != 0 && self.field < self.above_count {
            let at = self.above_fields[f]
                .wrapping_add(self.pos)
                .wrapping_sub(self.fields[f]);
            let end = if self.field + 1 < self.above_count {
                self.above_fields[f + 1]
            } else {
                self.above_end
            };
            if at < end {
                fa = self.byte(at);
                fv = 1;
                if at + 1 < end {
                    fan = self.byte(at + 1);
                }
            }
        }
        let w = self.word;
        c.push(h2(20, w));
        let mut add = |tag: u32, a: u32, b: u32| c.push(h2(h2(tag, a), b));
        add(21, w, self.word1);
        add(22, w, h2(self.word1, self.word2));
        add(23, w, self.word2);
        add(24, above | (one << 8), col);
        c.push(h2(25, above | (above_right << 8) | (one << 16)));
        c.push(h2(26, self.word_first | (self.word_len.min(255) << 8)));
        let mut add = |tag: u32, a: u32, b: u32| c.push(h2(h2(tag, a), b));
        add(
            27,
            self.first | (self.indent.min(255) << 8),
            self.classes & 0x1FF,
        );
        add(28, self.field | (fa << 8) | (fv << 16), one);
        add(29, self.field, self.field_hash);
        add(30, fa | (fan << 8) | (fv << 16), self.field);
        add(31, self.key, self.value);
        add(32, self.key, c4 & 0xFFFF);
        add(33, self.word1, c4 & 0xFFFF);
        add(34, w, self.first | (self.field << 8));
        add(35, self.key, w);
        let nest = if self.nest_depth > 0 {
            self.nest[(self.nest_depth & 31) as usize]
        } else {
            0
        };
        let since = self.pos.wrapping_sub(nest >> 8).min(8);
        add(40, self.norm0, self.norm1 & 255);
        add(41, self.norm0, self.norm1);
        add(44, above | (above2 << 8), self.classes & 0x3F);
        add(45, above | (above2 << 8) | (above3 << 17), 0);
        add(46, col, one);
        add(47, col, above_len);
        add(49, self.first_word, w);
        add(50, nest & 255, h2(one, since));
        add(53, self.signs, h2(self.word1, self.word2));
        add(55, self.classes & 0x3FFF_FFFF, 0);
        add(56, self.classes & 0xFFF, c4 & 0xFFFF);
    }

    fn page_contexts(&self, c: &mut Vec<u32>) {
        let p = &self.page;
        let (c4, one) = (self.c4, self.c4 & 255);
        let [w0, w1, _, w3, _] = p.word;
        let seen = p.seen_at[(w0 >> 16) as usize];
        let known = w0 != 0 && seen != 0;
        let age = if known {
            (32 - (self.pos - seen).leading_zeros()).min(20)
        } else {
            0
        };
        let follow = p.follows[p.token];
        let length = p.length.min(6) | if known { 8 } else { 0 };
        let depth = p.open.len() - 1;
        let top = if depth > 0 {
            p.open[depth]
        } else {
            Bracket::default()
        };
        let inside = if depth > 0 {
            (self.pos - top.at).min(31)
        } else {
            0
        };
        let deep = depth.min(15) as u32;
        let since = self.pos.wrapping_sub(p.closed_at).min(3);
        let tail = if since == 0 {
            0
        } else {
            c4 & (u32::MAX >> (32 - 8 * since))
        };
        let mut add = |tag: u32, a: u32, b: u32| c.push(h2(h2(tag, a), b));
        add(70, p.letters0, p.letters1 & 255);
        add(71, p.gap0, p.key);
        add(72, w0, h2(one, p.key));
        add(73, w0, age);
        add(74, w1, h2(p.gap0, w0));
        add(78, w0, h2(one, w3));
        add(85, p.groups0, h2(p.groups1, c4 & 0xFFFF));
        add(86, p.folded[0], 0);
        add(87, p.folded[0], p.folded[1] & 0xFFFF);
        add(88, p.folded[0], h2(p.folded[1], p.folded[2]));
        add(89, p.folded[0], h2(p.folded[1] & 0x00FF_FFFF, c4 & 0xFFFF));
        add(91, p.nibbles & 0xFFF, 0);
        add(92, p.nibbles, 0);
        add(93, length, follow & 0xFFFF);
        add(94, length, (follow & 0xFF) | (one << 8));
        add(96, follow & 0xFF, h2(p.groups0, p.groups1));
        add(97, follow & 0xFFFF, p.groups0);
        add(98, top.kind, h2(inside, one));
        add(99, top.kind | (deep << 8), h2(self.indent, one));
        add(102, p.closed, h2(p.closed_inside, since | (tail << 2)));
        add(104, p.sound_runs, top.kind);
        add(105, p.marks, top.kind);
        add(106, top.kind, h2(w0, p.plain.min(15)));
        add(107, length, p.sounds & 0xFFF);
        let after = self.after2[(h2(c4 & 0xFFFF, 3) & 0xFFFF) as usize];
        add(110, after, 0);
    }

    // --- one bit ---

    fn node(&self) -> usize {
        let bit = self.bit;
        let node = if bit < 4 {
            self.c0
        } else {
            (self.c0 & ((1 << (bit - 4)) - 1)) | (1 << (bit - 4))
        };
        node as usize
    }

    /// The probability, in 1/65536, that the next bit is one.
    fn predict(&mut self) -> i32 {
        let node = self.node();
        let (bit, c0) = (self.bit, self.c0);
        let (left, next) = (8 - bit, 7 - bit);
        let mut seen = 0usize;
        let contexts = self.ctx.len();
        {
            let t = &self.t;
            for i in 0..contexts {
                let state = self.slots[self.slot[i] as usize][node];
                let r = self.last3[self.hist[i] as usize];
                let [n0, n1] = t.seen[state as usize];
                let at = (i * 256) as u32 + u32::from(state);
                self.si[i] = at;
                let mut x = [0i32; PER_CONTEXT];
                if state > 0 {
                    let st = t.odds(self.state_p[at as usize]);
                    x[0] = if n0 + n1 < 2 { st >> 1 } else { st };
                    x[1] = if n0 == 0 || n1 == 0 { st } else { 0 };
                    if (2..9).contains(&i) {
                        seen += 1;
                    }
                }
                let (mut ri, mut bi) = (0, 0);
                if r >> 24 > 0 {
                    let (b1, b2, b3) = (r & 255, (r >> 8) & 255, (r >> 16) & 255);
                    let m1 = (b1 + 256) >> left == c0;
                    let m2 = (b2 + 256) >> left == c0;
                    let differ = u32::from(b1 != b2);
                    let row = i as u32 * 32;
                    if m1 {
                        ri = 1 + ((row + run_class(r >> 24)) * 2 + differ) * 2 + ((b1 >> next) & 1);
                    } else if m2 {
                        ri = 1
                            + (row + 16 + u32::from(bit > 3)) * 4
                            + u32::from(b2 != b3) * 2
                            + ((b2 >> next) & 1);
                    }
                    if ri > 0 {
                        x[2] = t.odds(self.run_p[ri as usize]) >> differ;
                    }
                    let ways = ((b1 >> next) & 1)
                        | (((b2 >> next) & 1) << 1)
                        | (((b3 >> next) & 1) << 2)
                        | (u32::from(m1) << 3)
                        | (u32::from(m2) << 4);
                    let (n0, n1) = (u32::from(n0), u32::from(n1));
                    let kind = if state == 0 {
                        0
                    } else if n0 == 0 {
                        1 + n1.min(3)
                    } else if n1 == 0 {
                        5 + n0.min(3)
                    } else if n0 > n1 * 2 {
                        9
                    } else if n1 > n0 * 2 {
                        10
                    } else {
                        11
                    };
                    bi = 1 + (i as u32 * 12 + kind) * 32 + ways;
                    x[3] = t.odds(self.byte_p[bi as usize]) >> 1;
                }
                self.ri[i] = ri;
                self.bi[i] = bi;
                self.x[i * PER_CONTEXT..(i + 1) * PER_CONTEXT].copy_from_slice(&x);
            }
        }
        let (one, two) = (self.c4 & 255, (self.c4 >> 8) & 255);
        let mut k = contexts * PER_CONTEXT;
        self.x[k] = self.t.odds(self.order0[c0 as usize]);
        let v = self.order1[(c0 | (one << 8)) as usize];
        self.x[k + 1] = self.t.odds(v);
        self.x[k + 2] = ((v >> 16) as i32 - 32_768) >> 5;
        k += 3;
        let (mut expected, mut best) = (0u32, 0u32);
        for m in (0..MATCHES).rev() {
            let len = self.m_len[m];
            let (mut e, mut lb) = (0, 0);
            if len > 0 {
                let pb = self.byte(self.m_at[m]) + 256;
                if pb >> left == c0 {
                    e = (pb >> next) & 1;
                    lb = match len {
                        0..=15 => ((len + 1) >> 1).max(1),
                        16..=31 => 8 + ((len - 16) >> 3),
                        32..=63 => 10,
                        64..=127 => 11,
                        128..=255 => 12,
                        256..=511 => 13,
                        512..=2047 => 14,
                        _ => 15,
                    };
                    if expected == 0 {
                        expected = pb;
                        best = lb;
                    }
                }
            }
            let held = match (self.m_hist[m] & 0xFFFF).count_ones() {
                16.. => 3,
                13..=15 => 2,
                9..=12 => 1,
                _ => 0,
            };
            if lb > 0 {
                let at = (((m as u32 * 16 + lb) * 4 + held) * 2 + e) as usize;
                self.m_slot[m] = at;
                self.x[k] = self.t.odds(self.match_p[at]);
                let w = lb as i32 * 32;
                self.x[k + 1] = if e == 1 { w } else { -w };
            } else {
                self.m_slot[m] = 0;
                self.x[k] = 0;
                self.x[k + 1] = 0;
            }
            k += 2;
        }
        self.near.byte = 0;
        self.near.slot = 0;
        self.x[k] = 0;
        self.x[k + 1] = 0;
        if self.near.on {
            let pb = self.byte(self.near.at) + 256;
            if pb >> left == c0 {
                let e = (pb >> next) & 1;
                let h = self.near.hits;
                let held = (h & 0xFFFF).count_ones();
                let at = 4096 + ((h & 7) | (held << 3) | (self.near.run.min(15) << 8)) * 2 + e;
                self.near.byte = pb;
                self.near.slot = at as usize;
                self.x[k] = self.t.odds(self.match_p[at as usize]);
                let w = held as i32 * 32;
                self.x[k + 1] = if e == 1 { w } else { -w };
            }
        }
        k += 2;
        self.x[k] = 256;
        k += 1;
        while !k.is_multiple_of(8) {
            self.x[k] = 0;
            k += 1;
        }
        self.inputs = k;
        self.choose_sets(one, two, expected);
        let n = self.sets;
        for j in 0..n {
            let at = self.set[j] * ROW;
            let st = limit(dot(&self.w1[at..at + k], &self.x[..k]));
            self.s1[j] = st;
            self.p1[j] = self.t.squash(st);
        }
        self.s1[n] = 256;
        self.fsel = [
            bit as usize,
            (8 + best * 8 + bit) as usize,
            (136 + c0) as usize,
            (392 + one) as usize,
        ];
        let mut sum = 0i64;
        for f in 0..FINALS {
            let at = self.fsel[f] * (SETS + 1);
            let s: i64 = self.w2[at..=at + n]
                .iter()
                .zip(&self.s1[..=n])
                .map(|(&w, &s)| i64::from(w) * i64::from(s))
                .sum();
            let d = limit(s);
            self.fp[f] = self.t.squash(d);
            sum += i64::from(d);
        }
        let st = (sum / FINALS as i64) as i32;
        let pm = self.t.squash(st);
        let numbers = self.numbers();
        let second = if numbers { self.code[2] & 255 } else { one };
        let third = if expected > 0 {
            65_536 + (c0 | ((expected & 255) << 8))
        } else {
            c0 | ((seen as u32) << 8)
        };
        let fourth = ((h2(self.c4 & 0xFFFF, 77) & 1023) << 8) | c0;
        let rows = [c0, c0 | (second << 8), third, fourth];
        let s = st + 3072;
        let (lo, w) = ((s >> 7) as usize, s & 127);
        let mut pa = [0i32; 4];
        for q in 0..4 {
            let row = rows[q] as usize * 49;
            let r = &self.fix[q][row..row + 49];
            self.fix_at[q] = row + lo + (w >> 6) as usize;
            let p = (i32::from(r[lo]) * (128 - w) + i32::from(r[lo + 1]) * w) >> 7;
            pa[q] = p.clamp(1, 65_535);
        }
        let p = (2 * pm + pa[0] + 2 * pa[1] + 2 * pa[2] + pa[3] + 4) >> 3;
        p.clamp(1, 65_535)
    }

    /// Pick the weight rows of the first layer.
    fn choose_sets(&mut self, one: u32, two: u32, expected: u32) {
        let (bit, c0) = (self.bit, self.c0);
        let mut n = 0usize;
        let mut from = 0u32;
        let mut set = self.set;
        let mut put = |v: u32, size: u32| {
            if let Some(slot) = set.get_mut(n) {
                *slot = (from + v) as usize;
            }
            from += size;
            n += 1;
        };
        put(c0, 256);
        if self.numbers() {
            let (j, ch, a) = (self.byte_of & 3, self.channel & 3, self.activity);
            let k = self.code;
            put(j * 64 + ch * 16 + a, 256);
            if self.residual {
                let c = self.channel as usize;
                let (q1, q2) = (bits_of(self.z1[c]), bits_of(self.z2[c]));
                put(q1 + 16 * (q2 >> 1) + (j & 1) * 128, 256);
            } else {
                let flag = |q: usize| (k[q] >> 8) & 3;
                let flags = flag(0) + 3 * flag(1) + 9 * flag(2) + 27 * flag(3);
                put(flags + j.min(2) * 81, 256);
            }
            put(a * 8 + bit + j * 128, 512);
            put((k[if self.residual { 0 } else { 2 }] & 255) + j * 256, 1024);
            put(((k[3] & 255) >> 3) * 8 + bit + 256 * ch, 1024);
        } else {
            let near = if self.near.byte > 0 {
                1 + (self.near.hits & 255)
            } else {
                0
            };
            put(near * 8 + bit, 2056);
            put(one, 256);
            put(two, 256);
            put(class(one) * 64 + class(two) * 8 + bit, 512);
            put(expected, 512);
            put(c0 | (one >> 5 << 8), 2048);
            put(self.classes & 0x1FF, 512);
            match self.geometry {
                Geometry::Code => {
                    let i = &self.ins;
                    put((i.stage | (i.done << 3)) * 8 + bit, 512);
                    if i.stage > 0 {
                        put(i.opcode & 0x1FF, 1024);
                        put((i.modrm >> 3) * 8 + (i.done & 7), 256);
                    } else {
                        put(0x200 + (i.h1 & 0x1FF), 1024);
                        put(i.done & 7, 256);
                    }
                }
                Geometry::Record { step, .. } => {
                    put((self.pos % step).min(255) * 8 + bit, 2048);
                }
                _ => {
                    let col = (self.pos - self.line).min(31);
                    put(col * 8 + bit + (self.field.min(3) << 8), 1024);
                    let word = if self.word != 0 { 128 } else { 0 };
                    put(self.word_len.min(15) * 8 + bit + word, 256);
                    put(self.key & 255, 256);
                    put(self.field * 8 + bit, 512);
                }
            }
        }
        self.set = set;
        self.sets = n;
        if self.quick {
            for (j, &from) in QUICK_SETS.iter().enumerate() {
                self.set[j] = set[from];
            }
            self.sets = QUICK_SETS.len();
        }
    }

    fn update(&mut self, y: u32) {
        let node = self.node();
        self.bits += 1;
        let rate = (128 + (1072u64 << 16) / (65_536 + self.bits)) as i32;
        let table = &self.t.rate;
        for i in 0..self.ctx.len() {
            let state = &mut self.slots[self.slot[i] as usize][node];
            if *state > 0 {
                learn(&mut self.state_p[self.si[i] as usize], y, 1023, table);
            }
            *state = self.t.next[*state as usize][y as usize];
            if self.ri[i] > 0 {
                learn(&mut self.run_p[self.ri[i] as usize], y, 1023, table);
            }
            if self.bi[i] > 0 {
                learn(&mut self.byte_p[self.bi[i] as usize], y, 1023, table);
            }
        }
        learn(&mut self.order0[self.c0 as usize], y, 1023, table);
        let at = (self.c0 | ((self.c4 & 255) << 8)) as usize;
        learn(&mut self.order1[at], y, 255, table);
        for m in 0..MATCHES {
            if self.m_slot[m] > 0 {
                learn(&mut self.match_p[self.m_slot[m]], y, 1023, table);
            }
        }
        if self.near.slot > 0 {
            learn(&mut self.match_p[self.near.slot], y, 1023, table);
        }
        let goal = if y == 1 { 65_536 } else { 0 };
        let k = self.inputs;
        for j in 0..self.sets {
            let e = goal - self.p1[j];
            if e != 0 {
                let at = self.set[j] * ROW;
                train(&mut self.w1[at..at + k], &self.x[..k], (e * rate) >> 12);
            }
        }
        let n = self.sets;
        for f in 0..FINALS {
            let e = i64::from((goal - self.fp[f]) * 3);
            let at = self.fsel[f] * (SETS + 1);
            for (w, &s) in self.w2[at..=at + n].iter_mut().zip(&self.s1[..=n]) {
                let v = i64::from(*w) + ((i64::from(s) * e) >> 18);
                *w = v.clamp(-524_288, 524_287) as i32;
            }
        }
        let goal = if y == 1 { 65_535 } else { 0 };
        for q in 0..4 {
            let v = &mut self.fix[q][self.fix_at[q]];
            *v = (i32::from(*v) + ((goal - i32::from(*v)) >> 6)) as u16;
        }
        self.c0 = (self.c0 << 1) | y;
        self.bit += 1;
        if self.bit == 8 {
            self.read_byte(self.c0 & 255);
        } else if self.bit == 4 {
            self.find_slots();
        }
    }

    /// Read bytes the other side already has: a reference.
    fn read_known(&mut self, known: &[u8]) {
        for &b in known {
            for i in (0..8).rev() {
                self.predict();
                self.update(u32::from(b >> i) & 1);
            }
        }
    }
}

// --- the coder ----------------------------------------------------------

/// A content as differences.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Difference {
    /// The bytes of every scene's difference, one scene after another.
    pub bytes: Vec<u8>,
    /// Where each scene's difference ends in `bytes`.
    pub ends: Vec<usize>,
}

/// One scene, just handled.
#[derive(Debug, Clone, Copy)]
pub struct Scene<'a> {
    /// Its place, from 0.
    pub index: usize,
    /// Its bytes, in the order the machine read them.
    pub content: &'a [u8],
    /// What is stored of it.
    pub difference: &'a [u8],
    /// A one at every bit the machine did not expect.
    pub missed: &'a [u8],
}

/// Watches the machine read a content.
pub trait Watch {
    /// A scene is done.
    fn scene(&mut self, scene: Scene<'_>);
}

/// Watches nothing.
#[derive(Debug, Clone, Copy, Default)]
pub struct Blind;

impl Watch for Blind {
    fn scene(&mut self, _: Scene<'_>) {}
}

/// Turn each whole sample after the offset around: little endian content is
/// read from its most telling byte.
fn turn_samples(content: &mut [u8], n: Number) {
    if n.swap && n.width > 1 {
        let from = (n.offset as usize).min(content.len());
        for sample in content[from..].chunks_exact_mut(usize::from(n.width)) {
            sample.reverse();
        }
    }
}

fn start(level: u8, geometry: Geometry, references: &[&[u8]]) -> Result<Machine, MachineError> {
    if matches!(geometry, Geometry::Number(_)) && references.iter().any(|r| !r.is_empty()) {
        return Err(MachineError::References);
    }
    let mut m = Machine::new(level, geometry)?;
    for r in references {
        m.read_known(r);
    }
    Ok(m)
}

#[inline]
fn split(x1: u32, x2: u32, p: i32) -> u32 {
    x1 + ((u64::from(x2 - x1) * u64::from(p as u32)) >> 16) as u32
}

/// Write `content` as differences.
///
/// # Errors
///
/// [`MachineError`] for a level, a geometry or references the machine
/// refuses.
pub fn encode(
    content: &[u8],
    level: u8,
    geometry: Geometry,
    references: &[&[u8]],
    watch: &mut dyn Watch,
) -> Result<Difference, MachineError> {
    let mut m = start(level, geometry, references)?;
    let base = m.pos as usize;
    let mut turned;
    let content = match geometry {
        Geometry::Number(n) if n.swap => {
            turned = content.to_vec();
            turn_samples(&mut turned, n);
            turned.as_slice()
        }
        _ => content,
    };
    let (mut x1, mut x2) = (0u32, u32::MAX);
    let mut bytes = Vec::with_capacity(content.len() / 3 + 16);
    let mut ends = Vec::new();
    let mut missed = Vec::with_capacity(SCENE_BYTES);
    let width = usize::from(m.n.width);
    let mut folded = [0u8; 4];
    let mut folding = false;
    for (i, &b) in content.iter().enumerate() {
        let mut c = b;
        if m.residual && m.numbers() {
            let j = m.byte_of as usize;
            if j == 0 {
                folding = i + width <= content.len();
                if folding {
                    folded = m.to_residual(&content[i..i + width]);
                }
            }
            if folding {
                c = folded[j];
            }
        }
        let mut miss = 0u8;
        for q in (0..8).rev() {
            let p = m.predict();
            let y = u32::from(c >> q) & 1;
            let mid = split(x1, x2, p);
            if y == 1 {
                x2 = mid;
            } else {
                x1 = mid + 1;
            }
            miss = (miss << 1) | u8::from(u32::from(p >= 32_768) != y);
            while (x1 ^ x2) & 0xFF00_0000 == 0 {
                bytes.push((x2 >> 24) as u8);
                x1 <<= 8;
                x2 = (x2 << 8) | 255;
            }
            m.update(y);
        }
        missed.push(miss);
        if missed.len() == SCENE_BYTES && i + 1 < content.len() {
            watch.scene(Scene {
                index: ends.len(),
                content: &content[i + 1 - SCENE_BYTES..=i],
                difference: &bytes[ends.last().copied().unwrap_or(0)..],
                missed: &missed,
            });
            ends.push(bytes.len());
            missed.clear();
        }
    }
    debug_assert!(base <= m.pos as usize);
    // The shortest tail the decoder, reading zeros past the end, still
    // places between the two bounds.
    if !content.is_empty() {
        for k in 1..=4u32 {
            let unit = 1u64 << (32 - 8 * k);
            let v = (u64::from(x1) + unit - 1) & !(unit - 1);
            if v <= u64::from(x2) {
                bytes.extend((0..k).map(|i| (v >> (24 - 8 * i)) as u8));
                break;
            }
        }
        let from = ends.last().copied().unwrap_or(0);
        while bytes.last() == Some(&0) && bytes.len() > from {
            bytes.pop();
        }
        watch.scene(Scene {
            index: ends.len(),
            content: &content[content.len() - missed.len()..],
            difference: &bytes[from..],
            missed: &missed,
        });
        ends.push(bytes.len());
    }
    Ok(Difference { bytes, ends })
}

/// Read `len` content bytes back from their differences. A damaged stream
/// gives other bytes, never a panic: the caller compares the content's
/// digest.
///
/// # Errors
///
/// As [`encode`], [`MachineError::Trailing`] for bytes the content does not
/// account for and [`MachineError::Short`] for a stream that ran out.
pub fn decode(
    difference: &[u8],
    len: usize,
    level: u8,
    geometry: Geometry,
    references: &[&[u8]],
    watch: &mut dyn Watch,
) -> Result<Vec<u8>, MachineError> {
    let mut m = start(level, geometry, references)?;
    let mut input = difference.iter().copied();
    let mut taken = 0usize;
    let (mut x1, mut x2, mut x) = (0u32, u32::MAX, 0u32);
    for _ in 0..4 {
        x = (x << 8) | u32::from(input.next().unwrap_or(0));
    }
    let mut out: Vec<u8> = Vec::with_capacity(len.min(1 << 28));
    let mut missed = Vec::with_capacity(SCENE_BYTES);
    let width = usize::from(m.n.width);
    let mut scenes = 0;
    let mut from = 0;
    for i in 0..len {
        let mut c = 0u32;
        let mut miss = 0u8;
        for _ in 0..8 {
            let p = m.predict();
            let mid = split(x1, x2, p);
            let y = u32::from(x <= mid);
            if y == 1 {
                x2 = mid;
            } else {
                x1 = mid + 1;
            }
            miss = (miss << 1) | u8::from(u32::from(p >= 32_768) != y);
            while (x1 ^ x2) & 0xFF00_0000 == 0 {
                x1 <<= 8;
                x2 = (x2 << 8) | 255;
                x = (x << 8) | u32::from(input.next().unwrap_or(0));
                taken += 1;
            }
            c = (c << 1) | y;
            m.update(y);
        }
        out.push(c as u8);
        if m.residual && m.numbers() && m.byte_of == 0 && m.pos > m.n.offset {
            let from = i + 1 - width;
            for (k, slot) in out[from..].iter_mut().enumerate() {
                *slot = m.byte(m.pos - width as u32 + k as u32) as u8;
            }
        }
        missed.push(miss);
        // The writer leaves out the zeros at the very end, never this many.
        if taken > difference.len() + 64 {
            return Err(MachineError::Short);
        }
        if missed.len() == SCENE_BYTES || i + 1 == len {
            let end = if i + 1 == len {
                difference.len()
            } else {
                taken
            };
            watch.scene(Scene {
                index: scenes,
                content: &out[i + 1 - missed.len()..],
                difference: difference.get(from..end).unwrap_or_default(),
                missed: &missed,
            });
            scenes += 1;
            from = end;
            missed.clear();
        }
    }
    if difference.len() > taken + 4 || (len == 0 && !difference.is_empty()) {
        return Err(MachineError::Trailing);
    }
    if let Geometry::Number(n) = geometry {
        turn_samples(&mut out, n);
    }
    Ok(out)
}
