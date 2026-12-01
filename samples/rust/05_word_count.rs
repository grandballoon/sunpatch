// Count the words in a passage, and show the most common ones.

use std::collections::HashMap;

const PASSAGE: &str = "
The quick brown fox jumps over the lazy dog.
The dog sleeps; the fox runs on, and the dog
never wakes to see the fox go.
";

fn main() {
    let mut counts: HashMap<String, usize> = HashMap::new();
    for word in PASSAGE.to_lowercase().split_whitespace() {
        let word = word.trim_matches(|c| c == '.' || c == ',' || c == ';');
        *counts.entry(word.to_string()).or_insert(0) += 1;
    }

    let mut common: Vec<(&String, &usize)> = counts.iter().collect();
    common.sort_by(|a, b| b.1.cmp(a.1).then(a.0.cmp(b.0)));
    for (word, count) in common.iter().take(5) {
        println!("{word:<6} {}", "*".repeat(**count));
    }
}
