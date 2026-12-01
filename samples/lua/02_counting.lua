-- Count from one to twenty, saying which numbers are even and which are odd.

for n = 1, 20 do
  if n % 2 == 0 then
    print(n, "is even")
  else
    print(n, "is odd")
  end
end

print("Done counting.")
