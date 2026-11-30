# Telefone / WhatsApp

Atualização desenvolvida na branch `codex/telefone-whatsapp`. O responsável confirmou em 30/11/2026 a execução manual da migração em produção e o resultado da inspeção pós-migração: `Success. No rows returned — 0 rows`. A publicação usa a `main` e a integração automática do projeto Vercel existente.

## Conferência do banco

Antes da migração, em 30/11/2026, a integração autenticada consultou somente catálogos de produção: não existia coluna equivalente a telefone em `public.adv_clientes`. As funções anteriores de cadastro, auditoria, validação, autorização e finalização de exclusões correspondiam aos corpos versionados. RLS estava ativo; as políticas restritivas de leitura e edição e a ausência de acesso anônimo foram conferidas. Nenhum cadastro, conta ou objeto de fotografia foi consultado. A confirmação pós-migração foi fornecida pelo responsável após executar a inspeção no SQL Editor.

## Migração aplicada no Supabase

- `supabase/migrations/20261130151841_clientes_telefone_whatsapp.sql` está mantida no histórico e já foi aplicada manualmente em produção. **Não reaplicar essa migração nem as anteriores no ambiente atual.** A aplicação e o deploy não executam migrações.
- `supabase/conferir-telefone-pendencias.sql` é um único SELECT somente leitura, com `item`, `ok` e `detalhe`, retornando apenas pendências. Não consulta clientes nem executa funções administrativas. O responsável confirmou zero linhas. Esse resultado indica compatibilidade nos itens verificados; não comprova retrospectivamente a preservação de todos os dados.
- Não há nova variável de ambiente. A branch de desenvolvimento permanece sem deploy automático; a publicação de produção ocorre após integração na `main`.

O bloqueio utiliza [`git.deploymentEnabled`](https://vercel.com/docs/project-configuration/git-configuration#git.deploymentenabled), restrito ao nome desta branch; a configuração de produção continua disponível para o merge posterior.

A migração adiciona `telefone TEXT NULL`, sem preencher ou reescrever registros antigos. Se uma coluna `telefone` compatível já existir, reutiliza-a; se encontrar outro nome possivelmente equivalente ou um tipo incompatível, interrompe. Acrescenta validação apenas para inserções e alterações do telefone. Números legados não são modificados por edições de outros campos.

As duas funções de cadastro existentes passam a inserir o telefone; permanecem acessíveis somente ao servidor (`service_role`), com as mesmas assinaturas, idempotência e compensação de fotos. A mudança de auditoria registra apenas o nome `telefone`, nunca seu conteúdo. As ACLs novas de coluna são limitadas ao telefone; as políticas RLS existentes continuam exigindo advogado autorizado para leitura e perfil `gestao` para edição. Nenhuma função de exclusão é redefinida ou executada, nenhuma política de Storage é alterada. Os comandos de atualização/limpeza presentes nos corpos das funções de cadastro mantêm o comportamento anterior e só executam quando essas funções são chamadas posteriormente.

## Comportamento

- O formulário público aceita telefone vazio, fixo de dez dígitos ou celular de onze, com DDD brasileiro válido. A interface aplica máscara; o banco recebe dígitos nacionais sem pontuação, ou `NULL`. O prefixo internacional `+55` também é aceito.
- Os detalhes privados exibem telefone e permitem adicionar, substituir ou limpar pelo fluxo existente de edição, com controle de versão e autorização do servidor.
- Apenas celulares com formato válido apresentam o link `https://wa.me/55<DDD><número>`. O link abre outra aba, sem mensagem, parâmetros ou referência da página de origem. A validação de formato não confirma se o contato possui conta no WhatsApp.
- O cadastro público retorna somente confirmação/erros de validação, sem devolver telefone. O telefone não é incluído nas listas ou em logs da aplicação.

## Verificação isolada

```powershell
npm test
npm run typecheck
npm run lint
npm run build
npm run test:browser -- --workers=2
npm run test:integration
```

Os testes usam PostgreSQL descartável, Auth e Storage sintéticos e requisições à aplicação Next local. Cobrem telefone opcional, fixo/celular, máscara, DDD 55, formato internacional, rejeição de inválidos, cadastro com e sem foto, edição, cancelamento, remoção, nova leitura e recarga. A segurança inclui perfis de gestão/consulta, contas sem autorização, sessões inválidas, anon, RPCs privadas, auditoria sem valores e preservação de políticas, dados anteriores e finalizador.

Os testes de navegador exercitam 390 e 1280 px. O clique em WhatsApp é interceptado: verifica o destino exato sem enviar contatos ou mensagens a terceiros. A Data API/Auth/Storage hospedados não recebem dados de teste. Uma homologação completa contra os serviços hospedados exige ambiente de homologação separado; não insira clientes fictícios em produção.

Resultado local em 30/11/2026: 101 testes automatizados, 18 testes de integração e 14 testes de navegador aprovados; TypeScript, lint e build de produção aprovados. Inclui comparação de estado preenchido antes/depois da migração e de corpos das funções, edição, persistência e destino do WhatsApp. Os cenários de cadastro usam janelas de limite de tentativas independentes no banco descartável para não consumir a cota de outro cenário; o limite de produção foi preservado.

Na publicação, conferir novamente a branch e as suítes, integrar preservando o histórico e acompanhar o deploy automático do projeto existente até `READY`. Verificar a página pública e o login sem consultar cadastros reais. Cadastro válido, edição autenticada e navegação do WhatsApp são exercitados somente com dados sintéticos em ambiente isolado.
