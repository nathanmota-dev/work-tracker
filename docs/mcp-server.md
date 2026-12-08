# Servidor MCP para agentes externos

`work-tracker mcp` deixa um agente que se candidata **fora do app** registrar
cada candidatura no Work Tracker. É um servidor MCP por stdio, incluído na CLI, e
funciona com o app aberto ou fechado. Com o app aberto, as telas se atualizam a
cada registro. O servidor só grava registros: nunca envia nada a uma empresa.

## Conectar

O app cria o comando em `~/.work-tracker/bin/work-tracker` (exige Node.js 24+ no
PATH). No Claude Code:

```bash
claude mcp add --scope user work-tracker -- ~/.work-tracker/bin/work-tracker mcp
```

Em outros clientes, configure um servidor stdio com o caminho absoluto desse
comando e o argumento `mcp`. `WORK_TRACKER_HOME` escolhe outro workspace.

## Ferramentas

| Ferramenta | O que faz |
| --- | --- |
| `find_application` | Recebe `url`, `company_name` ou ambos. `already_applied` e `match` consideram só o mesmo link ou ID do LinkedIn; `same_company` lista até 20 outras candidaturas à empresa. `stages` traz as etapas visíveis do quadro. |
| `register_application` | Registra uma candidatura **já enviada**: salva a vaga e põe a candidatura no quadro. Exige `url`, `company_name`, `role_title` e `confirmation`; aceita `applied_at`, `description`, `location`, `work_type`, `comp`, `role_type`, `stack`, `notes`, `resume_path` e `answers`. |
| `update_application` | Recebe `id` e pelo menos um de `stage` (nome da etapa), `note` e `archive_reason` (`rejected`, `withdrawn`, `no_response`, `hired`). |

## Regras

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
