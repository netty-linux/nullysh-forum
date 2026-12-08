# Prévia isolada do Nullysh Forum

A prévia roda na porta 3102, com tabelas e publicações fictícias. O fórum da porta 3101 e suas variáveis ficam fora deste ambiente.

```powershell
npm.cmd --prefix tests/neon-sandbox ci
npm.cmd --prefix tests/neon-sandbox test
node --env-file=tests/neon-sandbox/.env.local tests/neon-sandbox/server.mjs
```

Os testes executados sem variáveis usam PostgreSQL em memória. A prévia visual usa as credenciais do Neon e do Google no arquivo local. Abra [login](http://localhost:3102/login) ou [cadastro](http://localhost:3102/register). A rota `/app` exibe o feed em cards do fórum e permite publicar texto público, curtir, comentar, repostar e salvar posts com a conta Google de teste. A página `/app/saved` mostra os salvos da conta enquanto ela puder ver cada publicação. As interações seguem as mesmas regras de visibilidade do post.

## Neon e Google de teste

Use um projeto Neon separado, com um banco vazio chamado `nullysh_sandbox`. Use a conexão direta com `sslmode=verify-full`. No Google Cloud, use um cliente OAuth do tipo Aplicativo da Web exclusivo para o teste, com o callback `http://localhost:3102/api/auth/callback/google`. Se a tela de consentimento estiver no modo de teste, inclua a conta de teste na lista de usuários autorizados.

Crie `tests/neon-sandbox/.env.local` com estas chaves, substituindo cada valor localmente. O arquivo é ignorado pelo Git.

```dotenv
NEON_SANDBOX_DATABASE_URL=
NEON_SANDBOX_AUTH_SECRET=
NEON_SANDBOX_GOOGLE_ID=
NEON_SANDBOX_GOOGLE_SECRET=
```

Gere o segredo do Better Auth localmente com `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Da raiz do repositório, inicie com `node --env-file=tests/neon-sandbox/.env.local tests/neon-sandbox/server.mjs`. A prévia cria as tabelas de autenticação e o esquema do feed no banco dedicado. Toda conta Google da prévia recebe o papel inicial de membro.

## Conferência do retorno

Abra `/login` e entre com a conta Google de teste. Ao retornar a `/app`, devem aparecer os posts públicos de teste para uma conta membro, incluindo novas publicações de texto. Use o botão Sair para testar o login em uma sessão nova. Repita por `/register` em outra sessão do navegador. Para conferir o cadastro de uma conta nova, use outra conta Google de teste autorizada.

Os testes locais também exercitam as regras de VIP, autor, admin, conta suspensa e visitante, além da proibição de escrita pelo papel que consulta o feed.
