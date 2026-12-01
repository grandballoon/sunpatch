-- Count the words in a passage, and show the most common ones.

local passage = [[
The quick brown fox jumps over the lazy dog.
The dog sleeps; the fox runs on, and the dog
never wakes to see the fox go.
]]

local counts = {}
for word in passage:lower():gmatch("%a+") do
  counts[word] = (counts[word] or 0) + 1
end

local words = {}
for word in pairs(counts) do
  words[#words + 1] = word
end
table.sort(words, function(a, b)
  if counts[a] ~= counts[b] then
    return counts[a] > counts[b]
  end
  return a < b
end)

for i = 1, 5 do
  local word = words[i]
  print(("%-6s %s"):format(word, ("*"):rep(counts[word])))
end
