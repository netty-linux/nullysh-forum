# Homologação do fórum com Neon

O Worker de homologação usa o arquivo de configuração exclusivo wrangler.staging.jsonc e o banco nullysh_forum_staging. As tabelas são inicializadas sem publicações fictícias. O banco usa a conexão Hyperdrive com cache de consultas desativado, pois o feed e as notificações dependem da sessão.

Homologação publicada em https://nullysh-forum-staging.ngdigitalsuporte.workers.dev.

## Build e deploy

No PowerShell, defina NULLYSH_NEON_STAGING=1 para o build. Use exclusivamente a configuração de homologação nos comandos do Cloudflare.

    $env:NULLYSH_NEON_STAGING = "1"
    $env:NEXT_PUBLIC_SUPABASE_ANON_KEY = " "
    npx opennextjs-cloudflare build --config wrangler.staging.jsonc
    npx wrangler deploy --config wrangler.staging.jsonc

Configure os segredos NEON_STAGING_ORIGIN, NEON_STAGING_AUTH_SECRET, NEON_STAGING_GOOGLE_ID e NEON_STAGING_GOOGLE_SECRET no Worker de homologação. Cadastre no cliente OAuth de teste a URL de retorno no formato https://nullysh-forum-staging.ngdigitalsuporte.workers.dev/api/auth/callback/google. Autorize as duas contas de QA no consentimento se o cliente estiver no modo de teste.

Antes de um primeiro deploy em outro ambiente, rode node scripts/migrate-neon-staging.mjs com NEON_STAGING_MIGRATION_URL apontando para o banco dedicado e NEON_STAGING_AUTH_SECRET configurado. A migração rejeita URLs que não apontem para nullysh_forum_staging com sslmode=verify-full.

## Validação com duas contas

1. Abra a homologação em dois perfis de navegador separados e autentique as contas A e B com Google.
2. Publique um texto com A. Em B, aguarde a atualização do feed, confirme a autoria de A, curta e comente.
3. Confira a interação e a notificação na conta A. Salve o post com B e confirme que ele aparece em Salvos de B e não em Salvos de A.
4. Saia de B e confirme que abrir o feed volta para o login. A deve continuar na sessão que já estava aberta.
5. Registre data, URL e resultado de cada passo antes de planejar a troca de produção.

A suíte local executa com npm test --prefix tests/neon-sandbox. O workflow de PR executa essa suíte com PostgreSQL em memória.

### Resultado em 8 de dezembro de 2026

- Duas contas Google acessaram a homologação em sessões separadas.
- RUBY publicou “Teste Neon QA 0812 — publicação de homologação entre duas contas.” e ANARKOM visualizou o post, curtiu e comentou.
- RUBY recebeu notificações de curtida e comentário. O post salvo por ANARKOM apareceu somente nos Salvos dessa conta.
- Ao sair da conta ANARKOM pelo botão Sair, a janela anônima retornou ao login e RUBY continuou autenticada.
- Os nove testes locais do Neon e o build do Worker passaram. O workflow de PR registra o resultado dos testes e do build de homologação nos checks do GitHub.
