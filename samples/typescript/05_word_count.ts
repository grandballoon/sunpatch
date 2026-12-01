// Count the words in a passage, and show the most common ones.

const passage = `
The quick brown fox jumps over the lazy dog.
The dog sleeps; the fox runs on, and the dog
never wakes to see the fox go.
`;

const counts = new Map<string, number>();
for (const raw of passage.toLowerCase().split(/\s+/).filter(Boolean)) {
  const word = raw.replace(/[.,;]/g, '');
  counts.set(word, (counts.get(word) ?? 0) + 1);
}

const common = [...counts].sort(([a, x], [b, y]) => y - x || a.localeCompare(b));
for (const [word, count] of common.slice(0, 5)) {
  console.log(`${word.padEnd(6)} ${'*'.repeat(count)}`);
}
