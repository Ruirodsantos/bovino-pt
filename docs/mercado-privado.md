# Mercado de bovinos — ambiente de teste privado (Ronda 6)

**Estado:** funcional em teste privado, com dados sintéticos. **Não está ligado ao site público** e a página pública `/mercado/` continua sem formulário, anúncios ou registo (há um teste que o garante: `test_dist_has_no_private_market`).
Código: `apps/mercado-test/` (Node 22, `node:sqlite`, `sharp`; sem serviços pagos nem contas externas).

## O que funciona (testado)
| Área | Implementado |
|---|---|
| Pesquisa | filtros por tipo (vendo/procuro), raça (17 autóctones + outra raça pura + cruzado), distrito/região, sexo, aptidão, idade, peso vivo, preço, nº de animais do lote, texto; 5 ordenações; paginação; pesquisas guardadas |
| Conta | registo com consentimento, verificação de email (em teste: caixa de saída de desenvolvimento), sessão por cookie HttpOnly/SameSite=Strict, perfil, exportar dados (JSON), apagar conta + anúncios + ficheiros |
| Anúncios | rascunho → publicar → editar → pausar → vendido → retirar → apagar; só publica com ≥1 fotografia; campos da ronda 6 (raça, sexo, idade, peso vivo + unidade, lote, aptidão, regime, livro genealógico, estado sanitário *declarado*, localização, preço por cabeça/lote/sob consulta, negociável, descrição, contacto escolhido) |
| Imagens | JPG/PNG/WebP até 8 MB, ≥400×300, máx. 8; validação por descodificação (não pela extensão); re‑codificação para WebP ≤1800 px que **remove EXIF/GPS**; capa, reordenar, remover, pré‑visualização |
| Social | favoritos, partilha (Web Share/cópia de ligação), mensagens na plataforma, denúncias |
| Moderação | fila de denúncias; arquivar / remover anúncio / suspender conta (só admin) |
| Privacidade | sem brincos completos, telefones, emails ou ligações em texto livre (rejeitados no servidor); email/telefone só a utilizadores verificados, a pedido, conforme o contacto escolhido; descrição escrita com `textContent` |

## Segurança (verificada nos testes)
Autorização por dono em **todas** as rotas de escrita (conta B recebe 403 em editar/pausar/apagar/imagens/ordem de A); CSRF (cabeçalho `X-Mercado` + verificação de `Origin`); scrypt com sal; resposta de login com custo constante; *rate limiting* (login por IP e por email, registo, anúncios, uploads, mensagens, denúncias, pedidos de contacto); corpo JSON ≤64 KB; CSP restritiva sem scripts/estilos inline; `X-Robots-Tag: noindex`; SQL parametrizado (teste com injeção); XSS testado em browser real (`<img onerror>` na descrição não executa); servidor recusa arrancar sem `MERCADO_TEST=1` e só escuta em 127.0.0.1.
Testes: `npm test` (17, API com 2 contas sintéticas) + teste em browser real desktop/mobile (publicar, editar, XSS, 403 entre contas, mensagem, favoritos, sem pedidos externos, sem overflow horizontal em 390 px).

## Limitações conhecidas do teste
- Imagens do seed são **geradas** (ilustrações com legenda “EXEMPLO FICTÍCIO”), não fotografias; a qualidade visual real depende das fotografias dos anunciantes.
- *Rate limiting* e sessões em memória/SQLite local: num serviço real são precisos armazenamento partilhado (Redis ou equivalente) e HTTPS (cookie `Secure`).
- Email real (transacional), recuperação de palavra-passe, 2FA e anti‑bot (CAPTCHA) **não** estão feitos.
- Mensagens sem notificação por email; sem leitura/estado de conversa; sem alertas de pesquisas guardadas.
- Sem varrimento antivírus/moderação automática de imagens; sem backups.
- Texto de termos e privacidade é **marcador de teste**, não texto jurídico.

## Para lançar (por fazer — fora do que posso resolver sozinho)
1. **Alojamento persistente** à parte do GitHub Pages (Pages é estático). Opções: VPS/PaaS com Node + disco ou Postgres e armazenamento de objetos. O esquema (`schema.sql`) é portável para PostgreSQL. *Não foi contratado nada.*
2. **Enquadramento legal a confirmar com profissionais/entidades (não é aconselhamento jurídico):** obrigações perante a DGAV (identificação e circulação de bovinos; se anunciar animais implica algum registo/aviso), ANACOM/regras de comércio electrónico e serviços da sociedade da informação (informações do prestador, termos, responsabilidade por conteúdos de terceiros, mecanismo de notificação e retirada), RGPD (base legal, política de privacidade, registo de tratamento, prazos de retenção, direitos de acesso/eliminação — exportar/apagar já existem —, subcontratantes, eventual DPO/AIPD), consumidor/preços e, se vier a haver pagamentos, regras de pagamentos. Rui quer evitar licenciamentos: a arquitetura é **só classificados e contacto direto**; **sem** intermediação de animais, pagamentos ou transporte — convém validar que isto se mantém fora de qualquer regime que exija licença.
3. Decisões de produto: nome público vs. exploração, verificação de anunciante (ex.: NIF/número de exploração só internamente e nunca público), política de animais com brincos (nunca públicos), moderação humana (quem, horário, prazos).
4. Email transacional, domínio/subdomínio, HTTPS, CAPTCHA, monitorização, backups, plano de resposta a incidentes.

## Custos (categorias; valores **não verificados**)
Alojamento (app + base de dados), armazenamento de imagens, email transacional, domínio/TLS, anti‑bot, monitorização/backups, tempo de moderação, apoio jurídico/RGPD inicial. Pedir orçamentos/preços atuais antes de decidir; nada foi contratado.

## Como ver
Local: ver `apps/mercado-test/README.md`. Não há URL de pré‑visualização pública (por desenho: tem de ficar privado e não indexável). A interface foi inspecionada por capturas de ecrã em desktop (1366 px) e mobile (390 px).
