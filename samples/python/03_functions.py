"""Functions that convert temperatures, and a table that uses them."""


def to_fahrenheit(celsius):
    """The Fahrenheit temperature for a Celsius one."""
    return celsius * 9 / 5 + 32


def to_celsius(fahrenheit):
    return (fahrenheit - 32) * 5 / 9


for c in range(-10, 41, 10):
    f = to_fahrenheit(c)
    print(f"{c:>4} C = {f:>5.1f} F")

# Converting there and back again gives what we started with.
assert round(to_celsius(to_fahrenheit(37)), 6) == 37
