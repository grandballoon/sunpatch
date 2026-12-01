(* Count the words in a passage, and show the most common ones. *)

let passage =
  {|
The quick brown fox jumps over the lazy dog.
The dog sleeps; the fox runs on, and the dog
never wakes to see the fox go.
|}

let () =
  let counts = Hashtbl.create 16 in
  String.lowercase_ascii passage
  |> String.map (fun c -> if String.contains ".,;\n" c then ' ' else c)
  |> String.split_on_char ' '
  |> List.filter (fun word -> word <> "")
  |> List.iter (fun word ->
         let count = Option.value (Hashtbl.find_opt counts word) ~default:0 in
         Hashtbl.replace counts word (count + 1));
  Hashtbl.to_seq counts |> List.of_seq
  |> List.sort (fun (a, x) (b, y) -> if x <> y then compare y x else compare a b)
  |> List.filteri (fun i _ -> i < 5)
  |> List.iter (fun (word, count) -> Printf.printf "%-6s %s\n" word (String.make count '*'))
