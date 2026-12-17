//! The duo's second model writes English letter by letter, by ear: "recearce", "viview", "obviusely".
//! This decoder runs that model itself and, at every English word, looks for a listed word that is close to the
//! model's own spelling and that the model finds likely too. Words it has no good match for stay as they are.
use crate::error::{AppError, AppResult};
use std::cmp::Ordering;
use std::collections::{BinaryHeap, HashMap};
use std::sync::LazyLock;
use whisper_rs::{get_lang_id, WhisperContext, WhisperState};

/// How much the word list counts next to the model's own letter scores.
const WEIGHT: f32 = 0.5;
/// Log-probability of a word the list doesn't have, below that of its rarest words.
const UNKNOWN: f32 = -13.0;
/// Cost of stopping early in what the model wrote as one word ("timesheed"): the rest is a word too.
const SPLIT: f32 = 3.0;
const LONGEST: usize = 24;
/// Steps of the search per word; each can cost a pass through the decoder (about 14 ms on an M2).
const STEPS: usize = 40;
/// Whisper's own limit of tokens per pass.
const TOKENS: usize = 220;

/// English words with how common they are (1-10000), sorted. Where they come from: docs/ARCHITECTURE.md.
static WORDS: LazyLock<Words> = LazyLock::new(|| {
    let mut w = Words { words: Vec::new(), sums: vec![0] };
    for (word, n) in include_str!("words.txt").lines().filter_map(|l| l.split_once('\t')) {
        w.words.push(word.as_bytes());
        w.sums.push(w.sums.last().unwrap() + n.parse::<u32>().unwrap_or(1));
    }
    w
});

struct Words {
    words: Vec<&'static [u8]>,
    /// `sums[i]`: the counts of all words before the i-th.
    sums: Vec<u32>,
}

impl Words {
    /// Total count of the words that start with `p`.
    fn starting(&self, p: &[u8]) -> u32 {
        let lo = self.words.partition_point(|w| *w < p);
        let hi = lo + self.words[lo..].partition_point(|w| w.starts_with(p));
        self.sums[hi] - self.sums[lo]
    }

    fn count(&self, w: &[u8]) -> u32 {
        self.words.binary_search(&w).map_or(0, |i| self.sums[i + 1] - self.sums[i])
    }

    /// Weighted log-probability of `p` among the words with the same first letter.
    fn score(&self, p: &[u8], done: bool) -> f32 {
        let n = if done { self.count(p) } else { self.starting(p) };
        WEIGHT * if n > 0 { (n as f32 / self.starting(&p[..1]) as f32).ln().max(UNKNOWN) } else { UNKNOWN }
    }
}

/// Log-probabilities of each next letter, and last of the word ending here.
type Next = [f32; 27];

struct Node {
    score: f32,
    /// The model's part of the score.
    heard: f32,
    word: Vec<u8>,
    done: bool,
}
impl PartialEq for Node {
    fn eq(&self, o: &Self) -> bool {
        self.cmp(o) == Ordering::Equal
    }
}
impl Eq for Node {}
impl PartialOrd for Node {
    fn partial_cmp(&self, o: &Self) -> Option<Ordering> {
        Some(self.cmp(o))
    }
}
impl Ord for Node {
    fn cmp(&self, o: &Self) -> Ordering {
        self.score.total_cmp(&o.score)
    }
}

fn best(p: &[f32]) -> usize {
    (0..p.len()).max_by(|&a, &b| p[a].total_cmp(&p[b])).unwrap_or(0)
}

/// Edit distances from `a` to each beginning of `b`.
fn distances(a: &[u8], b: &[u8]) -> Vec<usize> {
    let mut row: Vec<usize> = (0..=b.len()).collect();
    for (i, x) in a.iter().enumerate() {
        let mut diagonal = std::mem::replace(&mut row[0], i + 1);
        for (j, y) in b.iter().enumerate() {
            let cost = (diagonal + (x != y) as usize).min(row[j] + 1).min(row[j + 1] + 1);
            diagonal = std::mem::replace(&mut row[j + 1], cost);
        }
    }
    row
}

/// Whether `w` can be what the model meant by `own`: fewer than half of the letters differ.
fn close(w: &[u8], own: &[u8]) -> bool {
    2 * distances(w, own)[own.len()] < w.len().max(own.len())
}

/// The English word that starts here, and its log-probability to the model. `ask` gives what the model expects
/// after a beginning of it.
fn word(mut ask: impl FnMut(&[u8]) -> AppResult<Next>) -> AppResult<(Vec<u8>, f32)> {
    let mut seen: HashMap<Vec<u8>, Next> = HashMap::new();
    let (mut own, mut own_heard) = (Vec::new(), 0.0); // as the model spells it
    while own.len() < LONGEST {
        let p = ask(&own)?;
        let i = best(if own.is_empty() { &p[..26] } else { &p });
        own_heard += p[i];
        seen.insert(own.clone(), p);
        if i == 26 {
            break;
        }
        own.push(b'a' + i as u8);
    }
    let known = WORDS.count(&own) > 0;
    // Best first: scores only fall as a word grows, so the first finished word to come out is the best one.
    let mut heap = BinaryHeap::from([Node { score: 0.0, heard: 0.0, word: Vec::new(), done: false }]);
    let mut steps = 0;
    while let Some(n) = heap.pop() {
        if n.done {
            return Ok((n.word, n.heard));
        }
        steps += 1;
        if steps > STEPS {
            break;
        }
        let p = match seen.get(&n.word) {
            Some(p) => *p,
            None => ask(&n.word)?,
        };
        let top = p[..26].iter().copied().fold(f32::MIN, f32::max);
        for i in 0..26 {
            let word = [&n.word[..], &[b'a' + i as u8]].concat();
            // A listed word keeps its first letter: free to change it, the search jumped ahead in the speech and
            // dropped what lay between.
            if p[i] < top - 9.0 || word.len() > LONGEST || word.len() == 1 && word[0] != own[0] && (known || p[i] < top - 2.5) {
                continue;
            }
            let near = || 2 * distances(&word, &own).into_iter().min().unwrap_or(0) <= word.len().max(own.len());
            if own.starts_with(&word) || WORDS.starting(&word) > 0 && near() {
                let heard = n.heard + p[i];
                heap.push(Node { score: heard + WORDS.score(&word, false), heard, word, done: false });
            }
        }
        let split = n.word != own && own.starts_with(&n.word);
        if n.word == own || WORDS.count(&n.word) > 0 && if split { n.word.len() >= 2 } else { close(&n.word, &own) } {
            let heard = n.heard + p[26];
            let score = heard + WORDS.score(&n.word, true) - if split { SPLIT } else { 0.0 };
            heap.push(Node { score, heard, word: n.word, done: true });
        }
    }
    // Out of steps: the best word found so far, if it beats the model's own.
    let own_score = own_heard + WORDS.score(&own, true);
    let found = heap.into_iter().filter(|n| n.done && n.score > own_score).max();
    Ok(found.map_or((own, own_heard), |n| (n.word, n.heard)))
}

/// Greedy like Whisper's own loop, except for the English words. `state` has heard the audio already
/// (`full` with one token). Returns the tokens and their mean log-probability.
pub fn decode(ctx: &WhisperContext, state: &mut WhisperState, threads: usize) -> AppResult<(Vec<i32>, f32)> {
    let token = |s: &str| ctx.tokenize(s, 4).ok().and_then(|t| t.first().copied()).ok_or_else(|| AppError::Internal("Speech model without letters.".into()));
    let letters = (b'a'..=b'z').map(|c| token(char::from(c).encode_utf8(&mut [0; 4]))).collect::<AppResult<Vec<_>>>()?;
    let (end, space) = (ctx.token_eot(), token(" ")?);
    let spelled = |w: &[u8]| w.iter().map(|c| letters[(c - b'a') as usize]).collect::<Vec<_>>();
    let mut out = vec![ctx.token_sot(), ctx.token_lang(get_lang_id("bn").unwrap_or(0)), ctx.token_transcribe(), ctx.token_not()];
    let head = out.len();

    let mut held: Vec<i32> = Vec::new(); // what the decoder's memory holds
    let mut next = |t: &[i32]| -> AppResult<Vec<f32>> {
        let mut same = held.iter().zip(t).take_while(|(a, b)| a == b).count().min(t.len() - 1);
        // Two calls, because only the first row of scores of a call can be read.
        if t.len() - same > 1 {
            state.decode(&t[same..t.len() - 1], same, threads).map_err(AppError::internal)?;
            same = t.len() - 1;
        }
        state.decode(&t[same..], same, threads).map_err(AppError::internal)?;
        held = t.to_vec();
        let mut p = state.get_logits().map_err(AppError::internal)?[..=end as usize].to_vec();
        if t.len() == head {
            p[end as usize] = f32::NEG_INFINITY; // never start with the end or a blank
            p[space as usize] = f32::NEG_INFINITY;
        }
        let top = p.iter().copied().fold(f32::MIN, f32::max);
        let total = top + p.iter().map(|v| (v - top).exp()).sum::<f32>().ln();
        p.iter_mut().for_each(|v| *v -= total);
        Ok(p)
    };

    let mut p = next(&out)?;
    let mut sum = 0.0;
    while out.len() < head + TOKENS {
        let t = best(&p) as i32;
        if t == end {
            sum += p[t as usize];
            break;
        }
        let word_start = out.len() == head || ctx.token_to_bytes(out[out.len() - 1]).is_ok_and(|b| b.ends_with(b" "));
        if !word_start || !letters.contains(&t) {
            sum += p[t as usize];
            out.push(t);
            p = next(&out)?;
            continue;
        }
        let (w, heard) = word(|w| {
            let q = if w.is_empty() { p.clone() } else { next(&[&out[..], &spelled(w)].concat())? };
            let mut n = [0.0; 27];
            for (n, &l) in n.iter_mut().zip(&letters) {
                *n = q[l as usize];
            }
            n[26] = q.iter().enumerate().filter(|(i, _)| !letters.contains(&(*i as i32))).map(|(_, v)| *v).fold(f32::MIN, f32::max);
            Ok(n)
        })?;
        sum += heard;
        out.extend(spelled(&w));
        p = next(&out)?;
        for &l in &letters {
            p[l as usize] = f32::NEG_INFINITY; // the word is complete
        }
    }
    let n = out.len() - head;
    Ok((out.split_off(head), sum / (n + 1) as f32))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// What comes out for a model that thinks it heard one of these words, with these chances.
    fn hears(words: &[(&str, f32)]) -> String {
        let chance = |p: &str| words.iter().filter(|(w, _)| w.starts_with(p)).map(|(_, c)| c).sum::<f32>();
        let (w, _) = word(|p| {
            let p = std::str::from_utf8(p).unwrap();
            let mut n: Next = std::array::from_fn(|i| if i < 26 { chance(&format!("{p}{}", (b'a' + i as u8) as char)) } else { 0.0 });
            n[26] = words.iter().filter(|(w, _)| *w == p).map(|(_, c)| c).sum();
            Ok(n.map(|c| (c / chance(p).max(1e-6)).max(1e-6).ln()))
        })
        .unwrap();
        String::from_utf8(w).unwrap()
    }

    #[test]
    fn finds_the_real_word_behind_the_spelling() {
        assert_eq!(hears(&[("recearce", 0.6), ("research", 0.4)]), "research");
        assert_eq!(hears(&[("viview", 0.8), ("review", 0.2)]), "review"); // also with another first letter
        assert_eq!(hears(&[("timesheed", 0.6), ("time", 0.4)]), "time"); // the rest follows as the next word
        assert_eq!(hears(&[("meeting", 1.0)]), "meeting");
    }

    #[test]
    fn leaves_the_rest_alone() {
        assert_eq!(hears(&[("sakib", 0.7), ("said", 0.3)]), "sakib"); // a common name
        assert_eq!(hears(&[("mindrova", 0.9), ("me", 0.1)]), "mindrova"); // unknown, and the listed word is not close
        // "use" comes later in the speech: taking it here would drop the words between.
        assert_eq!(hears(&[("point", 0.25), ("pount", 0.2), ("use", 0.4)]), "point");
    }

    #[test]
    fn the_word_list_is_usable() {
        assert!(WORDS.words.is_sorted());
        assert!(WORDS.words.iter().all(|w| w.len() <= LONGEST && w.iter().all(u8::is_ascii_lowercase)));
        assert!(["meeting", "sunday", "figma", "onboarding", "award", "winning"].iter().all(|w| WORDS.count(w.as_bytes()) > 0));
        assert_eq!((WORDS.count(b"recearce"), WORDS.count(b"whore")), (0, 0));
        assert_eq!(distances(b"viview", b"review"), vec![6, 6, 5, 5, 4, 3, 2]);
    }
}
