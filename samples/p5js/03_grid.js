// A grid of squares, each turned and coloured by how far it is from the mouse.

const cells = 12;

function setup() {
  createCanvas(480, 480);
  colorMode(HSB, 360, 100, 100);
  rectMode(CENTER);
}

function draw() {
  background(0, 0, 12);
  const step = width / cells;
  for (let row = 0; row < cells; row++) {
    for (let col = 0; col < cells; col++) {
      const cx = (col + 0.5) * step;
      const cy = (row + 0.5) * step;
      const d = dist(mouseX, mouseY, cx, cy);

      push();
      translate(cx, cy);
      rotate(map(d, 0, width, 0, PI));
      noStroke();
      fill(map(d, 0, width, 180, 360) % 360, 70, 95);
      square(0, 0, step * 0.6);
      pop();
    }
  }
}
