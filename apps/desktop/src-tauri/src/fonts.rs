//! The fonts installed on the system, for the font lists of Settings (D-094).
//!
//! A page cannot list the system's fonts without asking the user (and the
//! window's engine may not ask at all), so they are read here, from the
//! system's font folders. Each family is listed once, with whether it has
//! Arabic letters: the list of the Arabic font shows only those.

use std::collections::BTreeMap;
use std::sync::OnceLock;

use serde::Serialize;

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct SystemFont {
    /// The family name, as CSS knows it.
    pub family: String,
    /// One of its faces draws the Arabic letter beh.
    pub arabic: bool,
}

/// The installed fonts, read once per run: reading every font file takes a
/// moment, and a font installed meanwhile is a rare thing.
pub fn system_fonts() -> &'static [SystemFont] {
    static FONTS: OnceLock<Vec<SystemFont>> = OnceLock::new();
    FONTS.get_or_init(read_system_fonts)
}

fn read_system_fonts() -> Vec<SystemFont> {
    let mut db = fontdb::Database::new();
    db.load_system_fonts();
    let mut families: BTreeMap<String, bool> = BTreeMap::new();
    for face in db.faces() {
        // The first name is the English one when the font has it.
        let Some((family, _)) = face.families.first() else {
            continue;
        };
        if !listed(family) {
            continue;
        }
        let arabic = families.entry(family.clone()).or_insert(false);
        if !*arabic {
            *arabic = db
                .with_face_data(face.id, draws_arabic)
                .unwrap_or(false);
        }
    }
    families
        .into_iter()
        .map(|(family, arabic)| SystemFont { family, arabic })
        .collect()
}

/// Names a person would choose: not the system's hidden fonts (".SF NS") nor
/// the vertical forms of East Asian fonts ("@MS Gothic").
fn listed(family: &str) -> bool {
    let family = family.trim();
    !family.is_empty() && !family.starts_with('.') && !family.starts_with('@')
}

/// Whether a font file has a glyph for the Arabic letter beh.
fn draws_arabic(data: &[u8], index: u32) -> bool {
    ttf_parser::Face::parse(data, index)
        .map(|face| face.glyph_index('\u{0628}').is_some())
        .unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hidden_and_vertical_fonts_are_not_listed() {
        assert!(listed("Arial"));
        assert!(!listed(".SF NS"));
        assert!(!listed("@MS Gothic"));
        assert!(!listed("  "));
    }

    #[test]
    fn a_file_that_is_not_a_font_draws_nothing() {
        assert!(!draws_arabic(b"not a font", 0));
    }

    #[test]
    fn the_system_has_fonts_and_lists_each_family_once() {
        let fonts = system_fonts();
        // Every system that builds Rasf has some fonts installed.
        assert!(!fonts.is_empty());
        let mut names: Vec<&str> = fonts.iter().map(|font| font.family.as_str()).collect();
        names.dedup();
        assert_eq!(names.len(), fonts.len());
    }
}
