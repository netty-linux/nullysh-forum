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
- Os nove testes locais do Neon e o build do Worker passaram. O workflow de PR está configurado no workspace e ainda não foi executado no GitHub.

## Preparação da produção com banco novo

A produção parte de um banco vazio e separado da homologação. O projeto Supabase antigo não está acessível e nenhum histórico será importado. Não use a conexão, os cookies ou os dados de teste da homologação no domínio público.

- O comando `node scripts/migrate-neon.mjs production` prepara o esquema do Better Auth e das funções sociais já implementadas. Use `NEON_PRODUCTION_MIGRATION_URL` para o banco `nullysh_forum_production` com `sslmode=verify-full` e configure `NEON_PRODUCTION_AUTH_SECRET` no ambiente de execução. O script confere o nome do banco também após conectar.
- O Hyperdrive de produção usa o papel restrito `nullysh_forum_worker`, cache de consultas desativado e TLS `verify-full`. O modo de produção do código usa o binding `NEON_PRODUCTION_DB`, os segredos `NEON_PRODUCTION_AUTH_SECRET`, `NEON_PRODUCTION_GOOGLE_ID` e `NEON_PRODUCTION_GOOGLE_SECRET`, e a URL de retorno `https://nullysh.com/api/auth/callback/google`. O domínio www deve redirecionar ao domínio principal antes de iniciar o login. A lista de acesso privado do fórum é aplicada no servidor. Contas extras de QA podem ser configuradas em `NEON_PRODUCTION_TEST_EMAILS`, separadas por vírgula.
- Ative `NULLYSH_NEON_PRODUCTION=1` no build somente depois de completar a busca de pessoas em Explorar e integrar perfis e configurações ao Neon e validar esses fluxos junto com o feed e os controles de acesso. O feed do Neon atual ainda é o da homologação.
- Preserve `NULLYSH_DISABLE_R2=1`, o catálogo KV e a integração Telegram. Antes de mesclar, valide duas sessões Google independentes, publicação e interação entre contas, acesso aos salvos da própria conta e o upload e a reprodução de vídeo sem R2.
