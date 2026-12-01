// Sparks that fly from the mouse while it is pressed, and fall and fade.

const sparks = [];

function setup() {
  createCanvas(480, 360);
}

function draw() {
  background(16);

  if (mouseIsPressed) {
    for (let i = 0; i < 4; i++) {
      sparks.push({
        x: mouseX,
        y: mouseY,
        vx: random(-2, 2),
        vy: random(-4, -1),
        life: 255,
      });
    }
  }

  noStroke();
  for (const spark of sparks) {
    spark.vy += 0.1;
    spark.x += spark.vx;
    spark.y += spark.vy;
    spark.life -= 4;
    fill(255, 200, 80, spark.life);
    circle(spark.x, spark.y, 6);
  }

  // Forget the sparks that have faded away.
  for (let i = sparks.length - 1; i >= 0; i--) {
    if (sparks[i].life <= 0) sparks.splice(i, 1);
  }
}
