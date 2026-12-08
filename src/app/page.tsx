import { VenomButton } from "@/components/ui/venom-button";
import { NullyshHeroRoots } from "./nullysh-hero-roots";
import Brusha from "@/components/ui/brusha-illustration-studio-hero";
import styles from "./editorial-home.module.css";

const ASSETS = "/images/brusha";

export default function HomePage() {
  return (
    <div id="inicio" className={styles.page} data-forum-home="brusha">
      <main>
        <Brusha
          brand="Nullysh Forum"
          logo={{ src: ASSETS + "/nullysh-wordmark.svg", alt: "Nullysh", width: 600, height: 137 }}
          girl={{ src: ASSETS + "/figure-cyberpunk.svg", hoverSrc: ASSETS + "/figure-cyberpunk-hover.svg", alt: "", width: 640, height: 721 }}
          hideNavbar
          sceneEdge={<NullyshHeroRoots />}
          primaryCtaSlot={<VenomButton className={styles.venomCta} zIndex={6} navigateTo="/login">Entrar no fórum</VenomButton>}
          copy={{
            headline: ["Ideias", "criam raízes."],
            description: [
              "O que creators descobriram na internet e na IA, em um só lugar.",
              "Entre pra Nullysh.",
            ],
            navCta: { label: "Criar conta", href: "/register" },
            primaryCta: { label: "Entrar no fórum", href: "/login" },
            secondaryCta: { label: "Criar conta", href: "/register" },
          }}
        />
      </main>
    </div>
  );
}
