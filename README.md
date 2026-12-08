# Prumo — Cockpit de Gestão e Educação Financeira Pessoal (PWA)

Aplicação web progressiva (PWA) de uso individual, em português do Brasil, construída com **TypeScript, React, Vite, IndexedDB e Service Worker**. Projetada para rodar 100% localmente no navegador (inclusive em modo avião após a primeira carga) e pronta para hospedagem estática em HTTPS (como Netlify).

> **Privacidade:** Todos os dados financeiros ficam armazenados exclusivamente no IndexedDB do seu aparelho. O repositório e o modo de demonstração utilizam apenas dados sintéticos fictícios.

---

## Como começar em 3 passos (usuário final)

1. **Instalar pelo Chrome:** Abra o endereço HTTPS do aplicativo no Google Chrome (computador ou Android) e clique em **Instalar aplicativo** na barra de endereço (ou no menu `⋮ → Instalar Prumo` / `Adicionar à tela inicial`).
2. **Importar seu plano local:** Na primeira tela, toque em **Importar meu plano**, selecione seu arquivo JSON local (`financas-pessoais/inicial`), revise a prévia dos totais e das pendências e confirme.
3. **Guardar seu primeiro backup:** Após conferir o primeiro fechamento, abra **Configurações → Exportar backup JSON** e salve o arquivo em uma pasta pessoal protegida. (A instalação como PWA melhora o uso off-line, mas não gera backup automático em nuvem.)

---

## Execução local e testes automatizados

```bash
# Instalar dependências
npm install

# Rodar suíte completa de testes automatizados (27 casos de aceitação + invariantes)
npm test

# Verificação estrita de tipos TypeScript
npm run typecheck

# Executar em desenvolvimento
npm run dev

# Gerar build de produção (estático + manifesto PWA + Service Worker)
npm run build

# Visualizar build compilado localmente
npm run preview
```

---

## Publicação estática no Netlify (Plano Gratuito / Free Tier)

O projeto é **100% compatível com o plano gratuito do Netlify** (site estático puro, zero Functions, zero Edge Functions, zero bancos externos e zero consumo de créditos de servidor).

Já estão configurados `netlify.toml` (para Git CD / CLI) e `public/_redirects`, `public/_headers` e `public/robots.txt` (para que até mesmo o **Netlify Drop** arrastando a pasta `dist/` funcione de forma idêntica):

- **Node fixado (`NODE_VERSION = "22"`):** evita falhas de build por versões antigas de Node no ambiente de CI.
- **Fallback SPA (`/* → /index.html`):** suportado em `netlify.toml` e `public/_redirects`.
- **Privacidade e não indexação:** `X-Robots-Tag: noindex, nofollow` e `robots.txt` evitam indexação da URL pública em buscadores. Como o plano gratuito não inclui proteção por senha, a segurança se apoia no fato de **nenhum dado financeiro pessoal existir no repositório ou no build** — tudo fica restrito ao IndexedDB local de cada aparelho.
- **Economia de banda e cache PWA:** fontes empacotadas apenas nos subconjuntos `latin`/`latin-ext` (`.woff2`), cache imutável (`max-age=31536000, immutable`) em `/assets/*` e `no-cache` em `/index.html`, `/sw.js`, `/registerSW.js` e `/manifest.webmanifest`.
- **CSP estrita (`connect-src 'self'`):** bloqueia qualquer envio de dados a domínios externos.

### Como publicar no Netlify gratuito
- **Opção A (Git contínuo):** envie o repositório para GitHub/GitLab/Bitbucket (sem arquivos privados — protegidos pelo `.gitignore`) e conecte no Netlify. O `netlify.toml` configura build e publicação automaticamente.
- **Opção B (Manual / Netlify Drop):** rode `npm run build` localmente e arraste a pasta `dist/` em `https://app.netlify.com/drop` (o HTTPS é automático e já habilita a instalação PWA no Chrome).

---

## Arquitetura do projeto

- `src/domain/` — Motor de cálculos 100% puro e testável, desacoplado de React e armazenamento:
  - `money.ts`: centavos inteiros assinados, parser decimal brasileiro, arredondamento explícito, distribuição exata de parcelas e pontos-base (bp).
  - `date.ts`: datas civis (`AAAA-MM-DD`) e competências (`AAAA-MM`) em `America/Sao_Paulo` sem deslocamento UTC.
  - `importer.ts`: validação rigorosa UTF-8, idempotência, mesclagem por `revisaoPlano` e backup completo versionado.
  - `cards.ts`: faturas fechadas/abertas/média/incompletas, cobertura de recorrências (`incluida`, `nao_incluida`, `a_conferir`, `media_total`), fila de revisão de parcelamentos antigos e detalhamento de grupos.
  - `cashflow.ts`: saldo real sem limite, regra de virada de dezembro, projeção de 6 a 12 meses, cenários, "Quanto cabe gastar hoje" prudente, envelope semanal, provisões anuais, renda extra e simulador "Cabe comprar?".
  - `loans.ts`: simulação de folha, histórico de DDC, comparador de propostas e motor Price com amortização extra.
  - `assistant.ts`: diagnóstico determinístico por regras locais verificáveis e glossário educativo contextual.
  - `actions.ts`: mutações puras com idempotência, desfazer, transferências vinculadas, exportação CSV e lembrete `.ics`.
- `src/storage/db.ts` — IndexedDB com bancos isolados para uso pessoal e modo demonstração, verificação otimista contra conflito entre abas via `BroadcastChannel` e tratamento explícito de `QuotaExceededError`.
- `src/pages/` e `src/components/` — Interface responsiva (360 px a 1920 px), temas Claro e Escuro dedicados, modo privacidade, Modo Recuperação, gráficos SVG acessíveis com tabela equivalente e navegação por teclado.

---

## Roteiro de teste no Chrome (computador e Android)

### Chrome no computador
1. Acesse o build em HTTPS (ou `http://127.0.0.1:4173` em `npm run preview`).
2. Abra **Experimentar com dados fictícios** e confirme que o aviso "Modo Demonstração" aparece no topo.
3. No DevTools → **Application → Manifest** e **Service Workers**, verifique manifesto válido, ícones `192`/`512`/`maskable` e Service Worker ativo.
4. Clique no ícone de instalação da barra de endereço do Chrome e abra o Prumo pelo atalho instalado (modo standalone).
5. No DevTools → **Network**, marque **Offline**, recarregue a página e registre uma compra rápida em **Registrar**. Verifique que o valor persiste após recarregar off-line, que **Exportar backup JSON** funciona e que nenhuma requisição de rede contém dados financeiros.
6. Abra uma segunda aba na mesma origem, altere um dado e confirme a sincronização sem duplicidade.
7. Navegue por teclado (`Tab`, `Shift+Tab`, `Enter`, `Escape`) e alterne entre tema claro, tema escuro e modo privacidade.

### Chrome no Android
1. Acesse o endereço HTTPS do aplicativo no Chrome do Android.
2. Toque em **Instalar aplicativo** (ou menu `⋮ → Adicionar à tela inicial → Instalar`).
3. Abra o Prumo pelo ícone na tela inicial e confirme a abertura em tela cheia (`standalone`) e a barra inferior com 4 abas + botão **Registrar** ao alcance do polegar.
4. Ative o **Modo Avião**, abra novamente o aplicativo, registre um gasto comum em até 10 segundos e confirme que o saldo e o envelope semanal de Alimentação atualizam e permanecem salvos.
5. Em **Configurações**, exporte um backup JSON e teste **Sair da demonstração** para confirmar isolamento total antes de importar seu plano pessoal.
