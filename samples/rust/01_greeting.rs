// Ask for a name, and greet whoever answers.

use std::io::{self, Write};

fn main() {
    print!("What is your name? ");
    io::stdout().flush().unwrap();

    let mut name = String::new();
    io::stdin().read_line(&mut name).unwrap();
    let name = name.trim();

    println!("Hello, {name}!");
    println!("Your name has {} letters.", name.chars().count());
}
