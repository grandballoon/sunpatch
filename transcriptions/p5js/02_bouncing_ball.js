// A ball that bounces off the edges of the canvas.

let x = 200;
let y = 120;
let dx = 3;
let dy = 2;
const size = 36;

function setup() {
  createCanvas(400, 300);
}

function draw() {
  background(235);

  x += dx;
  y += dy;
  if (x < size / 2 || x > width - size / 2) dx = -dx;
  if (y < size / 2 || y > height - size / 2) dy = -dy;

  fill(60, 120, 220);
  stroke(30);
  circle(x, y, size);
}

