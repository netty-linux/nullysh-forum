# MVP local: Explorar e Configurações

O trabalho e a validação desta etapa ficam no checkout do Windows. Não requerem deploy, novo banco, Docker nem reativação do Supabase antigo.

## Explorar
- Sem consulta: fotos que já existem no acervo permitido viram uma grade; texto e GIFs ficam em conversas. O Explorar não reproduz GIF automaticamente nem carrega URLs arbitrárias de terceiros. Sem fotos no acervo, a seção não é preenchida com exemplos inventados.
- Com busca: Tudo, Posts, Pessoas e Ferramentas. Ferramentas apenas indexa links que usuários compartilharam em posts elegíveis; não faz scraping nem baixa prévias das páginas. Filtros de mídia, idioma, período e ordem se aplicam às publicações e às fontes dos links, não aos perfis.
- O idioma da publicação é uma estimativa local limitada a português, inglês e espanhol. Textos curtos/ambíguos ficam como não identificados; Todos não exclui nenhum idioma. Meus idiomas usa as escolhas em Preferências, ou os idiomas do navegador quando não há escolhas compatíveis.
- O navegador guarda consulta, categoria, filtros, lote e posição ao abrir um resultado. O índice é do acervo local/carregado, não uma busca global de servidor.

## Configurações
- Preferências de conteúdo e dados de teste ficam por perfil neste navegador. O tema vale para o fórum neste navegador. Preferências não são mecanismos de autorização do servidor.
- A abertura pública exigirá validar privacidade real, recuperação e verificação de e-mail, 2FA, sessões remotas, exclusão/desativação de conta, regras e operação de moderação (incluindo retorno ou recurso). Não apresentar como operacionais opções que dependem de um serviço ainda não configurado.
- Fotos novas continuam sem publicar no modo local enquanto a moderação não estiver ligada. Use os dados sintéticos dos testes do Explorar para verificar a grade sem abrir exceção na publicação.

## Testar manualmente
No checkout, execute `npm.cmd run dev`, abra o endereço localhost que o Next exibir e entre com um perfil fictício. Abra Explorar pelo dock, e Configurações pelo menu de conta. Não use publicações ou contas reais como dados de teste.
