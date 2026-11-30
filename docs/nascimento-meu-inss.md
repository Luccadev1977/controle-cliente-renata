# Data de nascimento e acesso ao Meu INSS

Implementação desenvolvida na branch `codex/nascimento-meu-inss`. O responsável confirmou em 30/11/2026 a execução manual da migração em produção e a inspeção pós-migração com `Success. No rows returned — 0 rows`. A publicação foi autorizada na `main`, preservando o histórico e utilizando o projeto Vercel existente. O deploy e a aplicação não executam migrações.

## Modelo e privacidade

- `public.adv_clientes.data_nascimento`: `DATE`, nullable, sem valor padrão. O cadastro inicial aceita vazio. A interface apresenta DD/MM/AAAA e calendário nativo; a API envia YYYY-MM-DD. A exibição usa componentes da data, sem converter nascimento em timestamp. Datas inexistentes ou posteriores ao dia atual em São Paulo são recusadas no servidor e no banco.
- `public.adv_clientes.acesso_meu_inss`: `TEXT`, nullable, sem valor padrão. `NULL` representa “Não informado”; `pendente`, “Acesso pendente”; `disponibilizado`, “Acesso disponibilizado pelo cliente”. É um seletor privado, sem campo livre ou senha. O cadastro público recusa tentativas de definir esse status, e as RPCs de cadastro também o recusam.
- A leitura privada continua exigindo perfil autorizado e sessão válida. Somente Gestão pode editar, pelas ACLs e RLS existentes; um gatilho acrescenta a restrição para mudanças do status, inclusive recusando seu preenchimento pelo serviço de cadastro. O administrador técnico `postgres` mantém a possibilidade de manutenção manual. Consulta permanece somente leitura.
- A auditoria registra apenas os nomes dos dois campos alterados; os valores de nascimento e status não são incluídos nela nem nos logs da aplicação. O cadastro público retorna apenas confirmação/erros, sem devolver dados de clientes. Nenhuma credencial gov.br/Meu INSS é solicitada ou armazenada.

## Conferência anterior à implementação

Antes da implementação, em 30/11/2026, foram consultados somente catálogos de produção no projeto `srvzdpkaqnxvydxinfco`. Não existiam colunas de nascimento ou INSS em `adv_clientes`; as funções correspondiam à versão após a migração de telefone, com RLS ativo. Nenhum cadastro, conta ou objeto de fotografia foi consultado. A execução posterior da migração e a inspeção sem pendências foram realizadas manualmente e confirmadas pelo responsável.

## Migração já confirmada

- `supabase/migrations/20261130164926_clientes_nascimento_acesso_inss.sql` está mantida no histórico e já foi aplicada manualmente. **Não reaplicar essa migração nem as anteriores no ambiente atual.** A aplicação e a Vercel não executam esse SQL.
- `supabase/conferir-nascimento-inss-pendencias.sql` é um único SELECT somente leitura, com `item`, `ok`, `detalhe`, retornando apenas pendências. O responsável confirmou zero linhas, indicando que os itens de compatibilidade e segurança conferidos estão presentes.
- Não há nova variável de ambiente. A conexão Git da Vercel foi observada com o nome antigo do proprietário (`Luk41400`), enquanto o repositório atual é `Luccadev1977/controle-cliente-renata`. Conferir o disparo automático após o merge; se necessário, acionar o deploy autenticado do commit integrado no mesmo projeto e informar a pendência da conexão Git.

O SQL inclui pré-verificações de versão/corpos das funções, RLS e permissões. Reutiliza as colunas canônicas se já forem compatíveis; diante de outra coluna possivelmente equivalente, tipo incompatível ou restrição preexistente, interrompe para revisão em vez de converter ou duplicar dados. A inspeção de produção confirmou a ausência dessas colunas nesta preparação.

Adiciona somente as duas colunas opcionais, duas funções privadas auxiliares e um gatilho. Atualiza as duas funções de cadastro para inserir nascimento e a auditoria para registrar nomes dos novos campos. Mantém idempotência e compensação de fotos. Não redefine ou chama funções de exclusão, não atualiza linhas existentes e não altera Auth, políticas RLS ou Storage. Valores preexistentes em colunas reutilizadas são preservados; edições de outros campos não revalidam nem reescrevem nascimento/status legados.

Se alguma pré-verificação falhar, não retire os bloqueios do SQL para forçar a aplicação: confira os metadados e revise a compatibilidade. A transação evita alterações parciais. A inspeção posterior não comprova retrospectivamente a preservação de dados; essa propriedade é verificada por comparação em banco descartável, com registros anteriores preenchidos.

## Verificações locais

```powershell
npm test
npm run typecheck
npm run lint
npm run build
npm run test:browser -- --workers=1
npm run test:integration
```

Os testes usam dados sintéticos e PostgreSQL descartável. Incluem cadastro com/sem nascimento e fotografia, datas impossíveis/bissextas/futuras, virada de dia em São Paulo, exibição em outros fusos, edição/limpeza/persistência, status INSS e tentativas de preenchimento público, Gestão/Consulta/contas não autorizadas, auditoria sem valores e preservação de registros/fotos/políticas/finalizador. A inspeção SQL é testada em transação somente leitura antes e depois da migração.

O navegador cobre 390 e 1280 px, locale `en-US`, fuso `Pacific/Honolulu`, formato brasileiro independente da configuração do navegador, acionamento do calendário nativo por toque/clique e sincronização da data selecionada. São emulações no Edge instalado, não testes em dispositivos físicos ou em todos os navegadores móveis. Cadastro e edição positivos não são testados em produção.

Resultado em 30/11/2026: 111 testes automatizados, 20 testes de integração e 17 testes de navegador aprovados; TypeScript, lint e build de produção aprovados. Na verificação de publicação, a suíte de navegador passou sequencialmente, com as mesmas asserções, após timeouts na execução paralela. Os testes não consultam cadastros reais nem executam migrações em produção. Na publicação, acompanhar o commit integrado até `READY` e conferir formulário público e login anonimamente, sem inserir dados ou entrar em cadastros reais.
