// Count from one to twenty, saying which numbers are even and which are odd.

for (let n = 1; n <= 20; n++) {
  if (n % 2 === 0) {
    console.log(n, 'is even');
  } else {
    console.log(n, 'is odd');
  }
}

console.log('Done counting.');
