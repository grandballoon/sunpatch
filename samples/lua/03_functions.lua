-- Functions that convert temperatures, and a table that uses them.

--- The Fahrenheit temperature for a Celsius one.
local function to_fahrenheit(celsius)
  return celsius * 9 / 5 + 32
end

local function to_celsius(fahrenheit)
  return (fahrenheit - 32) * 5 / 9
end

for c = -10, 40, 10 do
  local f = to_fahrenheit(c)
  print(string.format("%4d C = %5.1f F", c, f))
end

-- Converting there and back again gives what we started with.
assert(math.abs(to_celsius(to_fahrenheit(37)) - 37) < 1e-9)
