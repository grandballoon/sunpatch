import math
import array
"""
Returns a list of True and False indicating whether each number is prime.
For 0 <= i <= n, result[i] is True if i is a prime number, False otherwise.
Copied from Nayuki's Project Euler solutions git repo.
Thanks, Nayuki.
"""
def list_primality(n):
    # Sieve of Eratosthenes
    result = [True] * (n + 1)                       # Create list of booleans
    result[0] = result[1] = False  
    for i in range(math.isqrt(n) + 1):              # For all items (True) up until the square root+1...
        if result[i]:                               # Check to ensure the result exists, then...
            for j in range(i * i, len(result), i):  
                result[j] = False
    return result


# Returns all the prime numbers less than or equal to n, in ascending order.
# For example: listPrime(97) = [2, 3, 4, 7, 11, 13, 17, 19, 23, 29... 83, 89, 97].
def list_primes(n):
    return [i for (i, isprime) in enumerate(list_primality(n)) if isprime]


# Yields prime numbers in ascending order from 2 to limit (inclusive).
def prime_generator(limit):
    if limit >= 2:
        yield 2

    # Sieve of Eratosthenes, storing only odd numbers starting at 3
    isprime = array.array("B", b"\x01" * ((limit - 1) // 2))
    sieveend = math.isqrt(limit)
    for i in range(len(isprime)):
        if isprime[i] == 1:
            p = i * 2 + 3
            yield p
            if i <= sieveend:
                for j in range((p * p - 3) >> 1, len(isprime), p):
                    isprime[j] = 0

def list_smallest_prime_factors(n):
    result = [None] * (n + 1)
    limit = math.isqrt(n)
    for i in range(2, len(result)):
        if result[i] is None:
            result[i] = i
            if i <= limit:
                for j in range(i * i, n + 1, i):
                    if result[j] is None:
                        result[j] = i
    return list(result)

def list_totients(n: int):
    result = list(range(n + 1))
    for i in range(2, len(result)):
        if result[i] == i:
            for j in range(i, len(result), i):
                result[j] -= result[j] // i
    return result

print(list(prime_generator(15)))