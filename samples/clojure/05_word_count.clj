;; Count the words in a passage, and show the most common ones.

(require '[clojure.string :as str])

(def passage "
The quick brown fox jumps over the lazy dog.
The dog sleeps; the fox runs on, and the dog
never wakes to see the fox go.
")

(def counts
  (->> (str/split (str/lower-case passage) #"[\s.,;]+")
       (remove str/blank?)
       frequencies))

(doseq [[word n] (take 5 (sort-by (fn [[word n]] [(- n) word]) counts))]
  (println (format "%-6s %s" word (apply str (repeat n "*")))))
