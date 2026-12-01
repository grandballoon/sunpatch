// Count from one to twenty, saying which numbers are even and which are odd.
package main

import "fmt"

func main() {
	for n := 1; n <= 20; n++ {
		if n%2 == 0 {
			fmt.Println(n, "is even")
		} else {
			fmt.Println(n, "is odd")
		}
	}

	fmt.Println("Done counting.")
}
