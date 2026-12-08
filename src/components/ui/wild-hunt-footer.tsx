import Image from "next/image";
import styles from "./wild-hunt-footer.module.css";

// Preserve the pixel lettering from the supplied Wild Hunt design without a canvas.
const glyphs = {
  N: "15:00000000d80cf81c783c7c3c7c3c7e3c7e3c7f3c7b3c7bbc79fc78fc78fc787c787c783c7038603000000000",
  U: "15:00000000d80cf81c783c783c783c783c783c783c783c783c783c783c783c7c3c3c3c3e3c1ff80ff00f800000",
  L: "14:00000000d800f800780078007800780078007800780078007800780078007800780078007fe07fc000000000",
  Y: "15:00000008d818f8387838783878387838783878387c387c383ff81ff80fb80038003800380038003003e007c0",
  S: "14:0000000007f00ff8107030003000300038003e001fc00ff000f8007800380018001838107fc03fc000000000",
  H: "15:00000000d80cf81c783c783c783c783c783c783c7ffc7ffc783c783c783c783c783c783c7038603000000000",
};

function makeWordmark() {
  let x = 0;
  const path: string[] = [];
  for (const letter of "NULLYSH" as Iterable<keyof typeof glyphs>) {
    const [width, hex] = glyphs[letter].split(":");
    const cols = Number(width);
    const rowSize = Math.ceil(cols / 4);
    for (let y = 0; y < 22; y++) {
      const row = parseInt(hex.slice(y * rowSize, (y + 1) * rowSize), 16);
      for (let col = 0; col < cols; col++) {
        if (row & (1 << (rowSize * 4 - 1 - col))) path.push("M" + (x + col) + "," + y + "h1v1h-1z");
      }
    }
    x += cols + 2;
  }
  return { width: x - 2, path: path.join("") };
}

const wordmark = makeWordmark();

export default function WildHuntFooter() {
  return (
    <footer className={styles.footer} data-home-footer>
      <div className={styles.artwork} data-footer-art aria-hidden="true">
        <Image
          src="/images/archive/painting.webp"
          alt=""
          fill
          unoptimized
        />
        <div className={styles.dither} />
      </div>
      <div className={styles.signature} data-footer-signature>
        <svg role="img" aria-label="Nullysh" viewBox={"0 0 " + wordmark.width + " 22"} shapeRendering="crispEdges">
          <path d={wordmark.path} fill="currentColor" />
        </svg>
      </div>
      <div className={styles.meta} data-footer-controls>
        <span>© Nullysh</span>
        <a href="#inicio"><span aria-hidden="true">↑</span> Voltar ao topo</a>
      </div>
    </footer>
  );
}
