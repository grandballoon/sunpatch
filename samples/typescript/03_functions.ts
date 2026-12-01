// Functions that convert temperatures, and a table that uses them.

/** The Fahrenheit temperature for a Celsius one. */
function toFahrenheit(celsius: number): number {
  return (celsius * 9) / 5 + 32;
}

const toCelsius = (fahrenheit: number): number => ((fahrenheit - 32) * 5) / 9;

for (let c = -10; c <= 40; c += 10) {
  const f = toFahrenheit(c);
  console.log(`${String(c).padStart(4)} C = ${f.toFixed(1).padStart(5)} F`);
}

// Converting there and back again gives what we started with.
console.assert(Math.abs(toCelsius(toFahrenheit(37)) - 37) < 1e-9);
