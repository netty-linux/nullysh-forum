# Moderação de imagens em posts

## Caminho do conteúdo

O fórum valida a sessão e o estado da conta antes da moderação. Imagens novas de posts remotos aceitam PNG, JPEG e WebP estáticos, com até 4 MiB, sem URL externa. Há limites de dimensão (até 4.096 px por lado e 12 Mi pixels no total) e até seis tentativas por conta por minuto. A camada do servidor verifica o formato e só grava os mesmos bytes enviados para classificação após aprovação. A imagem fica em uma área privada e seu identificador é registrado no banco. Somente o dono ou um membro ativo com permissão de ver um post que usa a imagem pode requisitá-la.

GIFs e formatos animados ou externos não são aprovados por este fluxo. Comentários, avatares, capas, vídeos, links/texto e mídia antiga não são reclassificados por esta funcionalidade. Sem um backend de moderação ativo, o ambiente fictício local não publica novos posts com foto, em vez de aprovar sem análise. A foto pode ser recortada no editor e fica no rascunho se a publicação falhar; removê-la permite publicar o texto. Posts já publicados não são removidos nem reclassificados. O ambiente local não chama provedores externos. Os testes do servidor simulam os resultados.

A análise automática é um filtro, não uma garantia: conteúdo sexual, nudez, mutilação, corpos e violência gráfica podem ser classificados incorretamente. Prepare antes do lançamento denúncia, revisão humana, recurso e tratamento separado para materiais que não podem ser enviados ao classificador. Não copie material proibido para testes, logs ou filas do fórum.

## Ativação intencional no ambiente remoto

1. Teste a migração de segurança em staging, com usuários e dados fictícios (não no banco original indisponível), incluindo regras de leitura do post e Storage privado, e confirme cookies em navegadores reais.
2. Estabeleça tratamento, privacidade e resposta às denúncias conforme aplicável. Obtenha autorização da organização para o [classificador infantil especializado da OpenAI](https://developers.openai.com/api/docs/guides/csam-classifier); siga o fluxo de entrada aprovado pelo provedor, inclusive a instrução de não enviar material reconhecidamente ilegal e o processo de revisão/escalonamento da organização. A classificação não substitui obrigações de reporte. Sem um processo aprovado, mantenha novas imagens remotas desativadas.
3. Configure no servidor, nunca com prefixo NEXT_PUBLIC, no repositório ou em logs: SUPABASE_SERVICE_ROLE_KEY, NULLYSH_OPENAI_CHILD_SAFETY_API_KEY (organização aprovada para o classificador especializado) e OPENAI_API_KEY (para [moderação geral](https://developers.openai.com/api/docs/guides/moderation)). Além delas, são necessárias as configurações normais do projeto Supabase.
4. Depois de confirmar a configuração e o tratamento de imagens pelos provedores, ative NULLYSH_ENABLE_APPROVED_IMAGE_MODERATION=true. O classificador especializado recebe primeiro. Resultados positivos, inesperados ou indisponíveis não são encaminhados à moderação geral, nem enviados ao Storage.
5. Valide em staging no ambiente Next/Cloudflare real com imagens benignas e respostas negativas simuladas. Faça alerta para indisponibilidade, volume e falsos positivos. Não coloque conteúdo de imagem, classificação individual nem chaves em logs. Defina retenção para uploads aprovados abandonados, sem excluir objetos que ainda estão ligados a posts.

Dados de testes: node --test tests/unit/media-moderation.test.cjs. Não usa chave, upload externo ou conta real.
