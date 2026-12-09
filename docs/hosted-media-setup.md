# Credenciais de mídia no Worker candidato

Esta etapa prepara a configuração; ainda não libera anexos de posts no Neon.
O armazenamento e a publicação dos anexos precisam ser migrados do Supabase,
e o fluxo completo precisa passar em homologação antes de publicar.

## Acessos necessários

- OpenAI: uma chave de projeto para moderação geral e acesso de uma organização
  aprovada ao [classificador especializado](https://developers.openai.com/api/docs/guides/csam-classifier).
  Uma assinatura do ChatGPT não configura esse acesso para o fórum.
- Giphy: uma chave de API do [portal de desenvolvedores](https://developers.giphy.com/).
  O catálogo do fórum aceita somente resultados classificados como G e URLs do CDN oficial.

## Onde salvar

No Cloudflare, abra Workers & Pages → `nullysh-forum-neon-qa` → Settings →
Variables and Secrets. Adicione as seguintes entradas como **Secret**:

| Nome | Conteúdo |
| --- | --- |
| `OPENAI_API_KEY` | Chave de moderação geral do projeto do fórum |
| `NULLYSH_OPENAI_CHILD_SAFETY_API_KEY` | Chave com acesso aprovado ao classificador especializado |
| `GIPHY_API_KEY` | Chave do catálogo oficial |

Não envie valores por chat, não os inclua no Git e não reutilize credenciais
do ambiente que executa o build. Em produção, o leitor de configuração usa
somente os bindings do Worker; uma falha de leitura mantém o serviço indisponível.

As ativações `NULLYSH_ENABLE_APPROVED_IMAGE_MODERATION=true` e
`NULLYSH_ENABLE_GIF_CATALOG=true` são independentes. Só ative a primeira quando
o fluxo Neon estiver concluído e o acesso especializado estiver confirmado.
A ausência de chave ou de ativação mantém o recurso indisponível.

Depois da configuração, valide com imagens sintéticas benignas e as duas contas
de teste. Simule resultados de rejeição e indisponibilidade nos testes automatizados.
Não publique em `nullysh.com` apenas porque a CI ficou verde: também precisam
passar a aprovação, publicação, leitura e isolamento entre contas na candidata.
