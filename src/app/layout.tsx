import { isNeonPreview } from "@/lib/neon-preview";
import { ChatBridge } from "@/components/chat-bridge";
import { EmojiBridge } from "@/components/emoji-bridge";
import { PostsBridge } from "@/components/posts-bridge";
import { SocialBridge } from "@/components/social-bridge";
import { SupabaseAuthBridge } from "@/components/supabase-auth-bridge";
import { ThemeProvider } from "@/components/theme-provider";
import { FORUM_THEME_BOOTSTRAP } from "@/lib/forum-theme";
import type { Metadata } from "next";
import localFont from "next/font/local";
import Script from "next/script";
import "./globals.css";
import "./forum-light.css";

/**
 * Body/UI: Inter variable — features cv05/cv11/ss01 aproximam Chirp / gg sans.
 * Display: Satoshi (Fontshare) via CSS link — personalidade sem clone.
 */
const inter = localFont({
  src: "./fonts/inter-latin.woff2",
  variable: "--font-inter",
  display: "swap",
  weight: "400 600",
});

const geistMono = localFont({
  src: "./fonts/geist-mono-latin.woff2",
  variable: "--font-geist-mono",
  display: "swap",
  weight: "100 900",
  adjustFontFallback: "Courier New",
});

export const metadata: Metadata = {
  title: {
    default: "Nullysh Forum",
    template: "%s · Nullysh Forum",
  },
  description:
    "A comunidade da Nullysh para compartilhar projetos, publicar e conversar.",
  icons: {
    icon: [
      { url: "/favicon-16.png?v=nullysh", type: "image/png", sizes: "16x16" },
      { url: "/favicon-32.png?v=nullysh", type: "image/png", sizes: "32x32" },
      { url: "/favicon-48.png?v=nullysh", type: "image/png", sizes: "48x48" },
      { url: "/icon-192.png?v=nullysh", type: "image/png", sizes: "192x192" },
    ],
    apple: [{ url: "/apple-touch-icon.png?v=nullysh", type: "image/png", sizes: "180x180" }],
    shortcut: "/favicon.ico?v=nullysh",
  },
  openGraph: {
    title: "Nullysh Forum",
    description:
      "Feed e bate-papo para a comunidade Nullysh.",
    type: "website",
    locale: "pt_BR",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      data-theme="dark"
      data-scroll-behavior="smooth"
      className={`${inter.variable} ${geistMono.variable} dark h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        {/* Satoshi — display / headings (Fontshare) */}
        <link
          href="https://api.fontshare.com/v2/css?f[]=satoshi@400,500,600&display=swap"
          rel="stylesheet"
        />
        <style
          dangerouslySetInnerHTML={{
            __html: `:root { --font-satoshi: "Satoshi", var(--font-inter), system-ui, sans-serif; }`,
          }}
        />
      </head>
      <body
        className="min-h-full bg-background text-foreground antialiased"
        // Browser extensions can add attributes to the body before hydration.
        suppressHydrationWarning
      >
        <Script id="forum-theme-bootstrap" strategy="beforeInteractive">
          {FORUM_THEME_BOOTSTRAP}
        </Script>
        <ThemeProvider>
          {isNeonPreview() ? children : (
            <SupabaseAuthBridge>
              <PostsBridge>
                <ChatBridge>
                  <SocialBridge>
                    <EmojiBridge>{children}</EmojiBridge>
                  </SocialBridge>
                </ChatBridge>
              </PostsBridge>
            </SupabaseAuthBridge>
          )}
        </ThemeProvider>
      </body>
    </html>
  );
}
