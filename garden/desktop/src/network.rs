//! The network the computer is on. A laptop goes from one Wi-Fi to another
//! and sleeps in between; the native half is told once for each, with the
//! name servers it finds there.

use std::collections::BTreeSet;
use std::net::IpAddr;
use std::time::{Duration, Instant, SystemTime};

/// A gap this much longer than the pause between two looks was sleep.
const SLEPT: Duration = Duration::from_secs(45);

/// What the last look saw.
pub struct Watch {
    here: Option<BTreeSet<IpAddr>>,
    looked: (Instant, SystemTime),
}

impl Watch {
    /// Nothing seen yet.
    pub fn new() -> Self {
        Self {
            here: None,
            looked: (Instant::now(), SystemTime::now()),
        }
    }

    /// Look again: the name servers when this is another network, or the
    /// same one after sleep, whose routers have forgotten the ways through.
    pub fn moved(&mut self) -> Option<Vec<String>> {
        let now = (Instant::now(), SystemTime::now());
        self.seen(addresses(), now).then(name_servers)
    }

    /// Some systems stop the first clock in sleep, none the second.
    fn seen(&mut self, here: BTreeSet<IpAddr>, now: (Instant, SystemTime)) -> bool {
        let by_wall = now.1.duration_since(self.looked.1).unwrap_or_default();
        let slept = by_wall.max(now.0 - self.looked.0) > SLEPT;
        let first = self.here.is_none();
        let other = self.here.as_ref() != Some(&here);
        self.looked = now;
        self.here = Some(here);
        first || other || slept
    }
}

/// The addresses others can reach this computer at. Those that change by
/// themselves and lead nowhere are left out.
fn addresses() -> BTreeSet<IpAddr> {
    let far = |ip: &IpAddr| match ip {
        IpAddr::V4(v4) => !v4.is_loopback() && !v4.is_link_local(),
        IpAddr::V6(_) => false,
    };
    if_addrs::get_if_addrs()
        .unwrap_or_default()
        .into_iter()
        .map(|one| one.ip())
        .filter(far)
        .collect()
}

fn name_servers() -> Vec<String> {
    hickory_resolver::system_conf::read_system_conf()
        .map(|(config, _)| {
            config
                .name_servers()
                .iter()
                .map(|server| server.ip.to_string())
                .collect()
        })
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn garden_desktop_tells_of_each_network_once() {
        let mut watch = Watch::new();
        let (t, w) = watch.looked;
        let at = |s: u64| (t + Duration::from_secs(s), w + Duration::from_secs(s));
        let home = BTreeSet::from([IpAddr::from([192, 168, 1, 7])]);
        let work = BTreeSet::from([IpAddr::from([10, 0, 0, 7])]);
        assert!(watch.seen(home.clone(), at(5)), "the first one");
        assert!(!watch.seen(home.clone(), at(10)));
        assert!(watch.seen(work.clone(), at(15)), "another Wi-Fi");
        assert!(!watch.seen(work.clone(), at(20)));
        assert!(watch.seen(work.clone(), at(3600)), "after sleep");
        assert!(watch.seen(BTreeSet::new(), at(3605)), "no network");
    }
}
