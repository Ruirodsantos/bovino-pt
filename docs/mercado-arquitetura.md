# Mercado / Anúncios — proposta de arquitetura (rascunho para decisão do Rui)

Estado: **protótipo local** (branch `review/mercado-17-racas`). Nada disto está em produção. Todos os pontos marcados *(a confirmar)* não foram verificados em fonte oficial e precisam de revisão antes de qualquer decisão.

## O que existe hoje
- Páginas `/mercado/` e `/criadores/` em 4 línguas, aditivas (a navegação ganhou um item «Mercado»).
- Em produção (build normal): **estado vazio honesto** + painel «Publicar anúncios: ainda não disponível». Não há dados, nem formulário funcional, nem recolha de dados pessoais.
- Em builds de teste com `PUBLIC_MERCADO_DEMO=1`: 8 anúncios **fictícios** (marcados «FICTÍCIO»), filtros, ordenação, detalhe, formulário curto, edição, marcar como vendido, retirar e denunciar. Tudo fica em `localStorage` do navegador; **nada é enviado**.
- Regras já aplicadas no protótipo: preço mostrado é sempre «preço pedido» (por cabeça, por lote ou sob consulta); raça «declarada pelo vendedor, não verificada» e nunca «verificada no SNIRA»; sem campos para brincos, NIF ou morada; deteção simples de padrões desse tipo no texto; consentimento e expiração (60 dias, no protótipo).

## Arquitetura mínima proposta para uso real (sem serviços pagos à partida)
O site é estático (GitHub Pages). Para anúncios reais é preciso um backend pequeno:
1. **API + base de dados**: função serverless (ex.: Cloudflare Workers/Pages Functions + D1 ou equivalente) *(a confirmar: limites e condições do plano gratuito no momento da decisão)*.
2. **Fotografias**: armazenamento de objetos (ex.: R2 ou equivalente) com redimensionamento no envio, remoção de metadados EXIF/GPS, limite de tamanho e número. *(a confirmar custos e limites)*
3. **Autenticação simples**: ligação mágica por email (sem palavras-passe) ou código de uso único; o anúncio fica associado a um token de gestão para editar/retirar/marcar vendido. Contacto mostrado = o que o vendedor escolher (email ou telefone), nunca obrigatório mostrar ambos.
4. **Moderação**: estado `pendente → publicado`, fila de revisão manual no início, motivos de rejeição, registo de decisões.
5. **Antispam**: desafio sem rastreio (ex.: Turnstile ou equivalente) *(a confirmar)*, limite de anúncios por contacto/dia, bloqueio de links e padrões de identificadores no texto.
6. **Ciclo de vida**: expiração automática (ex.: 60 dias), renovação por link, «vendido» e «retirado» visíveis para o público durante pouco tempo e depois apagados.
7. **Denúncia**: botão em cada anúncio, com fila para o administrador.
8. **Segredos**: nenhuma credencial no repositório nem no browser; variáveis de ambiente no serviço escolhido.

## RGPD e deveres a rever antes de aceitar anúncios reais *(com jurista; não é aconselhamento jurídico)*
- Responsável pelo tratamento, base de legitimidade (consentimento/execução do serviço), finalidade, prazo de conservação, direitos de acesso e apagamento, subcontratantes e transferências.
- Minimização: só raça declarada, categoria, idade, preço pedido, localização por concelho, contacto escolhido, fotografias próprias. Não recolher NIF, brincos, morada exata.
- Plataforma que aloja conteúdo de terceiros: avaliar as obrigações do Regulamento (UE) 2022/2065 (Serviços Digitais) para mecanismos de notificação e ação, termos e condições claros, e as regras do comércio eletrónico *(a confirmar o enquadramento aplicável)*.
- Condições gerais: sem intermediação, sem pagamentos, sem garantia sanitária, texto de exclusão de responsabilidade.
- Cumprimento sanitário e de circulação: o site remete para a DGAV (SNIRA, guias de circulação) e **não** verifica nem afirma verificar o SNIRA.
- Lei da publicidade e das práticas comerciais aplicáveis a anúncios de animais vivos *(a confirmar)*.

## Estratégia de adesão (sem scraping nem contactos diretos)
- Não copiar anúncios do Facebook/OLX nem recolher contactos; não contactar grupos ou criadores nesta fase.
- Convidar voluntariamente: conteúdo editorial útil (fichas, guia do criador), páginas das associações, e propostas aos administradores dos grupos **através dos canais públicos deles e com o seu acordo**, respeitando as regras de cada plataforma.
- Diferenciação face à e-Exploração (Ruralbit) e ao OLX: especialização por raça autóctone, informação rigorosa e fontes, facilidade para quem trabalha no terreno (telemóvel), apoio aos pequenos criadores.

## Fora de âmbito (por decisão do Rui)
Checkout, pagamentos, intermediação, publicações reais, recolha de dados pessoais em produção.

## Decisões que ficam para o Rui
1. Avançar ou não com backend real (e em que serviço).
2. Quem modera e com que regras.
3. Revisão jurídica prévia (RGPD, serviços digitais, comércio de animais vivos).
4. Nome e texto legal («Mercado» é provisório).
