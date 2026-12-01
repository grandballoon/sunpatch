(* Ask for a name, and greet whoever answers. *)

let () =
  print_string "What is your name? ";
  let name = String.trim (read_line ()) in
  Printf.printf "Hello, %s!\n" name;
  Printf.printf "Your name has %d letters.\n" (String.length name)
