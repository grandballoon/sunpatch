// Functions that convert temperatures, and a table that uses them.
package main

import (
	"fmt"
	"math"
)

// toFahrenheit is the Fahrenheit temperature for a Celsius one.
func toFahrenheit(celsius float64) float64 {
	return celsius*9/5 + 32
}

func toCelsius(fahrenheit float64) float64 {
	return (fahrenheit - 32) * 5 / 9
}

func main() {
	for c := -10; c <= 40; c += 10 {
		f := toFahrenheit(float64(c))
		fmt.Printf("%4d C = %5.1f F\n", c, f)
	}

	// Converting there and back again gives what we started with.
	if math.Abs(toCelsius(toFahrenheit(37))-37) > 1e-9 {
		panic("the conversions disagree")
	}
}
