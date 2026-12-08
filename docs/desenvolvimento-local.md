# Desenvolvimento local do fórum

Execute na pasta do projeto, no PowerShell:

```powershell
npm.cmd run dev -- --hostname 127.0.0.1 --port 3101
```

Abra http://127.0.0.1:3101/login. Selecione **Membro** ou **Admin**, dê um nome opcional e entre. Cada perfil fica salvo neste navegador. Use **Trocar perfil de teste** para alternar sem apagar as alterações locais. Com o admin, o **Painel local** permite revisar solicitações de verificação fictícias. Não há convite, conta Google nem acesso a serviços externos para esse login. A porta separada evita misturar o armazenamento do navegador
com sessões de testes na porta 3000. Não é necessário apagar o `.env.local`,
usar Docker ou conectar o Supabase. Login real, pagamentos e sincronização entre
usuários não fazem parte desse modo.

Para um futuro teste de integração, use **outro projeto** Supabase (com dados
fictícios) e configure a URL, a chave anônima e
`NEXT_PUBLIC_NULLYSH_ENABLE_SUPABASE_DEV=true` em `.env.development.local`.
Reinicie o servidor após editar as variáveis. Não use chaves de produção.
A opção só afeta `next dev`, não builds de produção.

## Bate-papo e Salvos em pausa

Os dois recursos estão desativados em `src/lib/forum-features.ts` enquanto aguardam um redesenho. Os links antigos voltam para o feed. As telas anteriores estão em `legacy-view.tsx` nas pastas de cada rota para servir de referência, sem excluir conversas, posts salvos, tabelas ou serviços.
