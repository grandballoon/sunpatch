// A circle that follows the mouse, on a canvas that fades behind it.

function setup() {
  createCanvas(400, 400);
  noStroke();
}

function draw() {
  background(20, 24, 40, 30);
  fill(255, 180, 60);
  circle(mouseX, mouseY, 40);
}
