# Mercado de bovinos — ambiente de teste PRIVADO

Não faz parte do site público (GitHub Pages) nem do build Astro. Dados 100 % sintéticos.

    cd apps/mercado-test && npm ci
    node --disable-warning=ExperimentalWarning seed.mjs                # cria .data/ com 15 anúncios fictícios + 3 contas
    MERCADO_TEST=1 node --disable-warning=ExperimentalWarning server.mjs   # http://127.0.0.1:4400/ (só local, noindex)
    npm test                                                           # 17 testes de API/segurança

Contas sintéticas (palavra-passe `teste-teste-123`): vendedor@teste.invalid, comprador@teste.invalid, admin@teste.invalid.
O servidor recusa arrancar sem `MERCADO_TEST=1` e só escuta em 127.0.0.1. Detalhes: `docs/mercado-privado.md`.
