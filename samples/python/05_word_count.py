# Count the words in a passage, and show the most common ones.

passage = """
The quick brown fox jumps over the lazy dog.
The dog sleeps; the fox runs on, and the dog
never wakes to see the fox go.
"""

counts = {}
for word in passage.lower().split():
    word = word.strip(".,;")
    counts[word] = counts.get(word, 0) + 1

common = sorted(counts.items(), key=lambda pair: pair[1], reverse=True)
for word, count in common[:5]:
    print(f"{word:<6} {'*' * count}")
