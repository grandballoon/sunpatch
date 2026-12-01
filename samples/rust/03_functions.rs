// Functions that convert temperatures, and a table that uses them.

/// The Fahrenheit temperature for a Celsius one.
fn to_fahrenheit(celsius: f64) -> f64 {
    celsius * 9.0 / 5.0 + 32.0
}

fn to_celsius(fahrenheit: f64) -> f64 {
    (fahrenheit - 32.0) * 5.0 / 9.0
}

fn main() {
    for c in (-10..=40).step_by(10) {
        let f = to_fahrenheit(c as f64);
        println!("{c:>4} C = {f:>5.1} F");
    }

    // Converting there and back again gives what we started with.
    assert!((to_celsius(to_fahrenheit(37.0)) - 37.0).abs() < 1e-9);
}
