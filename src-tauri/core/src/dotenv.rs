//! Reading and writing `.env` files.

use serde::Serialize;

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub key: String,
    pub value: String,
    /// The comment block directly above the entry, or the inline comment after it.
    pub comment: String,
}

/// Parses `.env` text, following the rules shared by dotenv, python-dotenv and Docker Compose.
///
/// Lines that are not assignments are ignored. When a key repeats, the last one wins, as it would
/// at runtime.
pub fn parse(text: &str) -> Vec<Entry> {
    let text = text.trim_start_matches('\u{feff}').replace("\r\n", "\n");
    let mut entries: Vec<Entry> = Vec::new();
    let mut comments: Vec<&str> = Vec::new();
    let mut rest = text.as_str();

    while !rest.is_empty() {
        let (line, after) = split_line(rest);
        let trimmed = line.trim();

        if let Some(comment) = trimmed.strip_prefix('#') {
            comments.push(comment.trim());
            rest = after;
            continue;
        }
        let Some((key, raw)) = split_assignment(line) else {
            comments.clear();
            rest = after;
            continue;
        };

        let raw = raw.trim_start_matches([' ', '\t']);
        let quoted = raw
            .chars()
            .next()
            .filter(|c| matches!(c, '"' | '\'' | '`'))
            // `raw` borrows from `rest`, so this is the offset at which the quoted text begins.
            .and_then(|quote| {
                let start = raw.as_ptr() as usize - rest.as_ptr() as usize + 1;
                read_quoted(&rest[start..], quote)
            });

        let (value, inline) = match quoted {
            Some((value, tail)) => {
                let (trailing, after) = split_line(tail);
                rest = after;
                (value, trailing.trim().strip_prefix('#').unwrap_or("").trim())
            }
            None => {
                rest = after;
                split_inline_comment(raw)
            }
        };

        let comment = if inline.is_empty() { comments.join("\n") } else { inline.to_string() };
        comments.clear();

        let entry = Entry { key: key.to_string(), value, comment };
        match entries.iter_mut().find(|e| e.key == entry.key) {
            Some(existing) => *existing = entry,
            None => entries.push(entry),
        }
    }
    entries
}

fn split_line(text: &str) -> (&str, &str) {
    text.split_once('\n').unwrap_or((text, ""))
}

fn split_assignment(line: &str) -> Option<(&str, &str)> {
    let line = line.trim_start();
    let line = line
        .strip_prefix("export")
        .filter(|rest| rest.starts_with([' ', '\t']))
        .unwrap_or(line);
    let (key, value) = line.split_once('=')?;
    let key = key.trim();
    is_valid_key(key).then_some((key, value))
}

pub fn is_valid_key(key: &str) -> bool {
    !key.is_empty()
        && !key.starts_with(|c: char| c.is_ascii_digit())
        && key.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | '-'))
}

/// Reads up to the closing quote. Returns `None` if there is none, in which case the quote was
/// just a character in an unquoted value.
fn read_quoted(text: &str, quote: char) -> Option<(String, &str)> {
    let mut value = String::new();
    let mut chars = text.char_indices();
    while let Some((i, c)) = chars.next() {
        if c == quote {
            return Some((value, &text[i + c.len_utf8()..]));
        }
        if c == '\\' && quote == '"' {
            match chars.next()?.1 {
                'n' => value.push('\n'),
                'r' => value.push('\r'),
                't' => value.push('\t'),
                escaped @ ('"' | '\\' | '$') => value.push(escaped),
                other => value.extend(['\\', other]),
            }
        } else {
            value.push(c);
        }
    }
    None
}

fn split_inline_comment(raw: &str) -> (String, &str) {
    let comment_at = raw
        .char_indices()
        .find(|&(i, c)| c == '#' && (i == 0 || raw[..i].ends_with([' ', '\t'])))
        .map(|(i, _)| i);
    match comment_at {
        Some(i) => (raw[..i].trim().to_string(), raw[i + 1..].trim()),
        None => (raw.trim().to_string(), ""),
    }
}

/// Appends one entry, quoting the value only when it needs it.
pub fn write_entry(out: &mut String, key: &str, value: &str, note: &str) {
    for line in note.lines().filter(|line| !line.trim().is_empty()) {
        out.push_str(&format!("# {}\n", line.trim()));
    }
    out.push_str(&format!("{key}={}\n", quote(value)));
}

pub fn quote(value: &str) -> String {
    let is_plain =
        |c: char| c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | '/' | ':' | '@' | '%' | '+' | ',' | '=' | '-');
    let needs_escaping = value.contains(['\\', '"', '$', '`']);

    if value.chars().all(is_plain) {
        value.to_string()
    } else if !value.contains(['\n', '\r', '\'']) {
        // Single quotes are literal everywhere: no expansion of `$`, no escapes.
        format!("'{value}'")
    } else if value.contains(['\n', '\r']) && !needs_escaping {
        format!("\"{}\"", value.replace('\n', "\\n").replace('\r', "\\r"))
    } else if !value.contains(['\'', '\r']) {
        format!("'{value}'")
    } else {
        let mut escaped = String::with_capacity(value.len() + 8);
        for c in value.chars() {
            match c {
                '\n' => escaped.push_str("\\n"),
                '\r' => escaped.push_str("\\r"),
                '\\' | '"' | '$' => escaped.extend(['\\', c]),
                c => escaped.push(c),
            }
        }
        format!("\"{escaped}\"")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pairs(text: &str) -> Vec<(String, String)> {
        parse(text).into_iter().map(|e| (e.key, e.value)).collect()
    }

    fn one(text: &str) -> String {
        let mut parsed = pairs(text);
        assert_eq!(parsed.len(), 1, "{text:?} -> {parsed:?}");
        parsed.remove(0).1
    }

    #[test]
    fn parses_common_forms() {
        assert_eq!(one("A=b"), "b");
        assert_eq!(one("export A = b "), "b");
        assert_eq!(one("A="), "");
        assert_eq!(one("A=\"\""), "");
        assert_eq!(one("A='b c' # note"), "b c");
        assert_eq!(one("A=\"line1\\nline2\""), "line1\nline2");
        assert_eq!(one("A=\"line1\nline2\"\n"), "line1\nline2");
        assert_eq!(one("A='{\"x\":\"y\"}'"), "{\"x\":\"y\"}");
        assert_eq!(one("\u{feff}A=b\r\n"), "b");
    }

    #[test]
    fn keeps_hashes_and_equals_that_belong_to_the_value() {
        assert_eq!(one("URL=postgres://u:p#ss@h/db?a=b"), "postgres://u:p#ss@h/db?a=b");
        assert_eq!(one("A=b # comment"), "b");
        assert_eq!(one("A= # comment"), "");
        assert_eq!(one("A=it's"), "it's");
        assert_eq!(one("A=\"unterminated"), "\"unterminated");
    }

    #[test]
    fn an_unterminated_quote_does_not_swallow_the_next_line() {
        assert_eq!(
            pairs("A=\"oops\nB=2"),
            [("A".into(), "\"oops".into()), ("B".into(), "2".into())]
        );
    }

    #[test]
    fn ignores_lines_that_are_not_assignments() {
        assert!(pairs("hello\n\n=x\n1A=b\nhas space=b\n").is_empty());
    }

    #[test]
    fn last_duplicate_wins_and_comments_attach() {
        let parsed = parse("# Stripe\n# live\nA=1\n\n# stale\n\nB=2 # inline\nA=3\n");
        assert_eq!(parsed[0], Entry { key: "A".into(), value: "3".into(), comment: "".into() });
        assert_eq!(parsed[1], Entry { key: "B".into(), value: "2".into(), comment: "inline".into() });
        assert_eq!(parse("# Stripe\n# live\nA=1")[0].comment, "Stripe\nlive");
    }

    #[test]
    fn whatever_is_written_reads_back_identically() {
        let nasty = [
            "", "plain", "with space", " padded ", "a#b", "a #b", "#lead", "it's", "say \"hi\"", "$HOME",
            "p@$$w0rd'\"\\`", "back\\slash", "trail\\", "{\"a\": \"b\\n\"}", "tab\there", "a\nb", "a\r\nb",
            "-----BEGIN KEY-----\nab+/=\n-----END KEY-----\n", "both ' and \n $x \"q\"", "\\n", "ünï🔑", "a&b;c|d",
            "`cmd`", "'quoted'", "\"quoted\"", "line\n'x' `y`",
        ];
        for value in nasty {
            let mut text = String::new();
            write_entry(&mut text, "KEY", value, "a note");
            write_entry(&mut text, "NEXT", "1", "");
            let parsed = parse(&text);
            assert_eq!(parsed.len(), 2, "{value:?} -> {text:?}");
            assert_eq!(parsed[0].value, value, "via {text:?}");
        }
    }
}
