/**
 * Base de conhecimento da Nullain — assistente da Nullysh Forum (MVP local).
 * Respostas determinísticas por intenção (sem API externa).
 */

export type NullainMsg = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
};

const WELCOME = `Oi! Eu sou a **Nullain**, assistente da Nullysh Forum ✨

Posso te ajudar com:
• o que é o fórum e para que serve
• quem é o dono (**Netty**)
• como usar o feed, o bate-papo e os perfis
• verificação e painel admin

Pergunte o que quiser — ou toque em um atalho abaixo.`;

export const NULLAIN_WELCOME = WELCOME;

export const NULLAIN_QUICK_PROMPTS = [
  "O que é a Nullysh Forum?",
  "Quem é o Netty?",
  "Como usar o fórum?",
  "O que tem no Plano VIP?",
  "Como mandar uma mensagem direta?",
] as const;

type Intent = {
  keys: string[];
  answer: string;
};

const INTENTS: Intent[] = [
  {
    keys: [
      "o que é",
      "o que e",
      "nullysh",
      "forum",
      "fórum",
      "sobre",
      "propósito",
      "proposito",
      "para que",
      "pra que",
    ],
    answer: `A **Nullysh Forum** é a comunidade da Nullysh: um espaço colaborativo para criadores, founders e quem vive de digital.

**Propósito**
Conectar pessoas, compartilhar conhecimento e acelerar resultados com:
• feed social e discussões
• bate-papo e DMs

Também dá pra salvar publicações e acompanhar outros perfis.`,
  },
  {
    keys: [
      "netty",
      "dono",
      "dona",
      "fundador",
      "criador",
      "owner",
      "admin",
      "quem criou",
      "quem é o",
      "quem e o",
    ],
    answer: `O dono da Nullysh Forum é o **Netty**.

Ele é o fundador / admin da comunidade: cuida da visão do produto, da operação e da curadoria do que rola no fórum. Contas admin (como a dele) podem gerenciar **verificações** no Painel ADM e têm acesso VIP completo.

Se quiser falar com a comunidade em geral, use o **Bate-papo**. Para dúvidas de produto, pode me perguntar 😊`,
  },
  {
    keys: [
      "quando",
      "criada",
      "criado",
      "fundada",
      "fundado",
      "data",
      "ano",
      "história",
      "historia",
      "origem",
    ],
    answer: `A Nullysh Forum nasceu como o **espaço oficial de comunidade da Nullysh**.

O fórum começou como um protótipo em **2026**. Hoje, o foco está no feed, no bate-papo e nos perfis da comunidade.`,
  },
  {
    keys: [
      "como usar",
      "como funciona",
      "começar",
      "comecar",
      "tutorial",
      "guia",
      "navegar",
      "passos",
      "primeiros passos",
      "ajuda",
      "help",
    ],
    answer: `**Como usar a Nullysh Forum**

1. **Feed** — publique e interaja com posts da comunidade.
2. **Bate-papo** — participe das salas de chat ou envie mensagens diretas.
3. **Perfil** — personalize sua página e acompanhe outros membros.
4. **Salvos** — encontre as publicações que guardou.`,
  },
  {
    keys: [
      "vip",
      "plano",
      "assinatura",
      "preço",
      "preco",
      "pagar",
      "47",
      "premium",
    ],
    answer: `Contas que já têm **VIP** mantêm os recursos reservados, como alguns espaços do bate-papo, mais links no perfil e emojis personalizados. Não há opção de assinar pelo fórum nesta versão.`,
  },
  {
    keys: [
      "chat",
      "bate-papo",
      "bate papo",
      "mensagem",
      "mensagens",
      "canal",
      "sala",
      "direta",
      "dm",
    ],
    answer: `O **Bate-papo** tem:

• **Salas** da comunidade (\`#lobby\`, \`#ajuda\`, salas VIP…)
• **Diretas (DM)** — conversas entre dois membros

Salas reservadas continuam exigindo acesso VIP.`,
  },
  {
    keys: [
      "verifica",
      "selo",
      "verificado",
      "fake",
      "painel",
      "adm",
    ],
    answer: `**Verificação**
Peça o selo azul em **Perfil → Obter perfil verificado** (ou em Verificação). Admins revisam no **Painel ADM** para reduzir perfis fake.

**Painel ADM**
Só contas com role admin (ex.: Netty) veem a aba e aprovam/rejeitam solicitações.`,
  },
  {
    keys: [
      "perfil",
      "avatar",
      "banner",
      "bio",
      "link",
      "links",
      "foto",
    ],
    answer: `No **Perfil** você edita:

• nome, e-mail, bio e senha
• **avatar** e **banner** (com crop)
• interesses e objetivos
• **links** na bio (1 free / 6 VIP)
• exclusão de conta (exceto admin seed)

O perfil público fica em \`/app/u/[id]\` — estilo cartão Instagram, com selo se verificado.`,
  },
  {
    keys: ["oi", "olá", "ola", "hey", "hello", "bom dia", "boa tarde", "boa noite"],
    answer: `Oi! 👋 Sou a **Nullain**. Em que posso te ajudar sobre a Nullysh Forum hoje?`,
  },
  {
    keys: ["obrigad", "valeu", "thanks", "vlw"],
    answer: `Por nada! Qualquer dúvida sobre a Nullysh, o Netty ou como usar o fórum, é só chamar 🖤`,
  },
];

const FALLBACK = `Ainda estou aprendendo sobre isso, mas posso te guiar no essencial da **Nullysh Forum**:

• **Propósito** — comunidade para publicar e conversar
• **Dono** — **Netty**
• **Como usar** — sidebar: Feed, Bate-papo, Perfil e Salvos

Tente perguntar de outro jeito, ou use um atalho rápido. Exemplos:
“Quem é o Netty?”, “Como usar o fórum?”, “O que tem no VIP?”`;

function normalize(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .trim();
}

/** Gera resposta da Nullain a partir da pergunta do usuário. */
export function answerNullain(question: string): string {
  const q = normalize(question);
  if (!q) {
    return "Pode escrever sua dúvida — sobre o fórum, o Netty, VIP ou como navegar ✨";
  }

  let best: { score: number; answer: string } | null = null;

  for (const intent of INTENTS) {
    let score = 0;
    for (const key of intent.keys) {
      const k = normalize(key);
      if (q.includes(k)) score += k.length >= 6 ? 3 : 2;
    }
    if (score > 0 && (!best || score > best.score)) {
      best = { score, answer: intent.answer };
    }
  }

  return best?.answer ?? FALLBACK;
}

export function nullainMsgId() {
  return `nl_${Math.random().toString(36).slice(2, 9)}`;
}
