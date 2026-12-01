;; Count from one to twenty, saying which numbers are even and which are odd.

(doseq [n (range 1 21)]
  (if (even? n)
    (println n "is even")
    (println n "is odd")))

(println "Done counting.")
