# Data de nascimento e acesso ao Meu INSS

Implementação na branch `codex/nascimento-meu-inss`. A migração de produção ainda depende de revisão e execução manual pelo responsável. Não integrar à `main` nem publicar esta versão antes da confirmação. A branch está configurada sem deploy automático na Vercel; o site atual permanece na versão de telefone.

## Modelo e privacidade

- `public.adv_clientes.data_nascimento`: `DATE`, nullable, sem valor padrão. O cadastro inicial aceita vazio. A interface apresenta DD/MM/AAAA e calendário nativo; a API envia YYYY-MM-DD. A exibição usa componentes da data, sem converter nascimento em timestamp. Datas inexistentes ou posteriores ao dia atual em São Paulo são recusadas no servidor e no banco.
- `public.adv_clientes.acesso_meu_inss`: `TEXT`, nullable, sem valor padrão. `NULL` representa “Não informado”; `pendente`, “Acesso pendente”; `disponibilizado`, “Acesso disponibilizado pelo cliente”. É um seletor privado, sem campo livre ou senha. O cadastro público recusa tentativas de definir esse status, e as RPCs de cadastro também o recusam.
- A leitura privada continua exigindo perfil autorizado e sessão válida. Somente Gestão pode editar, pelas ACLs e RLS existentes; um gatilho acrescenta a restrição para mudanças do status, inclusive recusando seu preenchimento pelo serviço de cadastro. O administrador técnico `postgres` mantém a possibilidade de manutenção manual. Consulta permanece somente leitura.
- A auditoria registra apenas os nomes dos dois campos alterados; os valores de nascimento e status não são incluídos nela nem nos logs da aplicação. O cadastro público retorna apenas confirmação/erros, sem devolver dados de clientes. Nenhuma credencial gov.br/Meu INSS é solicitada ou armazenada.

## Conferência anterior à implementação

Em 30/11/2026 foram consultados somente catálogos de produção no projeto `srvzdpkaqnxvydxinfco`. Não existiam colunas de nascimento ou INSS em `adv_clientes`; as funções correspondiam à versão após a migração de telefone, com RLS ativo. Nenhum cadastro, conta ou objeto de fotografia foi consultado. A migração nova não foi executada em produção.

## Revisão e execução manual

1. Revise `supabase/migrations/20261130164926_clientes_nascimento_acesso_inss.sql` e execute o arquivo inteiro **uma única vez**, somente após sua aprovação no SQL Editor do projeto existente. Não reaplique as migrações anteriores. A aplicação e a Vercel não executam esse SQL.
2. Execute o arquivo inteiro `supabase/conferir-nascimento-inss-pendencias.sql`. É um único SELECT somente leitura, com `item`, `ok`, `detalhe`, retornando apenas pendências. Zero linhas indica que os itens de compatibilidade e segurança conferidos estão presentes.
3. Confirme o resultado antes de integrar à `main` e publicar no projeto Vercel existente. Não há nova variável de ambiente. A conexão Git da Vercel foi observada com o nome antigo do proprietário (`Luk41400`), enquanto o repositório atual é `Luccadev1977/controle-cliente-renata`; o disparo automático precisa ser conferido na publicação.

O SQL inclui pré-verificações de versão/corpos das funções, RLS e permissões. Reutiliza as colunas canônicas se já forem compatíveis; diante de outra coluna possivelmente equivalente, tipo incompatível ou restrição preexistente, interrompe para revisão em vez de converter ou duplicar dados. A inspeção de produção confirmou a ausência dessas colunas nesta preparação.

Adiciona somente as duas colunas opcionais, duas funções privadas auxiliares e um gatilho. Atualiza as duas funções de cadastro para inserir nascimento e a auditoria para registrar nomes dos novos campos. Mantém idempotência e compensação de fotos. Não redefine ou chama funções de exclusão, não atualiza linhas existentes e não altera Auth, políticas RLS ou Storage. Valores preexistentes em colunas reutilizadas são preservados; edições de outros campos não revalidam nem reescrevem nascimento/status legados.

Se alguma pré-verificação falhar, não retire os bloqueios do SQL para forçar a aplicação: confira os metadados e revise a compatibilidade. A transação evita alterações parciais. A inspeção posterior não comprova retrospectivamente a preservação de dados; essa propriedade é verificada por comparação em banco descartável, com registros anteriores preenchidos.

## Verificações locais

```powershell
npm test
npm run typecheck
npm run lint
npm run build
npm run test:browser -- --workers=2
npm run test:integration
```

Os testes usam dados sintéticos e PostgreSQL descartável. Incluem cadastro com/sem nascimento e fotografia, datas impossíveis/bissextas/futuras, virada de dia em São Paulo, exibição em outros fusos, edição/limpeza/persistência, status INSS e tentativas de preenchimento público, Gestão/Consulta/contas não autorizadas, auditoria sem valores e preservação de registros/fotos/políticas/finalizador. A inspeção SQL é testada em transação somente leitura antes e depois da migração.

O navegador cobre 390 e 1280 px, locale `en-US`, fuso `Pacific/Honolulu`, formato brasileiro independente da configuração do navegador, acionamento do calendário nativo por toque/clique e sincronização da data selecionada. São emulações no Edge instalado, não testes em dispositivos físicos ou em todos os navegadores móveis. Cadastro e edição positivos não são testados em produção.

Resultado em 30/11/2026: 111 testes automatizados, 20 testes de integração e 17 testes de navegador aprovados; TypeScript, lint e build de produção aprovados. Nenhuma migração foi executada em produção, nenhum cadastro real foi usado e a publicação desta versão permanece pendente da confirmação manual.
