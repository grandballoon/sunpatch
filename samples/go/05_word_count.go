// Count the words in a passage, and show the most common ones.
package main

import (
	"fmt"
	"sort"
	"strings"
)

const passage = `
The quick brown fox jumps over the lazy dog.
The dog sleeps; the fox runs on, and the dog
never wakes to see the fox go.
`

func main() {
	counts := map[string]int{}
	for _, word := range strings.Fields(strings.ToLower(passage)) {
		counts[strings.Trim(word, ".,;")]++
	}

	words := make([]string, 0, len(counts))
	for word := range counts {
		words = append(words, word)
	}
	sort.Slice(words, func(i, j int) bool {
		if counts[words[i]] != counts[words[j]] {
			return counts[words[i]] > counts[words[j]]
		}
		return words[i] < words[j]
	})

	for _, word := range words[:5] {
		fmt.Printf("%-6s %s\n", word, strings.Repeat("*", counts[word]))
	}
}
