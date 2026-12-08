import Image from "next/image";
import Link from "next/link";
import { ArrowLeft } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { NoiseTexture } from "@/components/magicui/noise-texture";
import styles from "./forum-access.module.css";

export function OrganicAccessLayout({
  mode,
  children,
}: {
  mode: "login" | "register";
  children: ReactNode;
}) {
  return (
    <main className={styles.page} data-forum-access="organic" data-access-mode={mode}>
      <header className={styles.header}>
        <Link href="/" className={styles.brand} aria-label="Nullysh Forum — início">
          <Image src="/favicon.svg" width={32} height={32} alt="" />
          <span>Nullysh Forum</span>
        </Link>
        <Link href="/" className={styles.back}>
          <ArrowLeft size={16} aria-hidden /> Voltar ao início
        </Link>
      </header>

      <div className={styles.layout}>
        <div className={styles.composition} data-access-composition>
          <div className={styles.artwork} aria-hidden="true">
            <svg className={styles.desktopFlow} viewBox="0 0 640 640" preserveAspectRatio="none" focusable="false">
              <path className={styles.sand} d="M0 0H474C514 72 417 137 462 219C491 271 566 274 575 334C589 422 460 409 467 482C471 534 565 546 550 640H0Z" />
              <path className={styles.water} d="M0 0H329C303 83 356 112 428 137C535 175 525 254 476 298C439 331 390 331 382 376C369 442 482 471 491 523C496 550 479 581 456 640H0Z" />
              <path className={styles.forest} d="M0 0H267C329 26 338 94 308 146C279 197 296 223 345 220C406 215 444 217 467 251C497 296 462 350 412 373C377 390 329 378 312 418C296 457 349 472 373 512C404 565 352 615 302 640H0Z" />
              <path className={styles.deep} d="M0 174C72 145 124 206 106 269C92 318 112 345 166 333C228 319 267 341 271 388C276 451 210 468 227 518C242 563 309 571 301 640H0Z" />
              <path className={styles.current} d="M-12 488C65 424 170 491 197 403C211 355 173 337 197 291C225 239 303 273 327 222" />
              <path className={styles.sun} d="M374 84C379 57 420 48 439 71C463 99 436 132 409 132C386 132 368 110 374 84Z" />
              <path className={styles.leaf} d="M496 181C514 178 531 191 528 207C524 226 499 230 487 217C475 204 480 185 496 181Z" />
            </svg>
            <svg className={styles.mobileFlow} viewBox="0 0 400 190" preserveAspectRatio="none" focusable="false">
              <path className={styles.sand} d="M0 0H400V135C362 116 338 174 280 163C226 153 191 177 146 187C77 202 44 155 0 169Z" />
              <path className={styles.water} d="M0 0H400V97C370 95 365 126 325 127C263 130 227 96 176 144C136 182 69 169 0 152Z" />
              <path className={styles.forest} d="M0 0H257C289 23 257 43 264 60C274 79 337 53 348 87C356 111 326 126 294 124C250 121 222 95 190 113C162 129 149 165 102 164C61 163 33 137 0 151Z" />
              <path className={styles.deep} d="M0 0H94C133 24 66 62 101 81C131 98 157 71 181 89C211 114 152 157 102 164C61 163 33 137 0 151Z" />
              <path className={styles.current} d="M-8 121C62 92 112 143 165 116C202 97 173 72 216 55" />
              <path className={styles.sun} d="M296 37C296 19 321 11 336 21C355 36 341 59 325 60C309 62 297 54 296 37Z" />
            </svg>
            <p className={styles.caption}>Ideias criam raízes.</p>
          </div>
          <NoiseTexture className={styles.grain} octaves={3} noiseOpacity={0.12} />
          <section aria-labelledby="access-title" className={styles.form}>
            {children}
          </section>
        </div>
      </div>
    </main>
  );
}
