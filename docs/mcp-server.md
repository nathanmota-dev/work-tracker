# Servidor MCP para agentes externos

`work-tracker mcp` deixa um agente que roda **fora do app** (Claude Code, Codex,
opencode e outros) buscar e classificar vagas, checar requisitos, registrar
métricas do perfil, encontrar recrutadores, rascunhar follow-ups e registrar
candidaturas no Work Tracker. É um servidor MCP por stdio, incluído na CLI, e
funciona com o app aberto ou fechado. Com o app aberto, as telas se atualizam a
cada registro. O servidor só grava registros: nunca envia nada a uma empresa ou
pessoa.

## Conectar

O app cria o comando em `~/.work-tracker/bin/work-tracker` (exige Node.js 24+ no
PATH). No Claude Code:

```bash
claude mcp add --scope user work-tracker -- ~/.work-tracker/bin/work-tracker mcp
```

Em outros clientes, configure um servidor stdio com o caminho absoluto desse
comando e o argumento `mcp`. `WORK_TRACKER_HOME` escolhe outro workspace.

### Permissões

As ferramentas recebem textos e JSON como argumentos, então o agente não precisa
do shell nem de arquivos temporários. O LinkedIn e o navegador continuam sendo
ferramentas do seu cliente. No Claude Code, um ponto de partida que libera só o
necessário, em `permissions.allow` do `settings.json`:

```json
["mcp__work-tracker", "mcp__linkedin__search_jobs", "mcp__linkedin__get_job_details", "mcp__linkedin__get_company_profile"]
```

Deixe com confirmação as ferramentas do LinkedIn que enviam convites ou mensagens.
O agente lê textos escritos por terceiros, e as instruções do fluxo não são uma
barreira de segurança. Para o navegador do app, libere também
`Bash(~/.work-tracker/bin/agent-browser:*)`; isso inclui cliques em qualquer página.

## Fluxos

Cada fluxo entrega as instruções da skill correspondente, precedidas pelas
ferramentas que substituem os comandos da CLI. O agente os lê com `get_workflow`;
clientes com suporte a prompts também os mostram como comandos, com o argumento
opcional `request`.

| Fluxo | O que faz |
| --- | --- |
| `search-jobs` | Busca vagas no LinkedIn e salva uma lista avaliada. |
| `rank-jobs` | Pontua as vagas salvas em relação ao perfil. |
| `check-requirements` | Compara idiomas e elegibilidade exigidos com os seus limites. |
| `audit-profile` | Audita o perfil do LinkedIn e registra as métricas. |
| `find-recruiters` | Encontra recrutadores de uma empresa e rascunha as notas. |
| `review-outreach` | Revisa contatos do LinkedIn que pedem uma ação hoje. |
| `write-followup` | Rascunha um follow-up ou agradecimento de uma candidatura. |

Gerar currículos e preencher portais pelo Apply continua exclusivo do agente do app.

## Ferramentas

### Vagas

| Ferramenta | O que faz |
| --- | --- |
| `find_jobs` | Lista vagas salvas, sem a descrição. Com `linkedin_job_ids` ou `urls`, inclui as arquivadas, para o agente não sugerir de novo o que você descartou. Aceita `query`, `include_archived`, `limit` e `offset`. |
| `get_job` | Uma vaga com descrição, checagem de requisitos e ranking. |
| `save_job` | Salva uma vaga. Exige `url`, `title`, `company_name` e `description`. |
| `update_job` | Corrige dados ou acrescenta a descrição que faltava. |
| `list_ranking_candidates` | Vagas sem ranking, com a descrição, 5 por chamada (máximo 10). `deferred` conta as restantes. |
| `save_ranking` | Guarda as três notas de uma vaga; a nota final é calculada pelo app. |
| `save_requirements_check` | Guarda idiomas e elegibilidade exigidos, com a citação, e devolve `pass`, `flag` ou `fail`. |

### Perfil

| Ferramenta | O que faz |
| --- | --- |
| `get_candidate_profile` | Currículo, respostas salvas, idiomas, elegibilidade e caminhos do banco de experiências. Respostas demográficas nunca são incluídas. |
| `list_profile_metrics` | Métricas anteriores do perfil, da mais nova para a mais antiga. |
| `record_profile_metrics` | Registra uma medição; exige ao menos um valor. |

### Recrutadores e contatos

| Ferramenta | O que faz |
| --- | --- |
| `find_recruiters` | Contatos salvos por prioridade, com o `attempt_id` do último contato. |
| `save_recruiter` | Salva uma pessoa encontrada como `suggested`, com a nota rascunhada (até 300 caracteres). Recusa quem está bloqueado para a empresa. |
| `update_recruiter` | Corrige dados ou o status de um contato. |
| `check_outreach` | Pessoas bloqueadas para uma empresa e créditos de InMail. |
| `record_outreach_sent` | Registra um primeiro contato **já enviado** e inicia os prazos de follow-up. |
| `list_due_outreach` | Contatos que pedem follow-up, retirada do convite ou encerramento. |
| `update_outreach` | Registra o que aconteceu (aceitou, respondeu etc.) ou guarda um rascunho para você enviar. Aceite e resposta também atualizam o contato. |

### Candidaturas

| Ferramenta | O que faz |
| --- | --- |
| `find_application` | Recebe `url`, `company_name` ou ambos. `already_applied` e `match` consideram só o mesmo link ou ID do LinkedIn; `same_company` lista até 20 outras candidaturas à empresa. `stages` traz as etapas visíveis do quadro. |
| `register_application` | Registra uma candidatura **já enviada**: salva a vaga e põe a candidatura no quadro. Exige `url`, `company_name`, `role_title` e `confirmation`; aceita `applied_at`, `description`, `location`, `work_type`, `comp`, `role_type`, `stack`, `notes`, `resume_path` e `answers`. |
| `update_application` | Recebe `id` e pelo menos um de `stage` (nome da etapa), `note` e `archive_reason` (`rejected`, `withdrawn`, `no_response`, `hired`). |
| `get_application` | Uma candidatura com a vaga, os caminhos dos documentos enviados e os follow-ups. |
| `list_due_followups` | Candidaturas paradas e entrevistas recentes que podem receber mensagem. |
| `save_followup` | Guarda um rascunho de 60 a 120 palavras. Você envia e marca como enviado. |

`log_activity` registra um fluxo concluído no histórico de atividades.

## Regras

- Nenhuma ferramenta arquiva ou exclui vagas, marca um follow-up como enviado ou
  altera o perfil e as respostas.
- `save_job` exige a descrição porque o app busca sozinho, no LinkedIn, a das vagas
  salvas sem ela, e isso poderia disputar a sessão com o agente externo. Salvar de
  novo uma vaga não troca o conteúdo nem a tira do arquivo: só atualiza o `fit` e
  preenche a descrição que faltava.
- `confirmation` é o que o portal mostrou depois do envio. Fica em
  `activity_log`, junto com o ID da candidatura. O servidor não consegue conferir
  o envio; essa exigência orienta o agente a não registrar o que só foi preenchido.
- Repetir o registro do mesmo link devolve a candidatura existente, com
  `already_registered: true`, sem gravar nada. Uma candidatura preparada no app e
  ainda não enviada é marcada como enviada e mantém o currículo e os dados salvos.
- O link precisa identificar a vaga. Uma página geral de carreiras faria vagas
  diferentes parecerem a mesma.
- A descrição passa pela [verificação de integridade](manual-jobs.md#verificação-de-integridade-da-descrição)
  e nunca substitui uma descrição já salva.
- `applied_at` sem hora é o dia local; datas futuras são recusadas.
- `resume_path` guarda só o caminho absoluto; o arquivo não é copiado nem aparece
  como documento da candidatura.
- `note` é acrescentada às notas existentes. Com `archive_reason`, fica no evento
  de arquivamento. Reabrir uma candidatura continua sendo feito no app.
- Cada chamada é uma transação com conexão própria ao banco, para que uma
  atualização ou restauração de backup do app não deixe o agente gravando em um
  arquivo antigo.
