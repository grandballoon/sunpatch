// Ask for a name, and greet whoever answers.
package main

import (
	"bufio"
	"fmt"
	"os"
	"strings"
	"unicode/utf8"
)

func main() {
	fmt.Print("What is your name? ")
	line, _ := bufio.NewReader(os.Stdin).ReadString('\n')
	name := strings.TrimSpace(line)

	fmt.Printf("Hello, %s!\n", name)
	fmt.Printf("Your name has %d letters.\n", utf8.RuneCountInString(name))
}
