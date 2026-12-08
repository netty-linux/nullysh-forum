# Testes locais do fórum

```sh
npm ci
npx playwright install chromium
npx playwright test
```

O Playwright inicia uma cópia descartável dos arquivos do app em `127.0.0.1:4179`, sem arquivos de ambiente do projeto, sem bindings Cloudflare, sem acesso ao Supabase e sem reutilizar servidores ativos. Fontes externas são substituídas por fontes locais no servidor de teste. Cada teste tem seu próprio perfil de navegador e bloqueia conexões fora da origem de loopback. Não use contas, mídia ou dados de produção nas fixtures.

Para usar um Chromium já instalado, defina `NULLYSH_TEST_CHROMIUM_EXECUTABLE` com o caminho absoluto do executável antes de rodar a suíte. As cópias geradas ficam na pasta temporária do sistema (`nullysh-e2e-*`); o Playwright controla o servidor de teste, sem parar o servidor de desenvolvimento. Ao encerrar normalmente, o runner remove a cópia e desvincula o atalho para as dependências instaladas. Se o processo for finalizado à força, a cópia temporária pode ficar no disco. A CI roda a mesma suíte nas PRs e não faz deploy.
