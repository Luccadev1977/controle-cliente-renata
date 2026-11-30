# Controle Cliente Renata

Portal de atendimento jurídico em um único domínio. A página `/` recebe os cadastros, `/admin` apresenta o login e o painel privado, e `/privacidade` apresenta a minuta da política do escritório.

**[Acessar o sistema publicado](https://controle-cliente-renata.vercel.app)** · [Acesso pelo GitHub Pages](https://luk41400.github.io/controle-cliente-renata/)

O GitHub Pages redireciona automaticamente para a aplicação completa na Vercel, inclusive sem JavaScript. Ele publica somente a branch `gh-pages`, gerada da pasta `github-pages`, sem APIs, banco de dados ou credenciais. A configuração `github-pages/vercel.json` impede deploys dessa branch estática na Vercel; a aplicação Next.js continua sendo publicada normalmente pela `main`.

Para atualizar apenas essa página estática após salvar suas alterações na `main`, use `git subtree push --prefix=github-pages origin gh-pages`. A origem configurada em **Settings → Pages** é `gh-pages` / `(root)`.

## Funcionalidades

- Cadastro público com documentos opcionais, tipo de caso Administrativo ou Judicial obrigatório, CPF validado quando preenchido e confirmação após a gravação. Reenvios com o mesmo identificador e conteúdo são idempotentes.
- Login por OAB, UF e senha com Supabase Auth. A associação com a conta de autenticação é consultada pelo servidor. As operações administrativas usam a sessão do advogado e respeitam RLS.
- Indicadores do banco, busca parcial por nome, filtros por status e período, ordenação e páginas de 12 registros.
- Painel lateral com todos os dados, edição com controle de versão, status, observações com autoria e histórico. As alterações e a auditoria são gravadas na mesma transação.
- Fotografias privadas com pré-visualização, recorte e processamento sem EXIF, além de arquivamento, restauração e exclusão condicionada à liberação individual de retenção.
- Fotografia opcional no cadastro inicial, prévia contínua com controles circulares e andamento livre, persistente e editável. Veja o [roteiro de foto e andamento](docs/foto-andamento.md) antes de publicar esta atualização.
- Telefone / WhatsApp opcional no cadastro e nos detalhes privados, edição com autorização e link de conversa somente para celular válido. Consulte o [roteiro de telefone e suas verificações](docs/telefone-whatsapp.md).
- Data de nascimento opcional em formato brasileiro, com calendário, e status privado de disponibilização de acesso ao Meu INSS, sem armazenamento de credenciais. Esta atualização depende da [migração manual de nascimento e INSS](docs/nascimento-meu-inss.md).
- Interface em português, com layout para computador e celular, foco visível e navegação por teclado.

## Executar localmente

Requisitos de desenvolvimento: Node.js 24, npm e um Supabase de teste configurado conforme o [guia de implantação](docs/implantacao.md).

Para atualizar uma instalação existente, siga o [roteiro da atualização de clientes](docs/atualizacao-clientes.md). Ele identifica a migração incremental, a configuração do Storage e a rotina de recuperação de arquivos. A publicação desta atualização aguarda a confirmação da aplicação da migração em produção.

```powershell
npm ci
Copy-Item .env.example .env.local
# Preencha .env.local conforme o guia de implantação.
npm run dev
```

Abra [http://localhost:3000](http://localhost:3000). Use o endereço exato configurado em `APP_ORIGIN`. A rota `/admin` mostra o login quando não existe sessão. A confirmação de cadastro depende da conexão com o Supabase e da migração aplicada.

## Verificações

O [diagnóstico de origem e sessões](docs/origem-e-sessoes.md) descreve as origens autorizadas, a renovação segura, a compatibilidade de cookies antigos e os testes de regressão. As suítes de integração são executadas sequencialmente porque iniciam instâncias locais da aplicação e bancos descartáveis.

```powershell
npm run typecheck
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

`npm test` verifica a validação e executa a migração em PostgreSQL local descartável com PGlite. A estrutura de teste replica os metadados fornecidos, com papéis e sessões simulados no PostgreSQL. Os testes de navegador cobrem o formulário e as recusas reais do servidor sem credenciais. O painel autenticado é exercitado no navegador com respostas simuladas. O roteiro do guia cobre a homologação com o Supabase Auth e a Data API reais.

## Estrutura do código

| Pasta | Conteúdo |
| --- | --- |
| `src/app` | Rotas, APIs e estilos Tailwind CSS |
| `src/components` | Formulário público, login, painel e detalhes |
| `src/lib` | Validação compartilhada, tipos, sessão e integração Supabase |
| `supabase` | Inspeção, relatório, migração incremental e estrutura exclusiva de testes |
| `tests` | Testes de validação, banco e navegador |

O projeto usa Next.js com App Router, TypeScript, Tailwind CSS, Supabase PostgreSQL, Supabase Auth e Supabase Storage. O nome exibido é Advocacia Rodrigues e Alves. O [guia de implantação](docs/implantacao.md) detalha a configuração, o primeiro advogado, a publicação pelo GitHub e pela Vercel, a homologação e os backups.

