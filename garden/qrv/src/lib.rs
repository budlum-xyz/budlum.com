//! B.U.D. QR video.
//!
//! A content is a video of QR symbols. The first symbol is the reference;
//! every later one is the difference of its scene from what the machine
//! expected after the scenes before it. The network stores the bytes these
//! symbols carry; the content comes back only by playing the video and
//! reading its symbols, bit for bit.
//!
//! * [`qr`]: the symbols, drawn and read exactly;
//! * [`fmd2`]: the difference machine;
//! * [`video`]: content video, difference video, stored object;
//! * [`unpack`]: opening what is already packed;
//! * [`branch`]: branch addresses of machine code;
//! * [`gif`]: a video as one file any phone shows;
//! * [`plane`]: finding the plane a content's bytes lie on.

pub mod branch;
pub mod fmd2;
pub mod gif;
pub mod plane;
pub mod qr;
pub mod unpack;
pub mod video;
