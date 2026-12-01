// Count from one to twenty, saying which numbers are even and which are odd.

fn main() {
    for n in 1..=20 {
        if n % 2 == 0 {
            println!("{n} is even");
        } else {
            println!("{n} is odd");
        }
    }

    println!("Done counting.");
}
