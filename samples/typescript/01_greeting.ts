// Ask for a name, and greet whoever answers.

import { createInterface } from 'node:readline/promises';

const terminal = createInterface({ input: process.stdin, output: process.stdout });
const name = (await terminal.question('What is your name? ')).trim();
terminal.close();

console.log(`Hello, ${name}!`);
console.log(`Your name has ${[...name].length} letters.`);
