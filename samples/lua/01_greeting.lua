-- Ask for a name, and greet whoever answers.

io.write("What is your name? ")
local name = io.read("l") or ""

print("Hello, " .. name .. "!")
print(("Your name has %d letters."):format(utf8.len(name)))
