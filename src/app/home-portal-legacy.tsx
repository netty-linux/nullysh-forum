import { OrganicMotif } from "@/components/organic-motif";
import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { KaleidoTunnel } from "@/components/ui/kaleido-tunnel";
import WildHuntFooter from "@/components/ui/wild-hunt-footer";
import styles from "./home.module.css";

// The supplied footer artwork is based on Åsgårdsreien (1872) by Peter Nicolai Arbo.
export default function HomePage() {
  return (
    <div className={styles.home} data-forum-home="immersive" id="inicio">
      <main>
        <section className={styles.hero} aria-labelledby="home-title" data-home-hero="fullscreen">
          <div className={styles.portalFallback} aria-hidden="true">
            <OrganicMotif size={364} />
          </div>
          <KaleidoTunnel className={styles.tunnel} controlsClassName={styles.motionControl} />
          <div className={styles.heroShade} aria-hidden="true" />
          <div className={styles.heroCopy}>
            <p className={styles.wordmark}>Nullysh <span>Forum</span></p>
            <h1 id="home-title">Um lugar para o que vale guardar.</h1>
            <p className={styles.intro}>Compartilhe achados, publique suas ideias e converse com quem também está construindo.</p>
            <div className={styles.actions}>
              <Link href="/login" className={styles.primary}>
                Entrar no fórum <ArrowRight size={16} weight="bold" aria-hidden />
              </Link>
              <Link href="/register" className={styles.secondary}>Criar conta</Link>
            </div>
          </div>
        </section>
      </main>
      <WildHuntFooter />
    </div>
  );
}
