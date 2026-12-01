# Count from one to twenty, saying which numbers are even and which are odd.

for n in range(1, 21):
    if n % 2 == 0:
        print(n, "is even")
    else:
        print(n, "is odd")

print("Done counting.")
