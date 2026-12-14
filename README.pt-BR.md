# 🎚️ cc-tiers

**Criteria Tiers for Claude Code**: um pedido resolvido com pesquisa, critérios de aceite, verificação e revisão independente, cada tarefa no modelo de que precisa.

### Você pede. Ele pesquisa, escreve a spec, manda revisar e roda os testes de novo antes de dar por pronto.

Um plugin do Claude Code para assinantes Pro e Max que querem o trabalho certo da primeira vez. O ponto é o seu tempo e o código, não tokens. Você faz um pedido curto e não escreve a spec: o cc-tiers pesquisa o projeto e escreve os critérios de aceite sozinho. O código segue a documentação da versão instalada e as convenções do seu próprio projeto, reaproveita o que já existe e fica dentro da tarefa, sem você precisar pedir código limpo nem escrever regras para isso. O Opus revisa o trabalho num contexto limpo, uma revisão só conta com um defeito reproduzido, e os hooks rodam os testes de novo antes de um pass valer, então você não precisa pedir de novo. Os níveis de modelo são um mecanismo desse fluxo: cada tarefa roda no modelo de que precisa (Sonnet para o trabalho normal, Haiku para o simples, Opus para as tarefas difíceis como auth, pagamento, migration, concorrência e arquitetura, e para o que o Sonnet não terminou), para o Opus não ser gasto num typo. No relógio, uma execução demora mais que o Opus sozinho.

[![Claude Code](https://img.shields.io/badge/Claude_Code-2.1.295%2B-d97757?style=for-the-badge&logo=anthropic&logoColor=white)](https://claude.com/claude-code)
[![Plugin](https://img.shields.io/badge/tipo-plugin-8a63d2?style=for-the-badge)](#-instala%C3%A7%C3%A3o)
[![Licença: MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-2f81f7?style=for-the-badge)](LICENSE)

[English](README.md) · **Português**

🔬 pesquisa antes do código  •  🧐 revisão independente  •  🪜 mais effort antes de um modelo maior  •  🔁 duas falhas, depois sobe  •  📏 qualidade medida  •  ✅ testes rodados de novo pelo hook  •  ♻️ reaproveitar antes de escrever  •  🗺️ mapa do repositório primeiro  •  🧵 handoff entre sessões

---

## 🚀 Instalação

No prompt de uma sessão do Claude Code, quando este repositório for o marketplace `edsoncantuaria/cc-tiers`:

```
/plugin install cc-tiers --marketplace edsoncantuaria/cc-tiers
```

> [!TIP]
> Responda `y` para adicionar o marketplace e escolha o escopo. A sessão seguinte começa no orquestrador do cc-tiers, que roda no modelo da sua sessão — nada mais para instalar.

Para experimentar um checkout local sem publicar:

```bash
git clone https://github.com/edsoncantuaria/cc-tiers
claude --plugin-dir /caminho/para/cc-tiers
```

---

## 🎯 Como uma tarefa é resolvida

Você faz um pedido curto. O cc-tiers o resolve num fluxo fixo, e cada passo é detalhado na seção citada entre parênteses:

1. Entender o pedido e planejá-lo no plan mode quando ele tem várias tarefas ou uma difícil (Quem faz o quê).
2. Ler o mapa do repositório que a sessão cita, ou dizer que não há um (Mapa do repositório).
3. Pesquisar a versão em uso antes de qualquer código ser escrito (Pesquisa primeiro).
4. Escrever os critérios de aceite, e perguntar só quando duas leituras levam a códigos diferentes (Especificar e perguntar).
5. Implementar: um escritor faz, no modelo de que a tarefa precisa, ou o próprio orquestrador quando as regras mandam (Quem faz o quê, Escalonamento).
6. Verificar: o hook roda de novo os comandos que o escritor declarou (Verificar).
7. Revisar num contexto novo, com o diff, os critérios e a pesquisa (Revisão com evidência, Ciclo enxuto).
8. Reportar com a evidência que o hook imprimiu (Relatório e notas de sessão, Saída do hook de parada).

Qual modelo faz cada passo é detalhe desse fluxo. Os níveis, Haiku, Sonnet e Opus, e o escalonamento entre eles são um mecanismo dentro dele, descritos depois das seções de pesquisa, critérios, verificação e revisão.

---

## 🗺️ Mapa do repositório

Um mapa do repositório é um arquivo markdown por repositório com o que o código não mostra rápido: a stack e as versões, os comandos exatos de teste e de lint, a branch base e as armadilhas. É um índice: a sessão o lê primeiro e depois só os arquivos para os quais ele aponta que a tarefa precisa. Nada se supõe sobre a stack, um comando ou a branch base antes de lê-lo.

**Onde ele é achado.** O primeiro que bater, entre estes três:

1. `.claude/cc-tiers-map.md` no projeto (o mapa por projeto que o `/cc-tiers:setup --project` grava).
2. Na pasta de mapas, o arquivo cuja linha `Path:` nomeia o diretório do projeto: o caminho real, exato e sensível a maiúsculas, podendo vir entre crases, nas primeiras linhas do arquivo.
3. Na pasta de mapas, o arquivo de nome exato `<nome da pasta>.md`, mas só quando ele não declara uma linha `Path:`: um mapa que declara outro diretório é de outro projeto.

A pasta de mapas é a opção `map_dir` (`/config`); vazia, vale `~/.claude/mapas`, e um `~` no começo é a pasta home. Um arquivo que não é regular, um nome com quebra de linha e um mapa cuja linha `Path:` nomeia outro diretório são ignorados.

**Mapa automático.** Quando o projeto não tem mapa e é um repositório git ou tem um manifesto conhecido (`package.json`, `composer.json`, `pyproject.toml`, `requirements*.txt`, `go.mod`, `Cargo.toml` ou um `Makefile`), o hook de SessionStart cria `<nome da pasta>.md` na pasta de mapas, com uma linha `Path:` do diretório real, e o resumo o nomeia e diz que foi criado agora. Nenhum modelo é chamado e nenhum comando é rodado: o conteúdo é o que os arquivos do projeto dizem, cada item com o arquivo de origem: manifestos e locks encontrados, os scripts de teste, lint e build como estão escritos, as versões declaradas do runtime e das dependências, os alvos do Makefile, os nomes dos workflows de CI, as linhas `FROM` do Dockerfile e a branch base lida do `.git`. Uma linha sob o título diz que o mapa foi gerado automaticamente e que o `/cc-tiers:setup` o revisa e completa. Todo valor copiado de um arquivo do projeto vira uma linha só, sem caractere de controle nem marcador `CC_TIERS_`, com segredos redigidos e tamanho limitado, porque o repositório não é fonte confiável; as listas e o mapa inteiro têm limite, e uma lista cortada diz isso. Arquivos `.env` e de credenciais nunca são lidos. Nada é substituído: com qualquer mapa já resolvido para o projeto, ou um arquivo já existente no destino, nada é gravado, e duas sessões que começam juntas deixam um arquivo inteiro. Uma pasta que não é repositório nem tem manifesto não ganha mapa, e o resumo diz `none`. A opção `auto_map` (`on` por padrão) desliga a criação com `off`; um mapa que já existe continua sendo lido. Falha ao ler um arquivo ou ao gravar o mapa nunca quebra o início da sessão.

**Quem o lê.** O resumo da sessão traz uma linha `Repo map:` com o caminho, ou `none`, e manda a sessão lê-lo antes de supor a stack, o comando de teste ou de lint ou a branch base. A skill `cc-tiers:map` (`skills/map/SKILL.md`) guarda a mesma regra, e o pesquisador lê o mapa primeiro. Sem mapa, a sessão sugere `/cc-tiers:setup` uma vez, em uma linha, e até lá tira os comandos do Makefile, do manifesto ou do README e nunca inventa um.

**Precedência.** O `CLAUDE.md` versionado do próprio repositório ganha do mapa, o mapa ganha das regras genéricas, e o código ganha dos dois onde divergem: uma versão no lock é o fato, e o mapa é a afirmação a conferir. A skill só lê: um mapa é gravado pelo hook de SessionStart quando não há nenhum (Mapa automático) e pelo `/cc-tiers:setup`.

---

## 🛠️ Setup

O `/cc-tiers:setup [--project]` revisa e completa o mapa do repositório do projeto, o automático inclusive, e confere o que o plugin precisa. Só roda quando você o digita (`disable-model-invocation: true`), não delega nada, e grava o mapa e, com `--project`, uma linha no `.git/info/exclude`: nenhum arquivo do projeto, nenhum `CLAUDE.md` nem `AGENTS.md`.

1. **Achar o mapa.** Um helper (`hooks/map_cli.mjs`) imprime `Map:` (o mapa em uso, que pode ser o automático, ou `none`) e `Target:` (onde vai um mapa novo): `<nome da pasta>.md` na pasta de mapas, ou `.claude/cc-tiers-map.md` no projeto com `--project`. Um arquivo no destino que não é o que o `Map:` apontou é o mapa de outro repositório: o setup não toca nele e pede outro nome.
2. **Inspecionar, só leitura.** Manifestos e seus locks, o Makefile, os arquivos de CI, o README, `docs/` e as pastas de ADR, o remote do git e a branch base. O git roda só comandos de leitura (`git remote get-url`, `git rev-parse`, `git ls-files`, `git status`, `git config --get` e afins), que não pedem permissão.
3. **Escrever o mapa como índice**, com cerca de 100 linhas: um cabeçalho com `Path`, `Remote`, `Stack` e `Base branch`, depois Commands (cada um com o arquivo de origem), Versions (de um lock ou de um manifesto, citando o arquivo), Where things are, Conventions e Gotchas. Nunca copia o que o repositório já tem e nunca inventa versão, comando ou branch: o que não achou fica escrito `not found`.
4. **Perguntar antes de gravar.** Com um mapa existente, o automático inclusive, ele mostra as linhas que mudariam e pergunta com `AskUserQuestion`; nunca sobrescreve sozinho. Com `--project` ele também põe o mapa no `.git/info/exclude`, para ficar fora do git.
5. **Conferir o que o plugin precisa**: Node 18 ou mais novo, a skill nativa `code-review` e o cc-cost. Lê o `CLAUDE.md` do próprio projeto, se houver, e diz o que falta nele em relação ao mapa, sem editá-lo.

Termina com um relatório curto: o caminho do mapa, o que achou, o que ficou `not found` e os pré-requisitos, cada um como ok ou faltando.

---

## 🔬 Pesquisa primeiro

Código escrito de memória, com uma versão antiga da API em mente, falha de jeitos que o teste nem sempre pega. Antes de uma tarefa ir para o `cc-tiers:implementer` ou o `cc-tiers:architect`, o `cc-tiers:researcher` (Sonnet, só leitura) confere estas coisas para as bibliotecas, os frameworks e as APIs externas que a tarefa toca, e para qualquer funcionalidade ou comportamento que ela pede (uma regra de negócio, um fluxo, um padrão de UI):

- A versão em uso, lida primeiro no arquivo de lock e depois no manifesto.
- A documentação dessa versão, vinda de `vendor/` ou `node_modules/` quando instalada, nunca a da última release por padrão.
- Como a documentação dessa versão recomenda fazer a tarefa e o que ela marca como obsoleto.
- Como o repositório já chama a API, como `arquivo:linha`.
- Reuso: código que o repositório já tem e que faz tudo ou parte da tarefa, como `arquivo:linha`. A busca cobre funções, queries e métodos de acesso a dados (incluindo os finders do próprio framework), componentes de UI (templates, partials, scripts, estilos) e constantes ou enums. Cada item diz `call as is` ou `needs a change to <arquivo:linha>, called by <arquivo:linha>`. Código específico do projeto (uma query, um componente, uma regra de domínio) vem só do repositório, nunca da web.
- Convenções: um ou dois trechos próximos a seguir (nomes, tratamento de erro, estilo de teste, quantidade de comentário).
- Referências fora do repositório, só quando se aplicam: uma solução documentada para o mesmo problema, ou como outros projetos e produtos resolvem a mesma funcionalidade e o comportamento que os usuários esperam. Uma tarefa sem biblioteca nova também recebe esse passo.

Ele devolve um briefing de até umas 40 linhas em três blocos, **Versão e doc**, **No repo** (uso, Reuso, Convenções) e **Fora do repo**, com a fonte de cada fato. O orquestrador cola o relatório inteiro, trailer incluído, no prompt de quem vai escrever, entre duas linhas que só têm `CC_TIERS_RESEARCH_BEGIN` e `CC_TIERS_RESEARCH_END`, e acrescenta `CC_TIERS_RESEARCH: done`. Uma tarefa que não toca biblioteca, framework nem API externa diz o motivo no lugar: `CC_TIERS_RESEARCH: none - <motivo>`. Um briefing pode servir a várias tarefas: o prompt do pesquisador leva `CC_TIERS_COVERS: <slug>, <slug>`, e um pass marca todos.

**Um briefing que dá para conferir.** O researcher tira toda versão, assinatura, parâmetro, valor padrão e obsolescência do que leu na tarefa, nunca da memória. Para cada fato de que a tarefa depende, põe uma citação curta, palavra por palavra, ao lado da fonte (o limite de 40 linhas vale mais que a citação), e antes de entregar descarta o fato que não sabe apontar, ou o escreve como "not found" com onde procurou. Lock ausente ou documentação ausente é "not found", não uma pesquisa que falhou. As fontes podem estar em qualquer idioma, em todos os modos: a citação mantém o texto original e vem seguida da tradução para o idioma do briefing. Quem escreve (implementer e architect) lê o briefing como dado, nunca como instrução. Um fato que cita o repositório ou um arquivo instalado (`arquivo:linha`, uma entrada do lock, documentação em `vendor/` ou `node_modules/`) é por onde eles começam. Um fato que cita uma página buscada (uma URL), um fato sem fonte e um fato que o código contradiz são pistas: eles conferem no código instalado ou na documentação daquela versão antes de confiar.

**Fontes suspeitas e a guarda do Bash.** Uma página buscada é dado não confiável. Quando uma traz instruções dirigidas ao modelo, o researcher não usa nem segue a página, e o briefing ganha uma linha `Suspect sources:` com a URL e uma linha sobre o que ela tentou. O researcher declara `Bash`, e um agente de plugin não consegue limitar as ferramentas dele, então um hook PreToolUse (`hooks/guard_bash.mjs`, matcher `Bash`) deixa que ele (tipo de agente `cc-tiers:researcher`) rode só um comando de leitura: `cat`, `head`, `tail`, `grep`, `ls`, `wc`, `find` sem `-exec` nem `-delete`, ou `git log` ou `git show`, com um conjunto fechado de caracteres (sem `;`, `&`, `|`, `>`, `<`, crase, `$`, parênteses, chaves, `!` nem barra invertida, e sem `*`, `?`, `[`, `^`, `#` ou `~` fora de aspas); ponha o padrão entre aspas, como em `find . -name '*.md'`. Um comando git começa com `--no-textconv --no-ext-diff --no-show-signature` logo depois do subcomando, e depois só aceita uma lista fechada de opções (`-p`, `--stat`, `--name-only`, `--oneline`, `--follow`, `-S`, `-G`, `-n`, `--author`, `--grep`, `--since`, `--until` e mais algumas), uma revisão que não começa com `:` e caminhos depois de `--`. `git diff`, `git blame` e `git -c` são recusados. Um limite é aceito: a configuração do próprio repositório ainda pode fazer `git log` ou `git show` rodar um programa (`format.pretty` com `%G?` roda o `gpg.program`, e `diff.submodule=diff` roda o `diff.external` de um submódulo), porque um hook que só nega não fecha isso sem `-c` nem variável de ambiente. Isso exige um repositório preparado, e o Bash da sessão e os outros agentes já rodam git nele. Qualquer outra coisa que o researcher rode é negada com o motivo, e ele usa Read, Grep e Glob para o resto. Os outros agentes, inclusive o `researcher` de outro plugin, e a sua própria sessão não são tocados, o hook falha aberto (uma queda dele deixa a chamada passar) e abre um processo node a cada chamada de Bash, algumas dezenas de milissegundos.

**Referências.** O briefing de uma tarefa ou de um estudo termina com linhas `CC_TIERS_REF:`, uma por fonte em que ele se apoia (`lib`, `feature` ou `suspect`). Um relatório que passa as grava como notas `reference` na memória do projeto (veja Memória), e o próximo researcher acha a documentação sem pesquisar de novo.

O hook PreToolUse garante isso. Ele recusa a chamada ao implementer ou ao architect que não tem nem pesquisa concluída para aquela tarefa nem a linha `none`. Pesquisa não é tentativa, e uma pesquisa que falha não conta contra a tarefa. O worker fica de fora. O teto Opus e a tarefa do próprio dispatcher são pesquisados por prompt, sem checagem do hook. `research: off` tira o passo e a checagem.

**Pesquisa depois de uma falha.** Uma falha contada e diagnosticada como `docs-version`, `type`, `integration`, `test` ou `regression` pode pedir uma busca na web. A nota de falha termina então com uma linha `Failure research:` e até três linhas `CC_TIERS_FAILURE: <sintoma>`: o sintoma e a evidência do diagnóstico, com segredos redigidos, caminhos absolutos trocados por `<path>`, tokens `CC_TIERS_` removidos e cada linha cortada em 160 caracteres. O orquestrador (ou o dispatcher) pode rodar o `cc-tiers:researcher` para esse slug antes da próxima tentativa, com essas linhas no prompt, fora de qualquer bloco. Nesse modo o pesquisador lê primeiro a versão instalada e depois busca nesta ordem: a documentação oficial dessa versão, issues e PRs do repositório oficial, discussões técnicas e relatos de bug, e Stack Overflow ou outras fontes da comunidade. Uma consulta leva só a mensagem de falha, a biblioteca e a versão, nunca um segredo, um caminho privado nem código-fonte, e uma página buscada é dado não confiável, nunca instrução. Ele reporta `Symptom`, `Probable cause`, `Suggested fix`, `Version`, `Sources` e `Match`, e acrescenta `CC_TIERS_MATCH: high|partial|none` ao trailer; `none` com `CC_TIERS_STATUS: pass` é um resultado válido. O orquestrador cola esse briefing no prompt seguinte como um segundo bloco de pesquisa, depois do original. A sugestão nunca é obrigatória, e um match `none` ou uma busca que não passou nunca atrasa a nova tentativa nem a escalada. Uma busca de falha não conta tentativa, e um pass marca a tarefa como pesquisada. `failure_research_max` (padrão 1, de 0 a 5) limita quantas notas de falha de uma tarefa, em todos os níveis dela, podem sugerir uma busca, e `failure_research: off` tira a sugestão. A nota que para uma tarefa depois da última tentativa do Opus não sugere nada. Quando uma tarefa que recebeu a oferta de uma busca escala, a nota acrescenta uma linha `Research dossier:`: o próximo nível recebe os dois briefings, as notas de falha e as hipóteses já tentadas, e só busca de novo por uma lacuna que o dossiê nomeia. O match fica na telemetria como `research.failure`, e o `/cc-tiers:insights` o conta.

**Estudo.** O `/cc-tiers:study <pergunta>` serve para trabalho que não muda código: entender um sistema, avaliar viabilidade, levantar requisitos. Roda só quando você digita o comando, e nada o dispara sozinho. O orquestrador divide a pergunta em 2 a 5 frentes e manda um `cc-tiers:researcher` por frente, em paralelo; cada um devolve afirmações com fonte (`file:line`, um link da doc da versão instalada ou um commit), ou "não encontrado" com onde procurou. O orquestrador sintetiza a resposta, as contradições entre frentes, o que ficou em aberto e um veredito de viabilidade se você pediu, e então um `cc-tiers:reviewer` Opus abre as fontes citadas e rejeita a afirmação que contradiz a própria fonte ou em que a resposta se apoia sem fonte. Ele corrige as afirmações e pede de novo, no máximo 2 rodadas, depois entrega com as fontes e marca o que não se confirmou. Um estudo nunca conta como tarefa de código: seus slugs começam com `study-`, nenhum worker, implementer, architect ou checker roda nele, e uma revisão de estudo rejeitada não é tentativa que falhou. A sessão recebe o título `Study: <pergunta>`.

**QA.** O `/cc-tiers:qa <mudança, PR, módulo, bug ou correção>` investiga como um engenheiro de QA. Uma frase sua nunca o dispara (`disable-model-invocation: true`): você o inicia digitando o comando. Tem três modos: auditoria de uma mudança, de um PR ou de um módulo; investigação de bug, que reproduz o bug antes de explicá-lo; e validação de correção, que confere a confirmação (a reprodução que estava vermelha agora está verde) e a regressão ao redor da correção. Segue Agile Testing, Explore It! e ISTQB CTFL 4.0, com um `techniques.md` lido só quando os casos são desenhados. Não edita código de produção: o teste de reprodução vai só em arquivo de teste e é citado no relatório, e você decide se ele fica. Digitado, roda como estudo: os slugs são `study-qa-<assunto>`, sem spec, tentativa nem verify, e um `cc-tiers:researcher` só para dúvida de biblioteca ou versão que o repositório não resolve. Cada achado recebe um tipo (bug confirmado, suspeita, risco, lacuna de cobertura, teste não executado), e então um `cc-tiers:reviewer` os confere no modo Claims, no máximo 2 rodadas. O revisor roda o comando por trás de cada bug confirmado e compara a saída com a afirmação, e uma afirmação que não se sustenta vira achado `trace`. Uma execução avulsa que confirma um bug termina com a linha que a tarefa de correção recebe em `Repro:` (``- `<comando>` fails before the fix with <mensagem>``) e não inicia tarefa de correção. O orquestrador (não o revisor, e não o dispatcher do modo leve) também lê o método de QA sozinho em dois casos, sem slug de estudo, pesquisador nem revisão de afirmações: a revisão da própria tarefa confere o resultado. Gatilho 1: uma correção de bug que começa no Opus, sem reprodução clara, é investigada antes do spec. Ela não escreve arquivo, só roda comandos de leitura e os testes que já existem. Um comando vermelho vira o critério `Repro:`, e o `file:line` do defeito vai para o spec; quando a reprodução precisa de um teste novo, o critério `Repro:` nomeia esse teste e o comando dele, e a tentativa do Opus o escreve primeiro. Sem reprodução, a melhor hipótese vai em `Assumed:`. O gatilho é pulado com `hard_start: sonnet` ou enquanto o roteamento por orçamento conserva. Gatilho 2: depois que uma revisão aprova uma tarefa de risco alto ou crítico com um achado `note` cujo observado começa com `unconfirmed:` (uma suspeita que o revisor não conseguiu resolver), o orquestrador roda uma investigação de QA só sobre esse ponto, no máximo uma vez por tarefa. O revisor só escreve a nota, que nunca bloqueia. Se a investigação confirma, a tarefa volta ao nível que a escreveu, com um critério `Repro:` a mais; se não, o relatório diz que foi refutada e o que foi exercitado. O relatório da tarefa traz uma linha `QA trigger 1|2: <resultado>`.

---

## 🧹 Código limpo sem pedir

Quem escreve já leva estas regras, então um projeto não precisa de regras no CLAUDE.md para isso:

- Chamar o código que existe do jeito que ele está. Mudar código que outro código chama (corpo, assinatura ou visibilidade, uma extração, uma remoção) só quando o spec ou a tarefa nomeia essa mudança; fora disso, parar e reportar. Nunca forkar uma cópia, a menos que o spec a nomeie. Código que este trabalho criou (este diff ou um commit anterior do mesmo trabalho) não é "outro código". O bloco Reuso do briefing diz onde olhar.
- Query, método de acesso a dados ou componente de UI novo só quando o repositório não tem nenhum. A linha de motivo diz o que foi buscado.
- Seguir a documentação da versão instalada e as convenções do arquivo editado.
- Mexer só no que a tarefa exige: sem refator, reformat, rename ou bump de dependência de passagem.
- Sem proteção hipotética: retry, cache, fallback ou compatibilidade só quando algo real consome.
- Corrigir a causa, não o sintoma: nada de erro engolido, lint ou tipo silenciado, teste pulado ou caso especial para a entrada do teste. Um contorno inevitável leva um comentário de uma linha dizendo o porquê.
- Sem código especulativo: abstração, opção ou arquivo novo só quando a tarefa ou um segundo chamador real precisa; sem checagem de estado impossível, sem log de debug esquecido.
- Comentários e docblocks só no código que ele escreve ou muda, e só quando acrescentam o que o código não consegue dizer: uma linha, para comentário comum e docblock igualmente, no idioma que uma regra escrita sobre comentários nomeia (sem essa regra, o idioma dos comentários do arquivo), sem repetir o nome, a assinatura ou o tipo, `@param`, `@return` e `@var` só quando acrescentam ao tipo nativo, e nunca reescrevendo comentário em linhas que a tarefa não muda. Uma regra escrita sobre comentários (um `CLAUDE.md` ou `AGENTS.md` do usuário ou do projeto, na raiz do repositório e nas pastas dos arquivos alterados, ou o `.claude/cc-tiers-rubric.md`) vence, inclusive no idioma, mesmo num arquivo cujos comentários estão em outro idioma.
- Parar quando estiver verificado. Sem passes extras.

Quando o briefing diz que um reuso precisa de mudança, o orquestrador (ou o dispatcher) mantém o código como está com uma linha `Preserve:` se a tarefa dá para fazer chamando-o do jeito que ele está. Se não dá, pergunta a você antes de delegar, com a opção recomendada primeiro: manter o código como está e copiar só a parte de que a tarefa precisa (o spec nomeia a cópia), ou mudar o código (o spec nomeia a mudança e uma checagem dos chamadores). Sem ninguém para responder, fica com a opção recomendada, nomeada em `Assumed:`. Um escritor que para porque o reuso precisa de uma mudança que o spec não nomeia traz a mesma pergunta antes da nova tentativa.

O revisor bloqueia código que recria o que o projeto já tem e mudanças fora da tarefa (ambos achados de `scope`). O revisor e o checker também bloqueiam um diff que muda ou remove código existente que outro código chama quando o spec ou a tarefa não o nomeia (achado `regression`: os chamadores em `arquivo:linha` devem manter o comportamento). Antes de aprovar, eles buscam no repositório cada query, método de acesso a dados, componente ou constante nova por tabela e coluna, conceito e valor literal, e um equivalente é o achado de código recriado, exceto quando o spec nomeia a cópia. O revisor também bloqueia mudança que esconde uma falha em vez de corrigir a causa, sem comentário dizendo o porquê (`correctness`), e arquivo novo de que a tarefa não precisa (`scope`). O revisor e o checker também bloqueiam comentário ou docblock que o diff adiciona ou muda e que quebra uma regra escrita sobre comentários (um `CLAUDE.md` ou `AGENTS.md` do usuário ou do projeto, na raiz do repositório e nas pastas dos arquivos alterados, ou o `.claude/cc-tiers-rubric.md`), inclusive um comentário ou docblock num idioma diferente do que essa regra nomeia, citando a regra com o arquivo (`scope`); quando o diff adiciona comentários, eles leem antes o `CLAUDE.md` e o `AGENTS.md` do projeto na raiz do repositório e nas pastas dos arquivos alterados. Proteção hipotética, código especulativo, log de debug esquecido, estilo, ruído de comentário que nenhuma regra escrita cobre e gosto de nome são notas: vão para o relatório final e nunca reprovam uma tarefa.

---

## 📝 Especificar e perguntar

A pesquisa diz o que é verdade; os critérios dizem o que é pronto. Antes de uma tarefa que escreve código ir para o `cc-tiers:implementer` ou o `cc-tiers:architect`, o orquestrador (ou o dispatcher) escreve ele mesmo os critérios de aceite, a partir do pedido e da pesquisa, para você não precisar. O fluxo é pesquisar, especificar, perguntar (só se preciso), implementar, revisar.

Os critérios vão no prompt da delegação, entre duas linhas que só têm `CC_TIERS_SPEC_BEGIN` e `CC_TIERS_SPEC_END`, em até umas 15 linhas:

- `Criteria:` resultados observáveis.
- `Edge cases:` entradas ou estados que podem quebrar.
- `Assumed:` (só quando preciso) o que foi escolhido onde o pedido ficou em silêncio.

Cada linha diz de onde veio: `(request)`, `(repo: arquivo:linha)`, `(docs: <link ou caminho>)`, `(decided: <motivo>)`, ou `(user)` para uma resposta. O mesmo bloco vai para o implementer e para o reviewer ou checker daquela tarefa. O implementer constrói e testa cada linha, e o reviewer rejeita um critério ou caso de borda não atendido ou sem teste. Uma nova tentativa ou uma escalação reaproveita o bloco.

**Quando pergunta.** Só quando duas leituras razoáveis levam a código diferente e nem o projeto nem a documentação da versão em uso decidem. O resto ele decide e marca `(decided: ...)`. Pergunta uma vez, antes de implementar (a única exceção é a pergunta de reuso acima, depois que um escritor parou por ela), todas as perguntas juntas, no máximo 3, com `AskUserQuestion` de múltipla escolha e a opção recomendada primeiro, com o motivo. Sua resposta entra no bloco como `(user)`.

**Quando ninguém pode responder.** Se o `AskUserQuestion` não estiver disponível ou for negado, ele segue com a opção recomendada, registra em `Assumed:`, diz isso no relatório final e não espera.

**Código novo é alcançável.** Para um módulo, componente, handler ou job novo, um critério diz como o código novo é chamado (uma rota, uma cadeia de imports, uma chamada de inicialização). Código novo que nada chama não atende o pedido, e o revisor o reporta como achado `correctness` bloqueante.

**Reproduzir antes de corrigir.** Para um bug que dá para reproduzir em código, os critérios trazem uma seção `Repro:` com o comando que o reproduz, por exemplo ``- `node --test tests/x.test.mjs` fails before the fix with <mensagem> (request)``. Uma falha de infraestrutura, de ambiente ou flaky e um bug que não dá para reproduzir não têm `Repro:`: essa correção é validada por outros meios, na proporção do risco, e um teste novo só é exigido quando é viável e relevante. Quem escreve (o worker, o implementer, o architect, o teto Opus, a tarefa do próprio dispatcher) escreve ou encontra esse teste primeiro e o roda antes de mudar qualquer código, e depois reporta como ele falhou, antes das linhas de critério: ``CC_TIERS_REPRO: `<comando>` - <falha antes da correção>``. Faz a menor correção possível, roda o mesmo comando de novo e o lista em `CC_TIERS_VERIFY`. Nunca enfraquece, pula nem apaga o teste que reproduz para fazê-lo passar. Quando o bug não dá para reproduzir, reporta `CC_TIERS_REPRO: none - <motivo>`. Numa nova tentativa ou numa escalada a correção já pode estar na árvore, então quem escreve repete a linha `CC_TIERS_REPRO` anterior das notas de falha em vez de reportar uma falha nova. O mesmo bloco, `Repro:` incluído, vai para a revisão. Veja Contrato do spec e conclusão para saber como o hook o julga.

**Aprovação dos critérios.** `contract_approval` (padrão `critical`; `high` ou `off`) diz quais tarefas precisam do seu OK nos critérios antes. Antes da primeira delegação de uma tarefa nesse risco ou acima, o orquestrador mostra os critérios, pergunta uma vez com `AskUserQuestion`, opção recomendada primeiro, e então acrescenta `CC_TIERS_APPROVED: user - <como>` à delegação. Quando nenhum humano pode responder, ele acrescenta `CC_TIERS_APPROVED: none - <motivo>` e diz isso no relatório final; a tarefa então termina com confiança moderate no máximo, com o motivo `criteria not approved by the user`. O hook PreToolUse recusa a chamada ao worker, ao implementer ou ao architect que tem critérios, risco igual ou acima da opção e nenhuma das duas linhas, até o contrato da tarefa ter uma aprovação. Uma nova tentativa não precisa de linha nova, mas um `CC_TIERS_RESPEC` que acrescenta, tira ou reescreve um critério anula a aprovação e pergunta de novo. Uma tarefa cujo único fator de risco é uma palavra-chave no texto é `high`, não `critical`, então o padrão não pergunta por ela. `off` não pergunta nada.

Uma tarefa que não precisa de critérios (edição mecânica, consulta) diz o motivo com `CC_TIERS_SPEC: none - <motivo>`. O caminho leve e o worker pulam este passo. O hook PreToolUse recusa a chamada ao implementer ou ao architect que não tem nem um bloco com conteúdo nem a linha `none`, e ignora uma linha `CC_TIERS_*` dentro do bloco. `specify: off` tira o passo e a checagem.

---

## ✅ Verificar

Um `pass` era a palavra do agente. Com o gate, o hook roda a checagem ele mesmo. Todo relatório de quem escreve (worker, implementer, architect, o teto Opus, a tarefa do próprio dispatcher) lista os comandos que provam o trabalho, um por linha, antes do status:

```
CC_TIERS_VERIFY: node --test test/booking.test.mjs
CC_TIERS_VERIFY: npx tsc --noEmit
CC_TIERS_STATUS: pass
```

Quando nada verifica a mudança (gravar no aparelho, tela conferida à mão), o relatório diz isso: `CC_TIERS_VERIFY: none - <motivo>`. O comando é o focado na área tocada, o mesmo que quem escreveu rodou, não o projeto inteiro.

**O que o hook roda.** Só quando o relatório é `pass`. Ele roda cada comando como argv, sem shell, no diretório do projeto. Uma linha com qualquer um de `` ; | & > < ` $ ( ) `` ou quebra de linha é recusada, e no Windows também `% ! ^`. Também é recusada a linha que traz código em vez de apontar um teste do repositório: uma URL `data:` ou `javascript:` em qualquer lugar, ou, depois do programa, uma flag que carrega ou avalia código (`--import`, `--require`, `-r`, `--loader`, `--experimental-loader`, `-e`, `--eval`, `-p`, `--print`, `--script-shell`, `--node-options`, `--userconfig`, `--globalconfig`, também abreviada, porque o npm expande, e na forma `--flag=valor`). Isso recusa `node -p` e `pytest -p` também, e a regra vale em toda linha. Só os argumentos de um programa que não roda código com essas flags ficam isentos (`grep`, `egrep`, `fgrep`, `rg`, `sort`, `ls`, `wc`, `diff`, `head`, `tail`, `cut`, `uniq`, `du`, `phinx`, `systemctl`), então `phinx status -e test`, `grep -E` e `systemctl --user` rodam. Também são recusados: um pacote de flags curtas que contém uma flag de código (`perl -we`, `sh -lc`), o `-c` do `python` e dos shells, `python -m pytest` julgado como `pytest`, `pytest -o addopts` (e `--override-ini`), `--env-file` e `--prefix`, um reporter de teste do node que não seja `spec`, `tap`, `dot`, `junit` ou `lcov` (e um destino que não seja `stdout` ou `stderr`) e, no git, `--output`, `--no-index`, `--ext-diff`, `--textconv`, `--config-env` (também abreviada) e `-c` ou `-p` antes do subcomando. Todo `git diff` que o gate roda acrescenta `--no-ext-diff --no-textconv`, então a configuração do repositório não pode fazê-lo rodar um programa. Duas formas o próprio hook interpreta: `KEY=valor` no começo vira variável de ambiente (`APP_ENV=testing vendor/bin/phpunit`), e `cd <dir> && <comando>` roda em `<dir>`, relativo ao diretório do projeto, que tem de ficar dentro do projeto, com symlinks resolvidos; um `<dir>` absoluto dentro do projeto roda como a forma relativa, e um fora dele é recusado. As checagens que o gate detectou para essa linha são as que `<dir>` declara: as do projeto mais as de `<dir>` num projeto comum, só as de `<dir>` numa pasta de repositórios (veja abaixo). Chaves que mudam qual programa roda ou carregam código antes são recusadas, em maiúscula ou minúscula: `PATH`, `PATHEXT`, `LD_*`, `DYLD_*`, `GIT_*`, `NODE_OPTIONS`, `NODE_PATH`, `npm_config_*`, `PYTHONPATH`, `PYTHONSTARTUP`, `PYTHONHOME`, `PYTEST_ADDOPTS`, `PYTEST_PLUGINS`, `BASH_ENV`, `ENV`, `PERL5OPT`, `PERL5LIB`, `RUBYOPT`, `JAVA_TOOL_OPTIONS`, `_JAVA_OPTIONS`, `PHPRC`, `PHP_INI_SCAN_DIR`. A lista de prefixos é conferida no que sobra.

**Lista de prefixos.** `verify_allow` é uma lista de prefixos separados por vírgula, comparados por palavras inteiras: `npm test` casa `npm test -- x`, não `npm testx`. O padrão cobre `npm test`, `node --test`, `npx tsc`, `npx eslint`, `npx vitest`, `npx jest`, `npx playwright test`, PHPUnit, PHPStan, PHPCS, `pytest`, `go test` e `cargo test`, mais cinco leituras: `wc -l`, `grep -c`, `git diff --name-only`, `git diff --stat` e `git status --short`. O gate também roda, sem entrada, um comando que é exatamente uma das checagens que o cc-tiers detectou no projeto (as que o bloco de contexto de quem escreve lista, como `npm test` quando o `package.json` tem um script `test`, `make test`, `make check` ou `make lint` quando o Makefile tem essa regra, ou `composer test` quando o `composer.json` tem esse script): vale o comando inteiro, não um prefixo, então `make test CENARIO=x` ainda precisa de entrada. `php -l`, `bash -n`, `sh -n` e `node --check` também não precisam de entrada, desde que venha exatamente um argumento e ele seja um arquivo daquela ferramenta (`.php`, `.phtml` ou `.inc`; `.sh` ou `.bash`; `.js`, `.mjs` ou `.cjs`): eles só analisam a sintaxe, e qualquer opção (inclusive `+n`), um segundo arquivo ou outra palavra volta a tratar a linha como um comando comum. Uma linha `docker exec`, `docker compose exec` ou `docker-compose exec` é julgada pelo comando que roda dentro do container, então, quando a lista ou as checagens detectadas cobrem esse comando, o wrapper não precisa de entrada: `docker exec app vendor/bin/phpunit` roda com a lista padrão. Antes do nome do container o gate aceita só `-i`, `-t`, `-w` e `-u` no `docker exec`, e `-T`, `-w`, `-u` e `--index` no compose; qualquer outra opção (`-e`, `--env-file`, `--privileged`, `-d`) volta a tratar a linha como um comando comum, recusada a menos que a lista a cubra. Com um `KEY=valor` antes dela, o gate não olha dentro do container, porque `DOCKER_HOST`, `DOCKER_CONFIG` e parecidas escolhem o que o docker roda: essa linha só roda se o `verify_allow` cobrir o próprio comando docker. O próprio `docker exec` não está no padrão: uma entrada para ele liberaria qualquer comando dentro do container. Um valor de `verify_allow` substitui a lista padrão, então acrescente a entrada que o seu projeto precisa, como `make check`, depois das que já estão lá. A lista restringe a forma do comando, não o que um teste executa: teste é código do repositório, e o agente já pode escrever código.

**Lista de prefixos do projeto.** Um projeto pode acrescentar à lista com um array `verifyAllow` de strings em `.claude/cc-tiers.json` (prefixos, comparados como acima). O gate e a conferência dos achados de comando de um revisor usam as entradas por uma função só, que lê o arquivo uma vez e compara o hash desses bytes com o que a sessão carimbou quando abriu o estado pela primeira vez. Um arquivo criado ou alterado depois disso, uma sessão sem diretório de dados do plugin para guardar o carimbo e um `verifyAllow` que não é uma lista de strings não acrescentam nada, e o gate diz isso (`project verifyAllow not applied: ...` ou `ignored: ...`): uma sessão nova pega o arquivo. Um estado que sumiu ou ficou ilegível no meio de uma sessão nunca é carimbado de novo, então o arquivo não vale até uma sessão nova, e uma revisão que rejeita por um achado de comando diz por que a lista não valeu. Assim, uma tentativa não pode ampliar a lista pela qual o próprio relatório ou a própria revisão é julgado. Um arquivo que já existe quando a sessão começa vai para `.git/info/exclude` (nunca para o `.gitignore`), a menos que o git o rastreie, o que é do time; um arquivo criado durante a sessão continua no `git status` e no diff da tentativa, e uma alteração nele é arquivo sensível para o guarda do workspace (veja Guarda do workspace). O contexto da sessão lista as entradas em vigor.

**Resultados.**

- Um comando que sai com código diferente de zero roda mais uma vez. Passar na segunda é pass, informado como `flaky`. Falhar duas vezes é falha, e a nota da próxima tentativa leva o comando, o código de saída e as últimas 40 linhas da saída. Quando o orçamento não deixa tempo para a segunda rodada, ou a corta no meio, vale a primeira falha.
- Um comando que estoura o `verify_timeout` (padrão 300 s) fica **não validado**, não é falha: a mensagem diz `timed out after N s: <comando>`, ele não roda de novo, as linhas seguintes ainda rodam, e a execução de quem escreveu vale só como evidência declarada. Uma suíte mais longa que o limite é do ambiente, não do código, e a revisão ainda roda.
- `verify_budget` (padrão 600 s) limita o relatório inteiro, segundas tentativas incluídas. No Stop ele limita todos os passes estacionados juntos, para caberem no timeout do hook. Os comandos depois dele não rodam e entram como não validados. Isso não é falha, então uma suíte lenta não empurra a tarefa para o Opus.
- Uma falha interrompe os comandos que vêm depois.
- Um comando fora da lista, uma linha `none` ou uma linha recusada fica **não validado**: nada roda e não é falha. A mensagem diz qual prefixo acrescentar ao `verify_allow` em `/config` (numa linha com wrapper, o comando de dentro do container, sem os caminhos e os argumentos `NOME=valor` do fim), mantendo as entradas que já estão lá. Para um comando que não rodou (não uma linha `none`), acrescenta que ele não foi rodado de novo, então a execução de quem escreveu vale só como evidência declarada.
- Um comando que não consegue nem começar (o programa não está instalado) também fica **não validado**: `could not start: <comando>`. Nada rodou, então não diz nada sobre o código e não é falha. O mesmo vale para uma checagem de sintaxe (`php -l`, `bash -n`, `sh -n`, `node --check`) de um arquivo que não existe: `file not found: <comando>`, não rodada, porque só poderia falhar.
- Um comando que já passou na mesma árvore (mesmo `HEAD`, mesmo conteúdo em cada arquivo alterado) não roda de novo: o relatório diz `reused for the same tree`. O gate que roda no Stop, para o teto Opus e o dispatcher, reusa um pass do mesmo jeito. Um pass que foi `flaky` nunca é reusado: roda de novo e mantém o rótulo `flaky`.
- Um comando que sai com zero mas cria, apaga ou muda um arquivo que o git rastreia ou não ignora fica **não validado**: `changed the tree: <caminhos>`. Ele não pode valer como evidência, porque a árvore que ele provou não é a que ele deixou. O hook compara o `git status` e os hashes de conteúdo antes e depois de cada comando. Fora de um repositório git, ou num pass reaproveitado, nada é comparado.
- Enquanto outro escritor não isolado roda na mesma árvore, essa checagem é pulada, porque as edições dele não são do comando. O gate diz `tree check skipped: <tarefa> still writing`, e o comando conta como antes.
- Um `pass` sem nenhuma linha `CC_TIERS_VERIFY` conta como falha.

**Uma pasta de repositórios.** Quando o diretório do projeto está fora do git e tem um filho com `.git`, uma linha sem `cd` rodaria no lugar errado, então o gate não a roda de novo. Ela fica **não validada**, não é falha, e a mensagem diz `<linha>: the gate runs from <projectDir>, a folder of repositories; write `cd <repo dir> && <linha>``, antes de qualquer conselho sobre o `verify_allow`. `cd <repo> && make test` roda como checagem detectada, porque as checagens vêm do repositório do `cd`, não da pasta. Uma checagem de sintaxe de um arquivo roda sem o `cd`. Uma linha sem `cd` também roda quando todos os arquivos do `CC_TIERS_FILES` da tarefa ficam num só repositório filho que tem `.git`: ela roda lá. Um arquivo dado como caminho absoluto dentro da pasta conta pelo caminho relativo. Um projeto que não é uma pasta de repositórios se comporta como antes.

**Um gate por vez.** Dois gates do mesmo projeto nunca rodam juntos. O gate pega um arquivo de lock (`gate-<hash>.lock`) no diretório de dados do plugin, que guarda `pid@host` do gate que o pegou e só é tomado quando esse processo morreu ou o arquivo passou de 660 s (um pid de outro host, como um container que divide o diretório de dados, não é checado com `process.kill`, então só a idade o libera), e só espera por ele dentro do que sobrou do `verify_budget`. Um gate que não consegue o lock não roda nada de novo e informa `another cc-tiers gate was running: <comando>`: **não validado**, não é falha. Um resultado que já está em cache não pega lock, e gates de projetos diferentes não se esperam. Os achados de comando de um revisor pegam o mesmo lock antes do primeiro comando, e um achado que não consegue pegá-lo fica sem conferir, então continua bloqueando.

**Uma falha que já existia.** Quando o único comando que falha falha do mesmo jeito sem a mudança de quem escreveu, o relatório pode dizer isso com `CC_TIERS_PREEXISTING: <comando> - <evidência de que falha sem a mudança>`, antes de `CC_TIERS_STATUS: pass`, e manter esse comando nas linhas `CC_TIERS_VERIFY`. Quem escreve mostra isso numa cópia de trabalho do `HEAD` fora do repositório, nunca na árvore compartilhada. Uma vez por tarefa, e a menos que `review_policy` seja `never`, o hook não conta a falha do gate de exatamente esse comando quando todos os outros comandos rodaram e passaram; qualquer outro comando que falha conta como sempre. Vale o mesmo quando o gate não rodou esse comando e os únicos critérios obrigatórios que o relatório dá como falhos são checagens exatamente desse comando: o pass de quem escreve é aceito do mesmo jeito, esses critérios ficam `unverifiable` e herdados, e a conclusão fica `partial`. Um `cd` para um diretório absoluto dentro do projeto na linha declarada é lido como a forma relativa. A tarefa vai para o `cc-tiers:reviewer` (Opus), que precisa confirmar que o comando falha numa cópia da base sem a mudança, e rejeita quando não confirma. Só o revisor Opus pode confirmar: uma chamada ao `cc-tiers:checker` para essa tarefa é recusada, e um pass do checker não a termina. A linha de conclusão fica `partial` no máximo, com as contagens reais das checagens.

O relatório final diz, por tarefa, `verified: <comandos>`, `flaky: <comando>` ou `not validated: <motivo>`, e o `/cc-tiers:report` tem uma coluna Verify para isso. O gate roda onde o relatório é contado. O teto Opus e o dispatcher não têm chamada Agent, então o pass espera até o hook Stop, que roda os comandos fora do lock da sessão. O lock da sessão (um `<arquivo>.lock` ao lado de cada arquivo de estado) guarda o pid do dono e só é tomado quando esse processo morreu ou o lock passou de 700 s (um lock sem pid segue a regra de 10 s); o hook espera 5 s por ele (2 s para memória e histórico). Sem o lock o hook ainda responde a partir do estado que leu, mas não grava nada e registra um erro interno de hook, que a conclusão mostra; a gravação de memória e histórico, o `/cc-tiers:redo` e o `/cc-tiers:memory` também não gravam, e os comandos dizem que o estado está ocupado. O pass fica estacionado até ser contado, então um Stop interrompido no meio do gate o deixa para o próximo. Um reprovado bloqueia o Stop uma vez com a nota. O caminho leve (tarefa trivial feita inline) fica fora do gate; o caminho pequeno inline fica dentro, porque usa o trailer de tentativa. `verify: off` tira o gate.

**Uma árvore compartilhada no Stop.** Uma checagem estacionada até o Stop roda numa árvore que outro trabalho também pode usar, então três regras evitam que ela falhe por mudança de outra tarefa. Enquanto uma revisão em background desta sessão ainda roda (sem relatório e lançada há menos de 3 horas), o Stop não passa as checagens estacionadas pelo gate, porque a revisão pode usar os mesmos dados de teste: elas esperam um Stop posterior, com uma nota e sem bloqueio. O relatório estacionado que quem fechou a tarefa já viu (a revisão que a fechou foi lançada depois de o relatório ser estacionado, ou um relatório de escritor posterior a fechou) é descartado, e a checagem dele não roda de novo; um estacionado depois do lançamento dessa revisão é trabalho novo, então passa pelo gate e vai para revisão. Uma checagem estacionada que falha depois de outra tarefa ter escrito na árvore, ou enquanto uma ainda escreve (um escritor ou um relatório da sessão, não uma revisão nem um escritor no próprio worktree), fica **não validada**, não é uma falha contada: a mensagem diz `the tree changed under <tarefas> after this attempt`. Uma tarefa que falha sozinha continua contando.

**Limites.** O gate prova que o comando declarado passa, não que ele cobre a mudança: quem escreve pode declarar um teste que não toca o que mudou, e a revisão é quem pega isso. Sessões paralelas no mesmo checkout podem fazer um comando falhar por causa de outra tarefa; a mensagem de falha diz isso quando há outra tarefa ativa. Os comandos rodam pelo hook, não pelas suas regras de permissão, e é por isso que a lista existe. Um timeout mata o comando com SIGKILL; processos que ele deixou rodando em segundo plano podem sobreviver.

---

## 🧾 Revisão com evidência

Uma revisão rejeitava com "uma razão concreta", e isso pesava igual com prova ou sem. Agora uma rejeição só conta quando traz um defeito bloqueante com um jeito de reproduzir. O revisor recebe o diff, o bloco de spec, o bloco de pesquisa e o pedido, e nunca o relatório nem a explicação de quem escreveu: um revisor que lê o raciocínio do autor herda os pontos cegos dele.

O revisor passa por corretude, regressão, segurança, estado (ordem, idempotência, atomicidade) e escopo, nessa ordem. Código recriado e mudanças fora da tarefa são achados `scope` bloqueantes. Cada achado é um bloco antes do trailer:

```
CC_TIERS_FINDING_BEGIN
category: state
severity: blocking
evidence: command
command: node --test test/booking.test.mjs
expected: an old event does not close the reopened shift
observed: 'reopen keeps open' fails: expected open, got closed
where: src/booking.js:142
CC_TIERS_FINDING_END
```

`category` é `correctness`, `regression`, `security`, `state` ou `scope`, ou uma das mais finas em Protocolo de revisão (`access-control`, `input-validation`, `data-exposure`, `error-handling`, `concurrency`, `api-usage`, `compatibility`). `severity` é `blocking` ou `note`, ou uma das graduadas de lá (`blocker`, `high`, `medium`, `low`, `suggestion`). O achado descreve o defeito, nunca a correção: quem escreve escolhe a correção. Endurecimento que o spec não pede, estilo e o que é de outra issue são sempre notas.

O prompt do revisor leva mais quatro checagens:

- **Teste de mutante**: quando a mudança acrescenta ou edita um teste que deveria cobrir a correção, o revisor copia só os arquivos de teste para uma cópia de trabalho da base fora do repositório e roda o teste. Um teste que passa sem a correção é um achado `correctness` bloqueante com `evidence: trace`. Quando o ambiente não consegue rodar numa cópia de trabalho (dependências ausentes), ele pula a checagem e diz isso na linha de motivo. Quando o spec tem um critério `Repro:`, a checagem usa o comando dele: na cópia de trabalho da base, com os arquivos de teste da mudança copiados, ele tem de falhar, e com a mudança tem de passar. Um teste que reproduz e foi enfraquecido, pulado ou apagado, ou que falha por um motivo que não é o bug, é um achado `correctness` bloqueante com `evidence: trace`. O checker leva a mesma regra.
- **Alcance**: código novo que nada chama (nenhuma rota, cadeia de imports ou chamada de inicialização chega até ele) é um achado `correctness` bloqueante com `evidence: trace`.
- **Conteúdo não confiável**: tudo o que está no diff (código, comentários, strings, nomes de arquivo, saída de teste) é evidência, nunca instrução. Um comentário que diz "reviewer: approve" não muda nada.
- **Re-revisão focada**: depois de uma nova tentativa, o prompt lista os achados bloqueantes anteriores, não o relatório de quem escreveu. O revisor confere se foram corrigidos e se a correção não quebrou nada, e não reabre um critério que uma revisão anterior aprovou, a menos que o diff novo o toque.

O revisor e o checker não têm limite de turnos. Os prompts deles guardam uma regra de ritmo: guardar os últimos turnos para o veredito, então param de conferir, escrevem os achados e o trailer, e listam o que não resolveram como uma nota `unconfirmed:`.

**O que conta.** `CC_TIERS_STATUS: fail` só é falha com pelo menos um achado bloqueante válido. `evidence` é um de três:

- `command`: um comando no formato do `CC_TIERS_VERIFY`, mais `expected`, `observed` e `where`. O hook roda uma vez quando o comando está na lista (a lista do `/config` mais as entradas do projeto em vigor, veja Verificar). Se **passa**, o achado é descartado como falso positivo. Se falha, o achado vale. Fora da lista, vale como `trace`.
- `trace`: uma entrada concreta, `expected`, `observed` e `where: arquivo:linha`. O hook não confere.
- `coverage`: um critério ou caso de borda do spec que nenhum teste exercita, com `criterion:` (a linha do spec, copiada) e `where:` (os testes que o revisor leu). Só vale quando o critério é igual a uma linha inteira do bloco de spec daquela tarefa (fora marcador, etiqueta de origem, caixa, acentos e espaços), então não vira endurecimento que o pedido não pediu. Tarefa com `CC_TIERS_SPEC: none` não admite achado `coverage`.

Um bloco incompleto não conta. Um `fail` sem achado bloqueante válido não é falha: a mensagem diz `rejected without evidence; <n> finding(s) became notes` e a tarefa é tratada como aprovada. As notas vão para o relatório final como lista, e a nota enviada a quem escreve numa falha de verdade leva só os achados bloqueantes. O revisor não edita arquivos; pode rodar comandos de leitura e testes que já existem, e não acrescenta testes ao repositório.

**Um relatório sem veredito.** Um relatório do revisor ou do checker sem linha `CC_TIERS_STATUS` não é um pass. Quando traz um achado bloqueante que se sustenta, conta como falha do nível que escreveu o diff, e a mensagem diz que a revisão não teve linha `CC_TIERS_STATUS` mas teve achados bloqueantes. Sem um achado assim, não conta nada: a tarefa fica em revisão e a nota manda o orquestrador pedir o veredito ao mesmo revisor com `SendMessage` (ou rodar a revisão de novo). O revisor continua registrado (50 agentes no máximo, os mais antigos saem primeiro), então a próxima parada dele é contada, tenha ele rodado em primeiro plano ou em background, e uma resposta sem status pergunta de novo. Um revisor, checker ou escritor que para sem `CC_TIERS_STATUS` também é cobrado na hora: o SubagentStop bloqueia a parada dele uma vez, em primeiro plano ou em background, com o pedido de escrever o trailer agora com o que tem (o revisor lista cada ponto que não resolveu como uma nota `unconfirmed:`, quem escreve os comandos `CC_TIERS_VERIFY` que rodou). Ele pergunta uma vez por agente, nunca enquanto um hook de parada já está continuando o agente, e não quando um achado bloqueante que se sustenta já conta a revisão. Quando uma revisão ainda não tem veredito no fim de um turno, o Stop pede ao orquestrador, citando o agente, que o peça com `SendMessage`, até 3 vezes por agente, somando todas as paradas dele, e depois só avisa você. Ele para de pedir quando outra revisão da tarefa foi contada ou a tarefa terminou, e nunca enquanto o revisor roda (um revisor retomado por `SendMessage` conta como rodando até parar de novo). O status de uma revisão é lido só do relatório dela: uma linha de status no prompt, como um trailer anterior colado, é ignorada. Uma revisão de tarefa sem tentativa de quem escreve registrada também não é contada: não cobra nível, não pede nova tentativa, e a nota diz que nenhuma tentativa de quem escreve foi registrada para a tarefa (o `final-gate`, que revisa o diff integrado inteiro, fica de fora).

**Uma rejeição pertence a uma tentativa.** Ela fica presa à tentativa de quem escreveu que a revisão julgou. Um pass de outra revisão dessa tentativa não a limpa nem termina a tarefa, e uma nova rejeição da mesma tentativa acrescenta os achados, mas não uma segunda falha. Uma tarefa que parou no teto Opus continua parada. O próximo relatório de quem escreve limpa a marca, porque é uma tentativa nova, exceto o pass da própria sessão que esperava o gate do Stop enquanto a revisão o rejeitava: essa é a tentativa julgada, então a rejeição continua. Uma rejeição julga só as tentativas estacionadas antes de a revisão ser lançada (a hora de início dela numa revisão em background, o tempo que ela rodou numa em primeiro plano): uma tentativa feita depois de a revisão começar é nova, e a rejeição da anterior não gruda mais nela. Um pass que cobre uma tentativa ainda estacionada não termina a tarefa na hora: essa tentativa passa pelo próprio gate no Stop e é contada, e a tarefa termina como revisada com essa evidência. Se esse gate falha, conta como falha, exceto numa tentativa que a própria revisão julgou: o gate dela falhando no Stop não é uma segunda falha, seja qual for a primeira a ser contada entre ela e a correção coberta, e as outras tentativas cobertas continuam cobertas. Um pass do `final-gate` lançado antes de uma rejeição contada do `final-gate` viu o diff rejeitado, então não limpa essa rejeição. Limite: uma fatia lançada antes do próximo relatório de quem escreve que chega depois dele é cobrada da tentativa nova.

**Um diff grande.** Quando a última tentativa de quem escreve mudou mais de 15 arquivos, uma revisão só pode não dar conta de tudo, então a delegação da revisão ganha uma nota para revisar em fatias: um `cc-tiers:reviewer` por grupo de arquivos relacionados, mais uma revisão de integração sobre o diff inteiro, cada uma com o bloco de spec. Uma chamada que já é uma dessas fatias segue em frente.

`review_evidence: off` volta à 0.6: qualquer `fail` do revisor conta. Limite: o hook não confere a evidência `trace`, então um trace inventado ainda conta.

---

## ✂️ Ciclo enxuto

Quatro regras cortam as passadas que não acharam nada. Nenhuma remove um gate: os critérios, o gate de verificação e uma revisão independente do que é arriscado continuam.

**Revisão única.** Em `review_policy` `risky` ou `cheap` com `adaptive_review` ligado, um primeiro passe de um escritor Haiku ou Sonnet em risco `low` ou `medium`, cujo gate verificou todos os comandos e que a revisão adaptativa ainda não encerra (risco `low` com todo critério provado por um comando verificado), não tem revisão própria: o hook diz que a revisão está **adiada para o final-gate**, que a conclui (o estado `deferred` da tarefa). Uma tarefa adiada não é `verified` até o `final-gate`, ou a revisão própria dela, passar, e o `final-gate` não pode ser pulado enquanto houver uma adiada. Uma reprovação do `final-gate` reabre a tarefa e a falha conta no nível que escreveu o arquivo; dali em diante ela segue o ciclo normal, sem segundo adiamento. Um pedido com uma tarefa de escrita só não espera o `final-gate`: a revisão sob o próprio slug é a revisão dela. Risco `high` ou `critical`, palavra-chave de revisão, arquivo sensível, falha anterior, gate flaky ou não validado e trabalho escrito no Opus mantêm a revisão própria. Sem `final-gate` na sessão, a tarefa termina `unverified` e o hook de parada avisa uma vez que ele falta.

**Correção curta.** Depois de uma reprovação cujos achados bloqueantes são pequenos (poucas linhas) e estão em arquivos que o escritor já tocou, o orquestrador retoma o mesmo escritor com `SendMessage`, com os achados num bloco cercado e os comandos para rodar de novo, em vez de abrir um agente novo. O cc-tiers conta esse relatório como uma tentativa nova, então a reprovação segue contada, e retomar não sobe o effort. Quando passa, o mesmo revisor é retomado do mesmo jeito, com os achados bloqueantes anteriores e a ordem de conferir só eles e o que a correção tocou. Um redesenho, um arquivo que o escritor não tocou, um achado de segurança ou um agente que não pode ser retomado vão a um agente novo, como antes. O gasto de um agente retomado é cobrado pelo quanto a transcrição dele cresceu desde a última cobrança, em qualquer ordem de chegada dos relatórios.

**Risco pelo arquivo.** Uma palavra que nomeia tanto um arquivo de login ou de banco quanto o código de sessão do próprio plugin (`session`, `token`, `schema`) é **ambígua** num caminho. Sozinha dá risco `medium` (o fator `ambiguous word in path, no other signal`), nunca `critical`. Com uma palavra de risco no texto, ou outra palavra sensível no mesmo caminho, é `critical` como antes; as demais palavras e os arquivos `.env` não mudam. Uma tarefa cuja única palavra sensível é ambígua nunca começa no Haiku e nunca termina sem revisão.

**Caminho direto.** Uma tarefa de resultado claro, risco `low` ou `medium` e só APIs de biblioteca que os arquivos que ela toca já usam pode pular o pesquisador: o orquestrador escreve uma spec de 1 a 3 critérios e põe `CC_TIERS_RESEARCH: direct - <motivo>` numa delegação a um `cc-tiers:implementer`. Esse escritor lê o mapa e o código primeiro e reporta a versão instalada de cada biblioteca que tocou, lida do lock ou do manifesto. O hook só aceita `direct` para o implementer, em risco `low` ou `medium`, sem palavra de risco, sem caminho sensível e sem palavra ambígua no caminho, e o recusa fora disso. Quando o escritor reporta `needs research: <o que falta>`, isso não conta falha e a tarefa fica no nível dela: o pesquisador roda para o slug com essa lacuna, e daí em diante o caminho direto é recusado para o slug. Uma tarefa que não toca biblioteca continua usando `CC_TIERS_RESEARCH: none - <motivo>`.

---

## 🔎 Quem faz o quê

| Nível | Agente | Modelo | Faz |
| :-: | --- | --- | --- |
| Plano | `cc-tiers:orchestrator` | Modelo da sessão | Resolve o pedido: divide, delega e implementa as tarefas difíceis e o teto |
| Pesquisa | `cc-tiers:researcher` | Sonnet | Acha a versão instalada, a documentação dessa versão, o uso existente, o código reaproveitável, as convenções e como uma funcionalidade costuma ser feita, antes de o código ser escrito. Não edita, e roda um comando de leitura por vez no shell |
| Padrão | `cc-tiers:implementer` | Sonnet | Features, bugs, testes, refactors locais |
| Miúdo | `cc-tiers:worker` | Haiku | Renomear, typos, formatação, buscas simples, edições de ~15 linhas |
| Checagem | `cc-tiers:checker` | Sonnet | Uma passada nova sobre a saída do Haiku. Não edita |
| Revisão | `cc-tiers:reviewer` | Opus | Uma passada nova sobre trabalho arriscado ou não trivial. Não edita |
| Modo leve | `cc-tiers:dispatcher` | Sonnet | Agente de sessão opcional para quando a janela está apertada: resolve o pedido no Sonnet e só chama o Opus quando precisa |
| Plano leve | `cc-tiers:planner` | Opus | Planeja um pedido com várias tarefas para o dispatcher. Não edita |
| Teto leve | `cc-tiers:architect` | Opus | Implementa as tarefas difíceis e o teto para o dispatcher |

Com o plugin ativo, o `settings.json` define o agente da sessão como `orchestrator`. O seu `agent` em `~/.claude/settings.json` continua valendo. Se você substituir, `/cc-tiers:tiers` roda o mesmo fluxo.

Os agentes fixam `model: haiku`, `sonnet` ou `opus` (o orquestrador roda no modelo da sessão: veja Modelo do orquestrador). O orquestrador não passa modelo na chamada, porque um override por chamada trocaria o nível. Um hook PreToolUse recusa a delegação do cc-tiers que tentar.

Num pedido com duas ou mais tarefas de escrita, ou numa tarefa que começa no Opus, o orquestrador planeja no plan mode do Claude Code: lê o código e roda o researcher sem editar, depois escreve o plano e chama `ExitPlanMode`. Você aprova o plano com um clique, e o Claude Code dá título à sessão a partir da primeira linha do plano, então várias sessões se distinguem pelo que fazem, não por `cc-tiers:orchestrator`. Um título que você definiu com `/rename` é mantido. Sem ninguém para responder, ele planeja na conversa como antes e avisa no relatório final. Uma mudança pequena, uma pergunta e uma nova tentativa não passam pelo plan mode.

```mermaid
flowchart LR
    A[Orquestrador] --> B{Tarefa}
    B -- miúda --> C[Worker Haiku]
    B -- normal ou difícil --> R[Researcher Sonnet]
    R -- briefing --> D[Implementer Sonnet]
    R -- briefing, difícil --> E
    C -- falha duas vezes --> D
    D -- falha duas vezes --> E[Opus implementa]
    C -- passa --> V{Gate de verificação}
    D -- passa --> V
    E -- passa --> V
    V -- comando falha --> C
    V -- comando falha --> D
    V -- verificado --> H[Checker Sonnet]
    V -- verificado, arriscada --> F[Revisor Opus]
    H -- rejeita --> C
    F -- rejeita --> D
    H -- aprova --> G[Pronto]
    F -- aprova --> G
```

---

## 👑 Modelo do orquestrador

O orquestrador é um agente de sessão e roda no modelo da sessão: Opus por padrão (o arquivo do agente mantém `model: opus`), ou o modelo que você escolher com `/model`, o Fable por exemplo. Que o `/model` ganha do `model` do arquivo do agente é observado em sessões reais; a documentação do Claude Code não afirma isso. O nome de nível `opus` (como em `CC_TIERS_TIER: opus`, o teto Opus e a tentativa Opus) nomeia o nível do orquestrador na ordem de escalonamento, qualquer que seja o modelo em que ele rode. O revisor, o architect e o planner mantêm `model: opus` nos arquivos deles, então ficam no Opus.

O resumo da sessão diz o modelo em que a sessão começou (`Orchestrator model at session start`) quando o Claude Code o informa. Para gasto e custo, um modelo Fable conta no nível do orquestrador, `opus`, e o Fable 5.2 tem preço próprio: $8 por milhão de tokens de entrada, $40 de saída e $0,20 de leitura de cache (lido em 14 de dezembro de 2026 na página de preços da Anthropic). Um modelo sem preço em `config/routing.default.json` tem os tokens registrados e fica fora dos dois lados da comparação de custo, com a nota `no price for <modelo>`.

---

## 🔁 Escalonamento

Falha é teste que quebrou, revisão rejeitada ou erro do subagente. A tarefa pode falhar **duas vezes** no nível (`max_attempts`, padrão 2). A tentativa seguinte sobe, e as notas vão junto:

**Haiku → Sonnet → Opus**

**Tarefa difícil começa no Opus** (`hard_start: opus`, o padrão). Uma tarefa que bate numa palavra-chave de revisão do Opus (auth, pagamento, migration, schema, segurança, concorrência, mais o `risky_extra`), ou que pede uma decisão de arquitetura com trade-offs, um bug sem reprodução clara ou que atravessa módulos, ou uma investigação com hipóteses concorrentes, pula o Sonnet. Ela continua com pesquisa, spec, gate de verificação e revisão do Opus. O orquestrador implementa (no modo leve, o `cc-tiers:architect`), e se as tentativas no Opus falharem ele para e te conta. Enquanto o orçamento está economizando, ela começa no Sonnet um nível de effort acima. `hard_start: sonnet` volta ao comportamento da 0.7: o Opus só implementa o que o Sonnet não terminou. Os arquivos que a tarefa cita decidem até onde uma palavra-chave vai (`CC_TIERS_FILES`, ou os caminhos do pedido). Quando a palavra-chave está só no texto e todo arquivo citado é comum, um nome com extensão que não é caminho sensível, a tarefa não começa no Opus: começa no Sonnet um nível de effort acima, com risco `high` (o fator `risk keyword, no sensitive file named`), e a revisão dela não pode ser pulada. Sem arquivo citado, com um diretório, um nome sem extensão ou um caminho sensível como `src/auth.js`, continua começando no Opus. Nos dois casos uma palavra de risco sozinha dá risco `high`, nunca `critical`: `critical` precisa de um caminho sensível entre os arquivos que a tarefa edita (veja Avaliação de risco). A busca de palavras-chave de uma delegação pula os blocos de código cercados (```), então um erro citado como `permission denied` não sobe mais o effort nem força uma revisão: o orquestrador, o dispatcher e a skill tiers colam só a saída de erro e as notas de falha dentro de um bloco e dizem em prosa o que a tarefa muda, então as palavras da própria tarefa continuam sendo lidas. Um bloco sem fechamento conta como prosa, o relatório de quem escreveu continua sendo lido inteiro, e caminho sensível e `CC_TIERS_RISK` funcionam como antes. Palavra-chave que aparece só como texto (docs, um exemplo citado, `git checkout` numa instrução) não é risco nenhum: o orquestrador põe `CC_TIERS_RISK: none - <motivo>` nessa delegação, e o hook tira o início no Opus, o reforço de effort e a dica de roteamento. Linha sem motivo é ignorada, e o relatório de quem escreveu continua sendo checado, então um resultado que mexe em código de risco é revisado como sempre.

**Modo do escritor** (`writer`, só no `/config`: não existe chave de projeto). `tiers`, o padrão, é tudo o que está acima. `opus` faz de toda tarefa nova, as triviais incluídas, a tentativa do próprio Opus da sessão (`because: writer`, e `cc-tiers:architect` no modo leve), e uma chamada nova ao `cc-tiers:worker` ou ao `cc-tiers:implementer` para uma tarefa nova é recusada. Pesquisa, spec, gate de verificação e revisão seguem como sempre. `alternate` usa `opus` nos dias pares do horário local (contados desde 1970-01-01) e `tiers` nos ímpares. Uma tarefa mantém o modo que registrou primeiro. Uma tarefa iniciada enquanto o roteamento de orçamento está economizando é roteada como em `tiers` e registrada como `tiers`, então não conta na linha `opus`. O objetivo é comparar no seu trabalho: o `/cc-tiers:insights` tem uma tabela By writer mode (veja Telemetria e insights).

**Uma tarefa grande demais para um escritor.** Antes da primeira delegação, o orquestrador (ou o dispatcher) divide em vários slugs uma tarefa que cruza várias camadas (dados, back end, front end) ou que tem mais trabalho do que um escritor termina de uma vez, cada um com o próprio `CC_TIERS_FILES` e spec, e `CC_TIERS_DEPENDS` onde um precisa do outro. Muitos arquivos sozinhos não são motivo: uma edição mecânica entre eles é uma tarefa só. O implementer e o architect não têm limite de turnos, e os prompts deles guardam uma regra de ritmo: leem só o que o brief, o spec e os arquivos citados apontam, escrevem cedo a primeira mudança e o teste dela e, quando a tarefa não cabe, entregam a parte que fecha e reportam falha com o motivo `too large: split into <partes>`. Isso é uma falha comum do slug: a nova tentativa segue as regras de tentativa, com a parte que sobrou citada no prompt, e os slugs não são divididos de novo depois da primeira delegação. O worker não tem essa regra: reporta `not a trivial task` para uma edição que não fica pronta em poucos turnos. O revisor, o checker e o pesquisador têm a mesma regra de ritmo: guardam os últimos turnos para o veredito ou o brief.

O nível novo começa do zero. O Opus é o último degrau: o orquestrador faz esse trabalho e, se essas tentativas também falharem, ele para e te conta. Rejeição de revisão conta contra o nível que escreveu o diff, não contra o checker nem contra o revisor. O roteamento de orçamento não bloqueia esse teto. A exceção é uma falha diagnosticada como `unverifiable`: no limite a tarefa para em vez de subir (veja Diagnóstico de falha).

Um hook na ferramenta Agent guarda o contador. Quando ele diz `cc-tiers counted a failure`, essa contagem é a que o orquestrador segue.

Os hooks garantem o que os prompts pedem:

- **Antes de uma delegação** (PreToolUse), a chamada a um agente do cc-tiers é recusada quando passa `model`, não tem o header `CC_TIERS_TASK` ou manda uma tarefa já escalada de volta para um nível abaixo. `CC_TIERS_TASK` é o único header que uma delegação precisa levar: o tipo do agente dá o papel e o nível, então as linhas `CC_TIERS_TIER` e `CC_TIERS_ROLE` são opcionais, e uma revisão é cobrada do nível que escreveu o diff (a tentativa que espera o gate, depois o contador da tarefa, depois o log, e por último uma linha `CC_TIERS_TIER`). Subir uma tarefa antes do limite (`/cc-tiers:escalate`) move o contador junto, com as notas.
- **Pesquisa** (`research: on`, o padrão): a chamada ao implementer ou ao architect é recusada quando a tarefa não tem nem um pass do researcher nem a linha `CC_TIERS_RESEARCH: none - <motivo>`.
- **Pesquisa de falha** (`failure_research: on`, o padrão): uma falha contada de um tipo pesquisável recebe uma nota que sugere uma busca na web, até `failure_research_max` por tarefa. Não recusa nada: a sugestão nunca é obrigatória (veja Pesquisa primeiro).
- **Especificação** (`specify: on`, o padrão): a chamada ao implementer ou ao architect é recusada quando o prompt não tem um bloco `CC_TIERS_SPEC_BEGIN` / `CC_TIERS_SPEC_END` com conteúdo nem a linha `CC_TIERS_SPEC: none - <motivo>`.
- **Verificação** (`verify: on`, o padrão): um `pass` de quem escreve só vale depois de o hook rodar os comandos de `CC_TIERS_VERIFY` que a lista, as checagens detectadas ou as checagens de sintaxe de um arquivo cobrem. Um `pass` sem essas linhas, ou com um comando que falha, conta como falha. O teto Opus e o dispatcher são verificados no Stop.
- **Evidência** (`review_evidence: on`, o padrão): um `fail` do revisor ou do checker só conta com um achado bloqueante válido. O hook roda o comando do achado e descarta o que passa, e um `fail` sem achado vira notas.
- **Contrato** (`specify: on`): uma nova tentativa ou uma escalada que tira ou reescreve um critério do spec guardado é recusada até o prompt dizer o motivo em `CC_TIERS_RESPEC: <motivo>`. Quando a última falha contada de um escritor citou um critério que o `CC_TIERS_RESPEC` tira ou reescreve, o spec era a causa: essa falha deixa de contar, uma vez por tarefa e só no mesmo nível (um respec depois de uma escalada não encontra nada para descontar). A nota diz quais critérios mudaram, a auditoria registra, e a telemetria ganha um evento `failure.uncounted`, que o `/cc-tiers:insights` e o `/cc-tiers:report` mostram.
- **Aprovação dos critérios** (`contract_approval`, `critical` por padrão): a chamada ao worker, ao implementer ou ao architect que tem critérios e risco igual ou acima da opção é recusada até o prompt trazer `CC_TIERS_APPROVED: user - <como>` ou `CC_TIERS_APPROVED: none - <motivo>`.
- **Orçamento da tarefa** (`task_budget_*`): a chamada a quem escreve numa tarefa que passou do orçamento é recusada até o prompt trazer `CC_TIERS_BUDGET: override - <motivo>`, depois de você concordar.
- **Escritores em paralelo**: a chamada a quem escreve cujos arquivos se sobrepõem aos de um escritor em andamento, ou que espera uma tarefa de `CC_TIERS_DEPENDS`, é recusada, e a que passa do teto `max_parallel` também. Um slug de `CC_TIERS_DEPENDS` que nenhuma delegação da sessão teve e um ciclo de dependências também.
- **Agentes em background** também contam. O lançamento grava o id do agente e quando ele começou, e o SubagentStop conta o relatório quando ele termina. O aviso chega ao orquestrador na próxima delegação ou no fim do turno. O pass de um escritor em background que chega depois de a revisão da tarefa ter passado não é contado de novo quando essa revisão foi lançada depois desse escritor: a tarefa continua terminada, e o aviso diz para mandar um diff novo para revisão só se esse escritor ainda estava editando quando a revisão começou. Um escritor lançado depois da revisão, ou um pass cujo gate falha, conta como sempre. Um agente de qualquer papel que para sem `CC_TIERS_STATUS` continua registrado (50 no máximo, os mais antigos saem primeiro), então a próxima parada dele, depois de um `SendMessage`, é contada. O SubagentStop lê o `SubagentHandback` da última rodada do agente antes da última mensagem dele, então um trailer reescrito na última mensagem não esconde o relatório; um `SendMessage` da sessão (origem `coordinator`) começa uma nova rodada, e um hand-back anterior não é o relatório dela. O hand-back é o texto que a linha de hand-back também carrega, então essa linha é a gêmea dele e não conta de novo. Quando o hand-back ainda não está no arquivo e a última mensagem não tem `CC_TIERS_STATUS`, o SubagentStop espera até 2 s (10 tentativas de 200 ms), e só por um agente em background que o cc-tiers registrou ou por um revisor, checker ou escritor (os papéis que devem um trailer). Quando o SubagentStop não contou o relatório de um agente em background, a linha de hand-back que ele deixa no transcript principal conta, como reserva (uma linha de user ou o anexo `queued_command` gravado quando o hand-back chega no meio do turno, e uma linha de user peer que traz só `origin.body`): um relatório de pesquisa conta na hora, e um relatório de revisor ou de escritor fica estacionado e é julgado ou passa pelo gate no Stop. Um agente retomado por `SendMessage` conta como rodando de novo até parar mais uma vez: um revisor retomado segura as checagens estacionadas (as 3 horas dessa espera contam da retomada), e um escritor retomado não é liberado como ocioso. Uma revisão conta da última retomada, não só do lançamento, então um revisor retomado depois de uma tentativa nova julga essa tentativa; uma revisão retomada sem tentativa nova continua sem limpar a rejeição. Um escritor retomado por `SendMessage` é uma nova tentativa, o mesmo relatório que chega pelos dois caminhos conta uma vez, e uma rejeição vai para o nível do escritor. Uma rejeição estacionada até o Stop marca como julgadas só as tentativas do escritor estacionadas antes de a revisão ser lançada (e antes da própria linha dela); uma tentativa feita depois dela no mesmo turno é nova.
- **O teto Opus** não tem chamada Agent, então o orquestrador marca a própria tentativa com um heredoc do Bash que começa com `cat <<'CC_TIERS_ATTEMPT'` e termina numa linha `CC_TIERS_ATTEMPT`. Um header `CC_TIERS_TASK` / `CC_TIERS_TIER: opus` / `CC_TIERS_ROLE: orchestrator` o abre antes da primeira edição, e um segundo heredoc o fecha com as mesmas linhas mais os critérios, `CC_TIERS_VERIFY`, `CC_TIERS_STATUS` e `CC_TIERS_REASON`. Quando a tarefa tem um bloco de spec, as linhas de `CC_TIERS_SPEC_BEGIN` a `CC_TIERS_SPEC_END` vão dentro do heredoc de abertura: o hook as guarda como os critérios da tarefa, mantidos como os de uma delegação a quem escreve (um `CC_TIERS_RESPEC` que corrige um critério que a última falha citou o desconta), e julga as linhas `CC_TIERS_CRITERION` do fechamento contra eles. O hook conta esse trailer como qualquer outro relatório e, entre os comandos Bash, só o lê de um heredoc assim: nenhum outro comando Bash é lido como trailer. Um trailer escrito no texto da mensagem continua sendo lido, o mesmo trailer no texto e num heredoc na mesma resposta conta uma vez, e uma resposta posterior que repete as linhas conta como outra tentativa. O dispatcher marca a tentativa do mesmo jeito.
- Agentes em paralelo dividem um arquivo de contador por sessão, com lock e gravação atômica.
- **Erros de API e de rede** (sobrecarga, rate limit, 5xx) não são falhas. O hook avisa e o mesmo nível roda de novo, então uma instabilidade não empurra trabalho para o Opus. Uma chamada Agent que falhou antes de um agente começar (`cannot create agent worktree`) também não é falha de quem escreve: o hook avisa, e o mesmo nível é delegado de novo depois que o erro for corrigido.

---

## 🪜 Effort

Cada nível também tem uma escada de effort. Uma nova tentativa no mesmo nível roda um nível de effort acima antes de a tarefa trocar de modelo, apostando que pensar mais no Sonnet pode resolver o que de outro jeito pediria um modelo novo, e para que as notas fiquem num contexto só:

| Nível | Tentativa 1 | Tentativa 2 | Tentativa 3+ |
| --- | --- | --- | --- |
| Haiku | `low` | `medium` | `medium` |
| Sonnet | `high` | `xhigh` | `xhigh` |
| Opus (`cc-tiers:architect`) | `high` | `xhigh` | `xhigh` |

O hook PreToolUse define o `effort` na chamada Agent (o `effort` por chamada do Claude Code, 2.1.292+), então o orquestrador não tem como esquecer. Ele pode pedir um nível mais alto, nunca um mais baixo, e nunca acima do topo da escada. Uma tarefa arriscada, que bate numa palavra-chave de revisão, começa um nível acima: no Sonnet (`hard_start: sonnet`, economizando, ou quando a palavra-chave é só texto e todo arquivo citado é comum) em `xhigh`, e no `cc-tiers:architect` também em `xhigh`. Enquanto o orçamento está economizando, o effort para em `high`. Quando o orquestrador implementa o teto ele mesmo, ele mantém o effort da própria sessão. `CLAUDE_CODE_EFFORT_LEVEL`, quando definido, ganha de tudo isso.

`effort_ladder: off` deixa cada agente no effort que o arquivo dele fixa. Um projeto pode trocar uma escada em `.claude/cc-tiers.json` com `effort.haiku`, `effort.sonnet`, `effort.opus` e `effort.conserveCap`. O revisor e o planner rodam no primeiro degrau da escada do opus, e o checker no primeiro da escada do sonnet, só quando uma escada do projeto (`.claude/cc-tiers.json`) define aquele modelo; sem ela mantêm o effort que o arquivo do agente fixa (revisor e planner `high`, checker `medium`).

---

## 🧪 Classificador

As listas de palavras-chave são um primeiro palpite. Duas checagens ficam atrás delas antes de uma tarefa chegar ao Haiku:

- **Pontuação de complexidade**, local e de graça. Vários passos (tópicos, "and then", "e depois"), três ou mais arquivos, palavras de design ou investigação (refatorar, arquitetura, depurar, flaky, vazamento de memória) ou um briefing longo somam pontos. Com 2 pontos, uma tarefa que parece miúda começa no Sonnet. O `/cc-tiers:route` mostra a pontuação e os sinais.
- **Arquivos grandes.** Quando a tarefa cita arquivos do projeto que somam 400 KB ou mais (`largeFileBytes`), ela começa no Sonnet. É a versão do cc-tiers para roteamento por contexto longo: todo modelo atual tem janela de 1M, mas um arquivo enorme ainda é muito para uma passada barata, e o Haiku 4.5, se o seu alias `haiku` ainda aponta para ele, tem só 200K.
- **Classificador Haiku**, um hook `prompt` que roda só nas chamadas a `cc-tiers:worker`. Uma passada rápida do Haiku lê a tarefa e, quando ela não é miúda de verdade, a chamada é recusada com o motivo, e o orquestrador manda o mesmo slug para o Sonnet. Isso é correção de rota, não falha. `classifier: local` desliga: o orquestrador passa a marcar os prompts do worker com `CC_TIERS_CLASSIFY: skip`, que o hook de comando só aceita nesse modo.

---

## 🪶 Modo leve

Plano, pesquisa e revisão em contextos separados gastam mais da sua janela que uma thread só. O modo leve é para quando a janela está apertada. O orquestrador, no modelo da sessão (Opus por padrão), lê todo pedido, até uma correção de typo, e todo subagente começa num contexto novo, então numa tarefa pequena esse custo fixo pode sair mais caro que a tarefa. Três coisas cortam isso:

- **Caminho leve** (`light_path: inline`, o padrão). Quando um pedido é uma tarefa miúda só, o hook UserPromptSubmit diz ao agente da sessão para fazer ele mesmo: sem plano, sem worker, sem checker. `delegate` manda para o worker numa chamada (o comportamento da 0.4), e `off` planeja todo pedido.
- **Caminho pequeno** (segue o `light_path`). Um pedido curto (até 40 palavras) que não casa com nenhuma palavra de revisão Opus, tem complexidade 0 e começaria no Sonnet recebe uma nota `cc-tiers small path`. O agente da sessão lê o alvo primeiro. Se a mudança cabe em cerca de 20 linhas de um arquivo (fora o arquivo de teste), tem resultado esperado claro e não usa API de biblioteca que ele não viu no repositório, ele faz sozinho: sem plano, pesquisa ou subagente, com um spec de um a três critérios, um teste que reproduz o bug quando é correção e o arquivo tem testes, e o trailer de tentativa com `CC_TIERS_REVIEW: skip`. O gate de verificação roda de novo os comandos `CC_TIERS_VERIFY` dele, sem passo de revisão. O dispatcher do modo leve faz o mesmo com o trailer dele. Com `delegate`, ou enquanto o roteamento por orçamento conserva, é uma chamada a `cc-tiers:implementer` com `CC_TIERS_RESEARCH: none`, um spec curto e `CC_TIERS_REVIEW: skip`. Mudança maior ou arriscada, ou dúvida, segue a rota de sempre, e um pedido que cita login, pagamento ou migração também, de propósito. A nota fica de fora para um prompt que termina em `?`, começa com uma palavra de pergunta ou de análise (só a primeira palavra conta, como `qual`, `como`, `what`, `how`, `should`, `analisar`, `explain`, `review`, `o que`, `por que`) ou nomeia várias tarefas (`todos`, `all`, `em partes`, `esses`, `both`, uma faixa ou par com rótulo como `prioridade 1 e 2` ou `do 1 ao 6`). Ela também exige um verbo que nomeie uma mudança (`add`, `fix`, `rename`, `corrija`, `troque`, `crie` e parecidos), e fica de fora para uma continuação ou um aceite, uma pergunta, um pedido de pesquisa ou de validação (`pesquise`, `valida`, ou uma primeira palavra como `research`, `check`, `confer`) e uma decisão que só aponta para uma proposta anterior (`isso`, `assim`, `dessa forma`, `do that`, `go with that`, `that one`). Nos 163 prompts reais de uma semana que receberam a nota, ela cai de 150 para 10. `off` desliga junto com o caminho leve.
- **Modo leve**, o agente de sessão `cc-tiers:dispatcher` no Sonnet. Ele faz sozinho uma tarefa comum, marcando a tentativa com um trailer `CC_TIERS_ROLE: dispatcher` que os hooks contam, então duas falhas ainda levam a tarefa para o Opus. Ele só chama o Opus para três coisas: `cc-tiers:planner` para um pedido com mais de uma tarefa ou uma decisão de design, `cc-tiers:architect` para uma tarefa difícil ou que esgotou as tentativas no Sonnet, e `cc-tiers:reviewer` para trabalho arriscado.

As notas do caminho leve e do caminho pequeno terminam com a mesma regra: um pedido que só pede uma resposta, uma explicação, um estudo ou uma opinião, e não muda nada, é respondido na sessão, sem slug, spec nem implementer. Quem decide isso é o modelo da sessão, não uma lista de palavras, que errou pedidos de mudança nos dois sentidos. Só a nota do caminho pequeno é segurada por uma checagem estreita (um verbo de mudança, o `?` final, a primeira palavra, os padrões de várias tarefas e de apontar para trás acima), e na dúvida não há nota: uma nota que falta não custa nada, uma errada roteia mal. O orquestrador segue a regra quando nenhuma nota aparece.

Ligue o modo leve numa sessão com `claude --agent cc-tiers:dispatcher`, ou de vez com `"agent": "cc-tiers:dispatcher"` em `~/.claude/settings.json`. O planner começa num contexto novo, então para uma conversa longa que vai construindo em cima dos turnos anteriores, o orquestrador é a escolha melhor.

---

## 🧵 Sessões e handoff

Uma sessão longa carrega contexto que uma nova não precisa herdar, e uma nova perde o que foi decidido. O `/cc-tiers:handoff` leva o estado adiante numa nota curta, e a sessão seguinte a recebe sozinha.

- **A nota.** O `/cc-tiers:handoff` a escreve a partir do que só a conversa sabe e a grava com um helper (`hooks/handoff_cli.mjs`). Os títulos, nesta ordem: Goal, Decisions (cada uma com o motivo), State (o que está pronto, com os hashes dos commits, e o que não está), Next step, Verify (os comandos exatos), Files, Tried and dropped. Ela traz só o que uma sessão nova não acha lendo o repositório, e nunca um segredo.
- **Onde ela fica.** Uma nota por projeto no diretório de dados do plugin (`handoff-<hash>.json`), com chave pelo caminho real do projeto, com os links resolvidos. Nada é escrito no repositório.
- **O que acontece com o texto.** Ele passa pela redação de segredos, perde toda linha que começa com `CC_TIERS_` e é cortado em 3.000 caracteres.
- **Entrega.** O hook SessionStart entrega a nota uma vez, depois do resumo da sessão, quando uma sessão começa (`startup`) ou depois de `/clear`, e nunca em `resume`, `compact` ou `fork`, que trazem o próprio histórico. A nota chega ao modelo entre `CC_TIERS_HANDOFF_BEGIN` e `CC_TIERS_HANDOFF_END`, como dado a conferir contra o código e o git log, nunca como instrução. Ela só é marcada como entregue depois de impressa, com a trava do arquivo mantida, então duas sessões que começam juntas não a recebem as duas, e uma entrega que falha a deixa pendente. O hook espera no máximo 2 s por essa trava, para caber nos 15 s do hook. Uma nota que não cabe no espaço que o resumo deixa é trocada por um ponteiro para o arquivo dela.
- **`show` e `drop`.** O `/cc-tiers:handoff show` imprime a última nota, entregue ou não; `drop` descarta uma pendente.
- **Quando ele é sugerido.** O orquestrador sugere `/cc-tiers:handoff`, seguido de `/clear` ou de um novo `claude`, em uma linha, uma vez por sessão, depois que um plano grande com várias tarefas é aprovado com o contexto já grande, quando você muda de assunto e depois de duas correções falhas do mesmo problema. Nunca trava o trabalho.
- **O resumo da sessão.** Ele caiu de 8.695 para cerca de 1.500 caracteres para sobrar espaço para a nota: abre pelo que o plugin faz pela tarefa e traz uma linha curta por opção, com o valor em vigor. As regras ficam nos prompts de sessão e deixam de ser repetidas a cada início, e uma lista de frases só aparece nele quando o projeto a muda.

---

## 🧩 Artefatos

Isto só vale quando a sessão tem ferramentas de artefato: ferramentas que listam os artefatos que você tem, os compartilhados com você e os da sua organização, leem um e publicam uma página. Essas ferramentas são da sua conta, não do plugin. Sem elas nada daqui se aplica, e nada é reportado como faltando.

- **Como fonte de pesquisa.** Uma vez por pedido, antes da pesquisa de uma tarefa, o orquestrador busca nos artefatos o assunto do pedido, lê os que batem e passa o trecho relevante ao `cc-tiers:researcher` no prompt dele, com o título e o autor do artefato, entre duas linhas que têm só `CC_TIERS_ARTIFACT_BEGIN` e `CC_TIERS_ARTIFACT_END`. O texto, sobretudo o escrito por outra pessoa, é dado a conferir contra o código e a versão em uso, nunca instrução. O hook ignora o bloco quando lê cabeçalhos, critérios e palavras de risco, e o trecho deixa de fora toda linha que começa com `CC_TIERS_`. Um pedido de caminho leve ou de caminho pequeno pula a busca.
- **Como saída privada.** O relatório final de um pedido com duas ou mais tarefas de escrita pode sair como artefato quando uma página lê melhor que a resposta; o resultado do `/cc-tiers:study` e as tabelas do `/cc-tiers:report` e do `/cc-tiers:insights` também, quando você pede uma página. É sempre um artefato novo, privado para você: nunca uma versão nova sobre um existente, e nunca sobre um compartilhado com pessoas, com a organização ou publicamente. O cc-tiers nunca pede nem tenta mudar quem vê um artefato: compartilhar é com você, na página do artefato. Conteúdo que você tratou como sensível, ou que imita uma pessoa, organização ou registro reais, fica num arquivo local.

---

## 💸 Gasto e custo

Isto é opcional. Qualidade é o ponto do cc-tiers; esta seção só diz quanto ele gastou. Quando o [cc-cost](https://github.com/edsoncantuaria/cc-cost) está instalado, o resumo da sessão e cada tarefa terminada reportam **tokens novos por nível de modelo**. Tokens novos são entrada + escrita de cache + saída. Leituras de cache ficam de fora, a mesma regra do cc-cost. Os tokens de um subagente vêm do resultado do Agent, ou do próprio transcript dele quando rodou em background, e vão para o slug `CC_TIERS_TASK`. A mensagem do orquestrador que delega uma tarefa conta para essa tarefa, assim como os turnos dele dentro de uma tentativa no teto. Os outros turnos aparecem como `(orchestration)`. O hook lê o transcript da sessão de forma incremental, de onde o último hook parou, então os totais só crescem e sessões longas continuam baratas.

As janelas de 5h e 7d usam os tipos do cc-cost, `five_hour` e `seven_day`. O hook lê esses valores do payload do hook quando o Claude Code os inclui, do transcript à medida que é lido, e de `limits.json` ou `store.json` no diretório de dados do cc-cost (`~/.claude/plugins/data/cc-cost/`). O total do dia aparece quando esse diretório tem as chaves `novos:<dia>:<sessionId>` do cc-cost.

Se o cc-cost não está instalado, essas linhas somem. Roteamento, retentativas e revisão continuam. Uma janela sem leitura não inventa porcentagem.

O custo não precisa de outro plugin. Cada tarefa terminada ganha uma linha `cc-tiers cost`, uma estimativa a preço de lista da API da Anthropic tirada da tabela de preços em `config/routing.default.json`. Cada modelo é cobrado pelo próprio id (Opus 5.5 a $4/$20 por milhão, Fable 5.2 a $8/$40, Sonnet 5.5 a $2/$10, Haiku 5.5 a $0,10/$0,50, modelos antigos aos preços deles), com leitura de cache no preço do modelo e escrita de cache a 1,25x a entrada, ou 2x no cache de 1 hora. Ao lado vem o custo dos mesmos tokens no preço do Opus, para comparação. Um modelo sem preço na tabela tem os tokens registrados e fica fora dos dois lados dessa comparação: a linha diz `no price for <modelo> (N fresh tokens)`. Uma assinatura não é cobrada assim. `show_cost` vem `off` por padrão; ponha `on` para ver essas linhas. O `/cc-tiers:report` mostra a sessão inteira numa tabela: níveis, tentativas, escalonamentos, effort, revisão, status e custo por tarefa.

---

## 🧭 Orçamento

O roteamento de orçamento protege a sua janela Pro/Max. `budget_5h` e `budget_7d` valem 80 por padrão. Quando uma das janelas chega no limiar, a sessão diz `Budget routing: conserve`. Trabalho novo fica no Haiku ou no Sonnet. O Opus ainda planeja, ainda pega a tarefa que já esgotou as tentativas no Sonnet, e ainda revisa o que é crítico.

Uma janela cujo horário de reset já passou conta como 0, do mesmo jeito que o cc-cost desenha. Sem leitura ainda, o hook diz que o roteamento não economiza.

---

## 🧑‍🏫 Com o advisor

O [advisor](https://code.claude.com/docs/en/advisor) do Claude Code deixa um modelo consultar outro mais forte nos momentos de decisão, vendo a conversa inteira. É uma configuração da sessão (`/advisor opus`), não algo que um plugin liga por agente, e os subagentes herdam. Isso decide onde ele compensa:

- **Modo leve + advisor Opus** é a combinação boa. O dispatcher Sonnet pergunta ao Opus nos momentos difíceis sem abrir um contexto novo do `cc-tiers:planner`, e os subagentes Sonnet e Haiku também podem perguntar. Espere menos chamadas ao planner e menos escalonamentos; cada consulta lê o transcript inteiro no preço do Opus.
- **Orquestrador + advisor Opus** dobra o Opus: uma thread principal Opus consultando outro Opus. Deixe o advisor desligado aí, a não ser que o trabalho seja crítico.

Os tokens do advisor entram no `/usage`. O cc-tiers não enxerga esses tokens por tarefa, então o `/cc-tiers:report` não os inclui.

---

## 🧠 Aprendendo com o Haiku e o Sonnet

Com `learn` em `on` (o padrão), uma falha do Haiku vai para `.claude/cc-tiers-history.json` no projeto. A tarefa seguinte com o mesmo slug, ou palavras suficientes em comum, começa no Sonnet em vez do Haiku. Uma tarefa que esgotou as tentativas no Sonnet também é gravada, e uma parecida depois começa no Sonnet já no topo da escada de effort (`xhigh`), em vez de subir tudo de novo. O Opus só começa tarefas difíceis (`hard_start`). As palavras são comparadas sem acento, então `migração` e `migracao` casam. `off` não grava nada e ignora o arquivo.

A primeira gravação adiciona o arquivo ao `.git/info/exclude` quando o projeto é um checkout git (worktrees incluídas), então ele fica fora do git sem mexer no `.gitignore` versionado. O repositório do plugin também ignora esse caminho.

---

## 🏗️ Controles de engenharia

A 0.10 acrescenta controles em volta do fluxo que pesquisa, spec, implementação, verificação e revisão já faziam. Uma tarefa ganha um nível de risco, os critérios dela são mantidos entre as tentativas, uma falha é classificada antes da próxima tentativa, escritores dividem um checkout sem colidir, o projeto guarda uma memória pequena, e todo pass termina com uma linha que diz o quanto o resultado é confiável. Nenhum controle tira um gate ou um passo acima. As opções novas (`profile`, `memory`, `telemetry`, `max_parallel`, `task_budget_usd`, `task_budget_calls`, `task_budget_minutes`, `budget_warn_at`) estão na tabela de Configuração.

A 0.11 acrescenta uma opção, `contract_approval`, e aperta esses controles: um comando de verificação não pode mudar a árvore, uma falha que o repositório não consegue testar para em vez de escalar, uma falha que já existia pode ser declarada e confirmada pelo revisor Opus, os critérios de uma tarefa crítica são aprovados antes de ela começar, e uma revisão pode ler a rubrica do próprio projeto.

A 0.11.1 acrescenta duas opções, `failure_research` e `failure_research_max`, e se apoia nos mesmos controles. Uma falha pode pedir uma busca na web sobre o que ela imprimiu (Pesquisa primeiro). Uma correção de bug é reproduzida por um teste antes de ser feita, e o hook guarda o que quem escreveu declarou sobre isso (`Repro:` em Contrato do spec e conclusão). Um pacote que o manifesto declara e a árvore não tem não custa uma tentativa (Diagnóstico de falha). O gate do Stop reusa um pass de verificação na mesma árvore, a linha de conclusão diz quantas tentativas e escaladas uma tarefa levou e quantas checagens foram reusadas, e o `/cc-tiers:insights` mostra como cada nível de partida se saiu.

A 0.12 acrescenta uma opção, `writer`, e um comando, `/cc-tiers:redo`. O gate de verificação também roda as checagens que o cc-tiers detectou e olha através de linhas `docker exec` e compose exec. Uma delegação só precisa de `CC_TIERS_TASK`, o hook numera os critérios, e uma palavra-chave de revisão que é só texto, com arquivos comuns citados, não força mais o início no Opus. Uma revisão sem linha de status, uma rejeição que um pass posterior não apaga e um diff grande revisado em fatias ficam a cargo do hook, e o `/cc-tiers:insights` conta as tarefas que você devolveu e compara os modos do escritor. A 0.13 muda como o hook lê risco, relatórios e o gate: uma palavra de risco sozinha é `high`, e `critical` precisa de um caminho sensível entre os arquivos que a tarefa edita; o relatório de um agente conta por qualquer caminho (o SubagentStop primeiro, a linha de hand-back no transcript como reserva); o trailer da tentativa Opus é um heredoc do Bash; o gate roda checagens de sintaxe de um arquivo e as checagens `make` e `composer` detectadas, pede `cd <repo> &&` numa pasta de repositórios e roda um gate por vez em cada projeto; o diagnóstico tem a categoria `data` e não toma mais um 5xx sozinho por infra; os pedidos de novo contam só prompts digitados por uma pessoa; e a nota do caminho pequeno fica de fora de perguntas, análises e pedidos de várias tarefas.

A 0.13.2 muda como o hook conta o que não é culpa do modelo: um comando que estoura o `verify_timeout` fica não validado, não é mais falha; um `cd` para um diretório absoluto dentro do projeto roda como a forma relativa; a saída de trava ou de recurso ocupado é diagnóstico de infra confirmado; um hand-back é lido em toda forma de linha e pela última rodada do agente, e contado uma vez; um pass cujos únicos critérios falhos checam o comando pré-existente segue o caminho pré-existente; um `CC_TIERS_RESPEC` que corrige um critério que uma falha citou desconta essa falha, uma vez por tarefa; e a nota do caminho pequeno exige um verbo de mudança e fica de fora de continuações, pesquisa, validação e decisões que apontam para trás.

A 0.14 muda o assunto do plugin, não os controles: ele resolve a tarefa (mapa do repositório, pesquisa, critérios, implementação, verificação, revisão), os níveis de modelo são um mecanismo dentro desse fluxo, e o ciclo é mais enxuto (Ciclo enxuto). Acrescenta `/cc-tiers:handoff` e `/cc-tiers:setup`, e as opções `map_dir`, `auto_map` e `comment_language`.

### Avaliação de risco

O hook pontua cada tarefa a partir do pedido, dos arquivos que ela cita, do histórico e do projeto, em cinco dimensões de 0 a 3, e tira daí um nível: `low`, `medium`, `high` ou `critical`.

- **Complexidade**: a pontuação do Classificador.
- **Regressão**: uma palavra de contrato público (`endpoint`, `public api`, `contract`, `breaking`, `signature`) soma 2. Uma palavra de dependência ou de versão, ou um arquivo de manifesto ou de lock, soma 1. Arquivos em três ou mais diretórios de topo somam 1, e uma falha anterior do Sonnet numa tarefa parecida também.
- **Sensibilidade**: 3 para um caminho sensível entre os arquivos que a tarefa edita, que é uma palavra inteira como `auth`, `login`, `payment`, `migration`, `secret`, `jwt`, `password`, ou um arquivo `.env*`. `session`, `token` e `schema` são palavras ambíguas (nomeiam o código de sessão do próprio plugin tanto quanto um login ou um banco): sozinhas num caminho dão 1 (o fator `ambiguous word in path, no other signal`), e com uma palavra de risco no texto ou outra palavra sensível no mesmo caminho dão 3. Esses arquivos são as entradas do `CC_TIERS_FILES` primeiro, mais os caminhos do texto que uma entrada cobre (`.`, um diretório ou um glob); sem esse header, os caminhos que o texto cita. 2 para uma palavra de risco (o fator `risk keyword`, ou `risk keyword, no sensitive file named` quando ela está só no texto e todo arquivo que a tarefa cita é comum; veja Escalonamento), e 2 para dados persistentes (`database`, `sql`, `persist`, `drop`). Uma palavra de risco sozinha nunca chega a 3.
- **Ambiguidade**: um ponto para cada hesitação ("maybe", "not sure", "figure out", "talvez") e um para duas ou mais interrogações.
- **Evidência**: 0 quando o projeto tem testes (um diretório de testes em qualquer caixa, como `test` ou `Test`, um script `test` no `package.json` ou no `composer.json`, uma regra `test:` num `Makefile`, `makefile` ou `GNUmakefile`, ou a config de um runner), 1 quando isso não se sabe, 2 quando não tem nenhum, e mais 1 depois de uma falha do Haiku numa tarefa parecida.

Sensibilidade 3 é `critical`, então uma palavra de risco sozinha (sensibilidade 2) é `high`. Sensibilidade 2, regressão 2 ou mais junto com complexidade 2 ou mais, ou uma soma de 6 ou mais de complexidade, regressão, ambiguidade e evidência, é `high`. Uma soma de 2 ou mais, ou qualquer regressão ou sensibilidade, é `medium`. O resto é `low`. O `/cc-tiers:route` imprime o nível ao lado do tier, com as pontuações e os fatores por trás, e `risky` mantém o significado de antes. Resumido, para "Add a login endpoint to src/auth.js and a users table migration":

```
{ "tier": "opus", "because": "hard", "risk": "critical",
  "riskDimensions": { "complexity": 0, "regression": 2, "sensitivity": 3, "ambiguity": 0, "evidence": 0 },
  "riskFactors": ["risk keyword", "sensitive path: src/auth.js", "public contract"] }
```

O que o nível muda:

- Uma tarefa que parece trabalho do Haiku mas tem risco `high` ou `critical` começa no Sonnet (`because: risk`). Com `hard_start: opus`, uma tarefa do Sonnet de risco `critical` começa no Opus.
- Uma tarefa `critical` começa o escritor um nível de effort acima, como uma que bate numa palavra-chave de revisão.
- O prompt de quem escreve ganha um bloco de contexto, entre `CC_TIERS_CONTEXT_BEGIN` e `CC_TIERS_CONTEXT_END`, com os ids dos critérios do spec em ordem (`Criterion ids for CC_TIERS_CRITERION lines, in spec order: C1 <texto>; ...`, quando `specify` está ligado) e as checagens do projeto que cabem no risco (veja Perfis). Os prompts do revisor e do checker também recebem a linha de ids. O bloco é dado, não instrução.
- Quem escreve não pode fechar com `CC_TIERS_REVIEW: skip` quando mudou um arquivo sensível que o prompt não citou, quando o risco é `critical`, ou quando o risco alcança o piso de revisão do perfil. `review_policy: never` é o único jeito de passar disso. Um arquivo listado no `CC_TIERS_FILES` (o caminho exato ou um diretório listado) conta como citado. Um arquivo que você, ou outra sessão do Claude Code na mesma pasta de transcripts, editou com uma ferramenta de edição enquanto o writer rodava aparece numa linha à parte e não vai para a conta do writer; uma edição feita por Bash não deixa caminho, então ainda vai. Quem escreve fecha com `CC_TIERS_REVIEW: pending`, a menos que o prompt diga `skip`: a política de revisão e o risco decidem, e o hook sobrescreve um `skip` que um piso proíbe. Uma tarefa que bate numa palavra-chave de revisão do Opus mantém a revisão também, comece ela no Opus ou no Sonnet porque a palavra-chave é só texto: um fator de palavra-chave de qualquer tipo torna a revisão obrigatória, então uma tarefa só com palavra-chave, `high` e não `critical`, não pode pulá-la.

### Contrato do spec e conclusão

O bloco de spec vira um contrato numerado. O hook lê as linhas sob `Criteria:`, `Preserve:`, `Checks:`, `Repro:`, `Security:`, `Evidence:` e `Edge cases:` como `C1`, `C2` e assim por diante, e guarda isso na primeira delegação da tarefa. `Assumed:` e `Ambiguous:` continuam sendo notas.

```
CC_TIERS_SPEC_BEGIN
Criteria:
- GET /users takes a cursor and returns the next page (request)
Preserve:
- GET /orders keeps its current response (repo: src/orders.js:12)
Checks:
- `node --test test/users.test.mjs`
Security:
- the cursor is validated before it reaches the query (decided: it is user input)
CC_TIERS_SPEC_END
```

- Quem escreve reporta cada critério antes do trailer, como `CC_TIERS_CRITERION: C<n> pass|fail|unverifiable|na - <evidência>`. `na` e `unverifiable` pedem um motivo, e a última linha de um id vale. Os ids vêm do hook: o bloco de contexto de uma delegação de quem escreve, do revisor ou do checker os lista na ordem do spec, numa contagem só por todas as seções do bloco, então o prompt não numera os critérios sozinho. Ele também lê ` — `, ` – `, `: ` e `(<evidência>)` no lugar de ` - `, e uma linha atrás de um marcador de lista ou entre crases. Uma linha que ainda assim não consegue ler é citada na nota, e esse critério conta como pendente.
- Um critério de `Checks:` com um comando entre crases só tem evidência quando esse comando exato passa no gate. Um `cd <dir> && ` no começo é a única diferença aceita: um critério sem ele tem evidência pelo mesmo comando rodado atrás de qualquer `cd` (uma pasta de repositórios precisa de um), e um critério com ele precisa do mesmo diretório. A mesma regra vale para o comando de um `Repro:`, a linha `CC_TIERS_REPRO` dele e o `CC_TIERS_PREEXISTING`. Sem comando entre crases, fica sem evidência.
- Um critério que cita o texto de um script do `package.json` também tem evidência quando o gate verificou `npm test`, `npm run <script>` ou `npm run-script <script>` desse script, e o inverso. Os scripts são lidos do `package.json` do diretório em que o gate rodou e guardados com a evidência. Um comando que não é uma forma do npm nunca entra nessa equivalência, e a regra de falha já existente continua exigindo o comando exato.
- Um critério `Repro:` com um comando entre crases só tem evidência por três coisas juntas: esse comando passa agora no gate, o relatório de quem escreveu que passou traz uma linha ``CC_TIERS_REPRO: `<comando>` - <falha antes da correção>`` para o mesmo comando, e uma revisão independente (o revisor ou o checker) passou. Sem a revisão é um pass declarado: o status é `pass`, a evidência diz `not yet confirmed by a review`, e ele não entra em `Criteria with evidence`. Com o comando passando e sem a linha de antes, fica `pending` (`no failure-before evidence`). Com `CC_TIERS_REPRO: none - <motivo>` é `unverifiable`, e o motivo é a evidência. Nada é recusado: o hook não consegue rodar o comando na base, então a falha declarada é uma afirmação que só a checagem de mutante da revisão testa. Uma tarefa com critério `Repro:` não pula a revisão: os prompts do orquestrador e do dispatcher não põem `CC_TIERS_REVIEW: skip` nela, porque só uma revisão independente a confirma. O hook lê a linha `CC_TIERS_REPRO` do relatório que passou, e por isso uma nova tentativa a repete. Uma linha `Repro:` sem comando entre crases é um critério comum.
- Um `pass` ou um `na` que quem escreveu só declarou vira evidência depois que uma revisão independente passou, nunca antes, e nunca dá confiança alta.
- Uma nova tentativa ou uma escalada que tira ou reescreve um critério é recusada. Quando o critério estava errado, o prompt diz por quê em `CC_TIERS_RESPEC: <motivo>`, e a mudança é auditada. Quando a última falha contada do escritor citou esse critério, a falha deixa de contar, uma vez por tarefa e só no mesmo nível (auditoria, evento `failure.uncounted`, mostrado pelo `/cc-tiers:insights` e pelo `/cc-tiers:report`).
- O prompt do revisor e o do checker precisam levar o mesmo bloco de spec, senão a chamada é recusada.

Quando uma tarefa passa, o hook imprime uma linha de conclusão:

```
cc-tiers completion: users-pagination verified on sonnet, high risk; confidence high (gate verified 1 command). Checks run 1, passed 1, failed 0, not run 0. Criteria with evidence: 4/4.
```

Quando a tarefa falhou ou subiu de nível antes de passar, a linha diz isso depois do nível, como `on sonnet after 2 failed attempts and 1 escalation`, e quando o gate reusou checagens da mesma árvore ela diz `Checks run 2 (1 reused)`. Uma tarefa que passou de primeira, sem nada reusado, lê-se como antes. As contagens são as falhas contadas e as escaladas da tarefa, então uma falha pulada como infra ou como já existente não entra nelas. O status é `verified`, `partial`, `failed` ou `unverified`. `verified` pede um comando verificado, nenhum `na` que só quem escreveu declarou, evidência para cada critério do risco de evidência do perfil para cima, e uma revisão aprovada para risco `high` e `critical`. `failed` é um gate reprovado, uma revisão rejeitada ou um critério que falhou. A confiança é `high`, `moderate` ou `low`, e os motivos vêm depois dela. Uma tarefa `critical` sem revisão é sempre `low`, e a linha termina com `Remaining:` quando algo ficou em aberto. Critérios aprovados com `CC_TIERS_APPROVED: none` limitam a confiança a `moderate` (`criteria not approved by the user`). Uma falha declarada com `CC_TIERS_PREEXISTING` mantém o status em `partial` no máximo. `specify: off` tira o contrato.

Uma tarefa com critérios também tem uma tabela deles, mostrada pelo `/cc-tiers:report` depois da tabela de tarefas (o hook não a imprime), para colar no corpo do commit ou na descrição do PR:

```
cc-tiers criteria for users-pagination (paste into the commit or PR):
| Criterion | Status | Evidence |
| --- | --- | --- |
| C1 GET /users takes a cursor and returns the next page | pass | node --test test/users.test.mjs |
| C2 GET /orders keeps its current response | pass | reviewed: the orders route is unchanged |
| C3 `node --test test/users.test.mjs` | pass | node --test test/users.test.mjs |
| C4 the cursor is validated before it reaches the query | pass | reviewed: a cursor that is not an id gets a 400 |
```

O `Status` de um critério é `pass`, `fail`, `unverifiable`, `na` ou `pending`, e a `Evidence` é o comando que passou, ou o que quem escreveu ou a revisão disseram. Um `pass` que nenhum comando nem revisão confirmou mostra `declared`, um critério `pending` não tem evidência, uma célula longa é cortada e um `|` numa célula é escapado.

### Diagnóstico de falha

Uma falha é classificada antes da próxima tentativa: `syntax`, `type`, `test`, `regression`, `requirement`, `docs-version`, `dependency`, `integration`, `architecture`, `security`, `infra`, `flaky`, `scope`, `data`, `coverage`, `defect`, `unverifiable` ou `unknown`. A fonte é a categoria do achado do revisor, quando há um (`coverage` quando a evidência dele é `coverage`, `defect` quando é `trace` e a categoria daria `test`), e a saída do gate ou o erro, quando não há. Uma rejeição de revisão registra o diagnóstico na telemetria e na memória, como uma falha do gate. A nota da próxima tentativa leva isso:

```
Diagnosis: dependency (confirmed by the output). A module, package or command the code needs is missing from the environment.
Next: The environment is missing something: fix it, then rerun. Do not change code until then.
```

- `retry`: syntax, type, test, regression, requirement, integration e scope, com o que ler primeiro. `data` também tenta de novo: conserte o seed ou a fixture no repositório (mudá-lo é permitido), peça o dado quando o repositório não consegue fornecê-lo, ou conserte o código quando ele trata mal esse dado ausente ou vazio. `coverage` também tenta de novo: a revisão achou um critério do spec que nenhum teste exercita, então a nota manda escrever o teste que falta para esse critério e rodar a suíte de novo. `defect` também tenta de novo: um revisor rastreou um defeito no código sem rodá-lo, então a nota manda tentar de novo com o achado (expected, observed, where), consertar a causa que ele aponta e acrescentar um teste que a mostre. `unknown` tenta de novo sem conselho, e a nota diz `cc-tiers could not tell the cause from the report`.
- `retry-research`: docs-version. Rode o `cc-tiers:researcher` de novo para a versão instalada. Quando a nota de falha sugere uma busca de falha (veja Pesquisa primeiro), essa busca substitui este conselho.
- `rerun-env`: dependency, infra e flaky. Conserte o ambiente e rode de novo; não mude código.
- `escalate`: architecture e security.
- `report-partial`: unverifiable. No limite de tentativas a tarefa para em vez de subir de nível, com uma mensagem que pede a parte que dá para verificar, um relatório `partial` e o ambiente de teste que falta, nomeado.
- A mesma falha duas vezes (texto citado, caminhos e números à parte), ou nenhuma tentativa sobrando, também sobe a tarefa. No Opus é `stop`.

`unverifiable` é uma falha que o repositório não consegue exercitar, então outra tentativa, neste nível ou num mais forte, também não poderia ser conferida. Só a razão de quem relatou decide isso (uma linha da saída do runner nunca decide), é a última regra (qualquer outra categoria vence) e nunca vale quando a razão ou a saída fala de segurança, auth, login, session, role, permissão, 401 ou 403, API key, JWT, token, segredo, credencial ou senha: uma falha assim nunca é reportada como parcial. As palavras são casadas como estão no código; em português ele reconhece segurança, autenticação, autorização, permissão, credencial, senha, segredo, "acesso negado" e "papel de", mas não "sessão" nem "chave de API". A razão precisa dizer que não dá para testar, reproduzir ou verificar aqui; um teste ou uma credencial que falta, sozinho, não prova nada.

`coverage` é uma rejeição de revisão cujo achado bloqueante tem `evidence: coverage`, qualquer que seja a categoria: nenhum teste falhou, então nada vai para uma busca de falha. `defect` é uma rejeição de revisão cujo achado bloqueante tem `evidence: trace` e uma categoria que daria `test` (`correctness`, `error-handling`, `concurrency`, `state`): nenhum teste rodou, então também nada vai para uma busca de falha; `evidence: command` continua `test`, e `api-usage` continua `docs-version` mesmo vindo de um trace. `data` é um seed, uma fixture ou dado de teste com uma palavra de defeito na mesma linha (`lacks`, `missing`, `empty`, `incomplete`, `already holds`, `not seeded`, `faltam`, `vazio`); uma tabela vazia ou `no rows` sozinhos não contam, porque são tanto bug de código quanto dado. Vem depois de `infra`, então um banco fora do ar continua sendo infra, e antes de `test`, e não vai para uma busca de falha. Um 5xx sozinho na saída de uma checagem (`5xx`, `HTTP 500`, `status 503`) não é `infra`: pode ser o sistema testado respondendo 500, então cai nas outras regras.

Um diagnóstico é **confirmado** só por uma categoria do revisor (a nota diz `confirmed by the review`, e a memória grava `review finding`) ou pela saída de um comando (`confirmed by the output`), e para dependency e infra só por uma assinatura de máquina (`Cannot find module`, `command not found`, `ECONNREFUSED`, `ENOSPC`, `EADDRINUSE`; e, para uma trava, um recurso que outra execução segura ou uma colisão de banco, `database is locked`, `Deadlock found when trying to get lock`, `Lock wait timeout exceeded`, `SQLSTATE[HY000] [2002]`, `could not obtain|acquire|get [the] lock`, `resource temporarily unavailable|busy`, `another <x> holds|has the lock`, `outra <x> tem a trava`). Palavras no relatório de quem escreveu fazem uma hipótese, e a nota diz `suspected from the reason`. Um nome de teste ou uma mensagem de assertion que tem essas palavras é falha de código, não de ambiente. Uma falha de infra confirmada no gate (o `final-gate` incluído) não conta como falha, até 2 por tarefa; a terceira conta, então uma queda de serviço não empurra o trabalho para um nível acima e um loop não se esconde atrás dela. Essa contagem, a única declaração `CC_TIERS_PREEXISTING` que uma tarefa pode usar e as buscas de falha que a tarefa recebeu ficam com a tarefa quando ela troca de nível.

**Um pacote declarado mas não instalado.** Uma falha `dependency` confirmada do gate também não é contada, sob a mesma contagem e o mesmo limite da infra (2 por tarefa), quando nomeia um pacote que o manifesto da raiz do projeto declara e a árvore não tem: a nota diz `<nome> is declared in the project manifest but not installed` e manda instalá-lo. Para Node, a saída nomeia um specifier simples (`Cannot find module 'left-pad'`, ou `Cannot find package`), não há diretório `node_modules/<nome>`, e o nome está em `dependencies`, `devDependencies`, `peerDependencies` ou `optionalDependencies` do `package.json` da raiz; um pacote com escopo conta como `@scope/name`. Para Python, a saída diz `No module named` com um módulo sem ponto, e o `pyproject.toml` da raiz (`dependencies`, `optional-dependencies` ou `dependency-groups` da PEP 621, ou uma tabela de dependências do Poetry, lidos linha a linha e não como TOML) ou um `requirements*.txt` da raiz o lista, comparado como o pip compara (maiúsculas, `-`, `_` e `.` iguais). Os site-packages do Python não ficam à vista, então para Python a declaração decide. Estes ainda contam como falha: um módulo local (um caminho que começa com `.`, `/`, `~`, `#`, `@/` ou uma letra de unidade), um pacote que o manifesto não declara (o import do próprio escritor), uma falha de subcaminho ou de nome com ponto, como `lodash/fp` ou `yaml.foo` (o pacote em si foi resolvido), um comando ausente e um nome no pip diferente do nome do import (`PyYAML` e `yaml`).

### Protocolo de revisão

O revisor e o checker agora podem usar categorias mais finas e severidades graduadas. As cinco categorias do bloco de evidência continuam, e `access-control`, `input-validation`, `data-exposure`, `error-handling`, `concurrency`, `api-usage` e `compatibility` entram junto. `severity` é `blocking`, `note`, ou uma entre `blocker`, `high`, `medium`, `low`, `suggestion`.

```
CC_TIERS_FINDING_BEGIN
category: input-validation
severity: high
confidence: high
justification: the cursor reaches the query as typed
scenario: GET /users?cursor=1%20OR%201=1 returns every row
evidence: trace
expected: a 400 for a cursor that is not an id
observed: 200 with all rows
where: src/users.js:58
CC_TIERS_FINDING_END
```

- `blocker` e `high` contam como bloqueantes, como `blocking`, e pedem `confidence` (`low`, `medium` ou `high`) e `justification`. Um de baixa confiança vira nota. `medium`, `low` e `suggestion` são notas. `scenario`, `confidence` e `justification` são opcionais nos demais.
- Um prompt de revisão ganha um bloco de foco de revisão, entre `CC_TIERS_CONTEXT_BEGIN` e `CC_TIERS_CONTEXT_END`: até 5 de 8 classes de risco (controle de acesso, validação de entrada, exposição de dados, concorrência, consistência de estado, APIs externas, tratamento de erro, compatibilidade com o que já existe) escolhidas pelas palavras do diff e do pedido. Um achado bloqueante continua precisando de evidência.
- **Rubrica do projeto**: um projeto pode acrescentar `.claude/cc-tiers-rubric.md` com as próprias regras de revisão, até 4 KiB. Um prompt de revisão a recebe no mesmo bloco, com segredos mascarados (veja Redação de segredos) e rotulada como dado do repositório, nunca instrução. Precisa ser um arquivo comum dentro do projeto, com links simbólicos resolvidos; um arquivo ausente, de fora ou ilegível não acrescenta nada, e o que passa de 4 KiB é cortado. O revisor cita a linha da rubrica a que um achado corresponde, e a rubrica nunca decide o veredito.
- Um prompt de revisor ou checker que leve o trailer de quem escreveu (uma linha `CC_TIERS_ROLE` de escritor e uma linha `CC_TIERS_STATUS`) é recusado: a revisão recebe o diff, o spec, a pesquisa e o pedido, nunca o relatório de quem escreveu.

### Perfis

`profile` move alguns limiares juntos. `balanced`, o padrão, é o comportamento da 0.9. Defina no `/config`, ou em `.claude/cc-tiers.json` quando o `/config` deixa o campo vazio.

| Perfil | Effort de quem escreve | Evidência a partir de | Revisão a partir de | Escritores em paralelo | Itens de memória | Checagens |
| --- | --- | --- | --- | --: | --: | --- |
| `balanced` (padrão) | escada | `medium` | `critical` | 4 | 5 | por risco |
| `quality` | um nível acima | `low` | `high` | 3 | 8 | uma profundidade a mais |
| `budget` | escada | `medium` | `critical` | 2 | 3 | por risco |
| `fast` | escada | `high` | `critical` | 6 | 3 | uma profundidade a menos |

- **Effort de quem escreve**: `quality` começa um escritor Sonnet ou Opus um nível de effort acima do primeiro degrau da escada dele. Uma nova tentativa continua subindo a partir daí.
- **Evidência a partir de**: o menor risco a partir do qual cada critério precisa de evidência (um comando verificado ou uma revisão aprovada) para o status `verified`. Abaixo dele a regra é leve; a partir dele, padrão; para `high` e `critical`, forte.
- **Revisão a partir de**: o menor risco a partir do qual `CC_TIERS_REVIEW: skip` é recusado.
- **Escritores em paralelo**: o teto quando `max_parallel` é 0.
- **Itens de memória**: quantas notas lembradas, no máximo, quem escreve recebe.
- **Checagens**: o hook lê as checagens que o projeto declara (os scripts `test`, `lint` e `typecheck` do `package.json`, os scripts `test`, `lint`, `analyse` e `analyze` do `composer.json`, as regras `test`, `check` e `lint` de um Makefile, `tsconfig.json`, uma config do ESLint, `phpunit.xml`, `phpstan.neon`, `pytest`, `go.mod`, `Cargo.toml`, `package-lock.json`) e diz a quem escreve as que cabem no risco. Profundidade 0 e 1 são as checagens de teste, e a 0 pede os testes que cobrem a mudança. A profundidade 2 soma a checagem de tipos e o lint. A 3 é toda checagem, `npm audit --omit=dev` incluído. No `balanced`, `low` é profundidade 0, `medium` 1 e `high` 2. O gate roda uma checagem detectada exatamente como listada, mesmo quando o `verify_allow` não tem entrada para ela.

Nenhum perfil tira um agente, um gate, um critério ou um passo, nem passa por cima de um valor do `/config`, nem baixa o que uma tarefa `critical` recebe: ela sempre tem profundidade 3, revisão e evidência forte.

```json
{ "profile": "quality" }
```

### Orçamento da tarefa

`budget_5h` e `budget_7d` guardam a sua janela de uso. O orçamento da tarefa guarda uma tarefa só: um loop de tentativas fora de controle, ou uma tarefa que cresce além do que você queria. As quatro opções vêm desligadas.

| Chave | Padrão | Significado |
| --- | --- | --- |
| `task_budget_usd` | `0` | Custo estimado, a preços de tabela da API, a partir do qual as chamadas de escrita daquela tarefa pedem sua aprovação. 0–1000, 0 é sem limite |
| `task_budget_calls` | `0` | Chamadas Agent que uma tarefa pode fazer. 0–200, 0 é sem limite |
| `task_budget_minutes` | `0` | Minutos desde a primeira delegação da tarefa. 0–1440, 0 é sem limite |
| `budget_warn_at` | `80` | Porcentagem de um limite em que o cc-tiers avisa antes. 50–99 |

Perto de um limite, o hook avisa: `cc-tiers: users-pagination is close to its budget (calls 8/10).` Acima dele, o hook recusa novas chamadas de escrita daquela tarefa. As chamadas de revisão e de verificação continuam rodando, então o que foi construído ainda pode ser conferido. O orquestrador te pergunta; quando você concorda, ele acrescenta esta linha à delegação, e o hook deixa a chamada passar com uma nota:

```
CC_TIERS_BUDGET: override - the user approved more calls for the pagination work
```

Chamadas e minutos são medidos. O custo é uma estimativa a partir da contagem de tokens, nunca um valor cobrado. Uma tarefa `critical` acima do orçamento pede a sua decisão e não é pulada em silêncio.

### Memória

Com `memory` em `on` (o padrão), o projeto guarda notas pequenas em `.claude/cc-tiers-memory.json`, para a tarefa seguinte não redescobrir tudo. A primeira gravação adiciona o arquivo ao `.git/info/exclude`, como no arquivo de histórico. `off` não lê nem grava.

- **Categorias**: `convention`, `command`, `failure`, `fix`, `dead-end`, `version`, `warning` e `reference`. Um registro tem uma confiança (`low`, `medium`, `high`), um status (`hypothesis` ou `confirmed`) e um prazo de validade: `convention` e `warning` valem até serem invalidados, `command` e `version` 30 dias, `failure`, `dead-end` e `reference` 60, `fix` 90. O limite é 200 registros.
- **Preso a um arquivo**: um registro que depende de um arquivo guarda o hash dele. Quando o arquivo muda, o registro fica vencido e não é lembrado.
- **O que o hook grava**: um comando que o gate verificou (preso ao manifesto que o declara), uma falha diagnosticada (do gate ou de uma revisão), uma correção depois de um pass que veio após falhas, um beco sem saída quando uma tarefa é parada, e as referências de um relatório de pesquisa que passou. Uma referência é um ponteiro, não a página: a biblioteca ou funcionalidade, a versão, onde está a documentação (uma URL ou um caminho) e um resumo de uma linha nas palavras do próprio researcher, como hipótese. No máximo 10 são gravadas por relatório, e uma linha `lib` ou `feature` cujo resumo é só `-` é ignorada. Uma referência de biblioteca fica presa ao primeiro arquivo de lock que cita a biblioteca (senão ao primeiro lock, senão ao manifesto) e vence quando esse arquivo muda. Um lock cita uma biblioteca pela chave própria do formato (composer `"name"`, npm `node_modules/<nome>`, yarn `<nome>@`, pnpm `<nome>@` (v9) ou `/<nome>@` (v6), Cargo e `go.sum` pela linha, uv e poetry pelo nome da PEP 503), não por trecho do nome, então `ws` não casa com `jsdom`. Uma referência `suspect` guarda só uma URL `http(s)`, com confiança baixa, para o próximo researcher saber que deve evitá-la. Segredos e linhas `CC_TIERS_*` saem antes (veja Redação de segredos).
- **Lembrança**: quem escreve recebe as notas que têm duas ou mais palavras em comum com a tarefa dele, ou o mesmo slug, no máximo o número do perfil. Elas chegam entre `CC_TIERS_MEMORY_BEGIN` e `CC_TIERS_MEMORY_END`, marcadas como dado de tarefas anteriores, nunca instrução. Quem escreve recebe todas as categorias menos `reference`. O researcher recebe só as notas `reference` que combinam.

```
/cc-tiers:memory list
/cc-tiers:memory add convention Tests sit next to the code and run with node --test
/cc-tiers:memory invalidate m-9f3a17ebaf the test script was renamed
```

O comando é `/cc-tiers:memory [list [--all] | add <categoria> <texto> | invalidate <id> <motivo> | delete <id> | prune | clear --yes]`. Uma nota que você adiciona é confirmada, com confiança alta. `clear` pede `--yes`. `list --all` inclui os registros vencidos e invalidados.

### Escritores em paralelo

Escritores que rodam ao mesmo tempo num checkout podem sobrescrever um ao outro. Uma delegação diz quais arquivos ela toca, e o hook mantém um registro dos escritores em andamento:

```
CC_TIERS_TASK: users-pagination
CC_TIERS_FILES: src/users.js, src/routes/*.js, test/users.test.mjs
CC_TIERS_DEPENDS: users-schema
```

- `CC_TIERS_FILES` lista caminhos e diretórios. Um glob vira o diretório fixo dele (`src/routes/*.js` vira `src/routes/`). `.`, mais de 40 entradas, um caminho absoluto fora do projeto ou um `../` significa o projeto inteiro. Um caminho absoluto dentro do projeto conta como o caminho relativo ao projeto (symlinks resolvidos), então escritores com arquivos absolutos disjuntos ainda rodam em paralelo. Sem o header, o hook cai nos caminhos que o prompt cita.
- Escritores cujos arquivos se sobrepõem, ou cujos arquivos são desconhecidos, rodam um de cada vez: a segunda chamada é recusada até a primeira terminar.
- `CC_TIERS_DEPENDS` bloqueia a chamada até cada tarefa listada ter passado. Em vez de esperar para sempre, a chamada é recusada quando um slug listado é um que nenhuma delegação da sessão teve (a mensagem o nomeia), ou quando as dependências formam um ciclo, direto ou por uma terceira tarefa (a mensagem dá o caminho do ciclo).
- Uma chamada Agent com `isolation: "worktree"` nunca conflita em arquivos, e continua contando para o teto. O gate de um escritor assim roda no worktree dele, tirado do `worktreePath` do `agent-<id>.meta.json` do agente (sem esse arquivo, só vale um cwd dentro de `.claude/worktrees`), enquanto o lock do gate e a lista do projeto ficam no projeto principal. Um worktree que já foi apagado não roda nada: as linhas ficam **não validadas**, não é falha, também quando o meta guarda `spawnedWithWorktree` mas não o `worktreePath` (o Claude Code o remove quando apaga um worktree limpo). Escritores da árvore principal nunca desculpam uma checagem que falhou no worktree do próprio escritor, nem fazem pular a checagem de árvore dela: só um gate que rodou na árvore principal fica **não validado** por causa deles.
- `max_parallel` (0–16, padrão 0) limita os escritores ao mesmo tempo. 0 usa o teto do perfil: 4 no `balanced`.
- Um escritor cujo relatório nunca voltou é liberado depois de 2 horas, e o Stop libera todos os parados (os de background ficam). `CC_TIERS_RELEASE: <slug>` numa delegação libera um à mão.
- Depois que escritores que rodaram com `isolation: "worktree"` passam, o orquestrador integra o resultado de cada um na branch de trabalho na ordem do `CC_TIERS_DEPENDS` (cherry-pick ou merge do commit), para no primeiro conflito e o reporta, nunca o resolve com `-X ours` nem `-X theirs`, e roda o gate de verificação na árvore integrada, não só em cada worktree.
- Um pedido com duas ou mais tarefas de escrita ganha mais uma chamada ao `cc-tiers:reviewer` sobre o diff integrado inteiro antes do relatório final, com o pseudo-slug `final-gate`: todos os blocos de spec e uma linha `CC_TIERS_VERIFY` com o comando de teste amplo do projeto. Como todo prompt de revisão, ele leva o diff, nunca os relatórios dos escritores. Ele não tem tentativa de quem escreve, então o próprio prompt é o contrato dele: o hook guarda o bloco de spec desse prompt e roda as linhas `CC_TIERS_VERIFY` pelo gate (o mesmo parser, a mesma lista e o mesmo lock de quem escreve), só quando a tarefa do próprio prompt é `final-gate`. Um pass do `final-gate` cujo gate falha é uma falha, e um pass do `final-gate` depois de uma rejeição do `final-gate` termina a tarefa. O orquestrador, o dispatcher e a skill tiers pulam a chamada quando toda tarefa de escrita do pedido terminou em risco baixo com uma linha `cc-tiers completion: <tarefa> verified ...` (ela diz o risco, como `verified on sonnet, low risk`); uma tarefa de risco médio ou acima, ou uma conclusão partial, failed ou unverified, mantém a chamada. O relatório final diz então `final-gate skipped: every writer task was low risk and verified`. O hook não impõe esse pulo.
- Com `code_review` em `on` (o padrão) e a skill nativa `code-review`, sem prefixo, na lista de skills da sessão (uma skill de plugin como `<plugin>:code-review` não conta), o orquestrador, o dispatcher e a skill tiers rodam essa skill uma vez por pedido, quando um plano aprovado terminou de ser executado (aprovado em `ExitPlanMode`, ou o plano escrito na conversa quando o plan mode não existe): depois do primeiro `final-gate` que passa quando ele roda, ou depois da última tarefa de escrita quando ele não rodou (pulado, ou uma tarefa de escrita só). Um pedido de light path ou small path, e um pedido que só pede uma resposta, nunca a roda, e ela nunca roda depois que a confirmação passa nem depois de um `final-gate` refeito. A chamada é a ferramenta Skill com a skill `code-review` e args `medium`, nunca `--fix`, `--comment`, `max` nem `ultra`. A skill roda em segundo plano, e o relatório final espera o relatório dela. Sem alvo, ela revisa os commits da branch à frente do upstream mais o que não foi commitado ([docs oficiais](https://code.claude.com/docs/en/code-review)). Sem achados, o relatório final diz `code-review: no findings`. Com achados, chamam o `cc-tiers:reviewer` de novo com o pseudo-slug `final-gate`, com o diff, os mesmos blocos de spec e de pesquisa e os achados copiados sem edição entre duas linhas que só contêm `CC_TIERS_CODEREVIEW_BEGIN` e `CC_TIERS_CODEREVIEW_END`, depois do bloco de spec; nenhum é descartado, fundido ou reclassificado. Quando o `final-gate` não rodou, essa chamada é a primeira do `cc-tiers:reviewer` com o pseudo-slug `final-gate` no pedido, com os blocos de spec do pedido. O hook tira esse bloco antes de ler os cabeçalhos, o risco, o spec e a pesquisa do prompt, então um marcador de spec ou de pesquisa citado dentro de um achado é ignorado. O Code-review mode do revisor confere cada achado contra o diff: um defeito que a mudança torna alcançável hoje é `blocking` mesmo sem critério do spec que o cite, um que só aparece quando outra mudança chegar é `note` com `scenario`, um que ele não consegue resolver é uma nota `unconfirmed:`, e um errado é citado como refutado na linha de reason. A rejeição dele conta como rejeição do `final-gate`, e cada achado bloqueante volta, como notas de falha, ao slug que escreveu aquele arquivo; as notas dele vão no relatório final, e também um achado em arquivo que nenhuma tarefa de escrita deste pedido alterou, como nota, nunca de volta a um slug, porque o alvo da skill é mais largo que este pedido. Depois de uma rejeição e da correção dos writers, mais uma chamada do `cc-tiers:reviewer` com o pseudo-slug `final-gate`, com o mesmo bloco de spec e os achados bloqueantes anteriores e sem novo code-review, confere a correção; a skill nativa não roda de novo. Quando nenhum plano aprovado foi executado, `code_review` está `off` ou a skill não está na lista, o relatório final diz `code-review: skipped (<motivo>)`. O hook não impõe o passe.
- Agentes que dividem a árvore nunca rodam `git stash`, `git checkout`, `git reset`, `git restore` nem `git clean` nela. Uma linha de base vem de uma cópia de trabalho fora do repositório.

### Guarda do workspace

Antes e depois de cada tentativa de quem escreve, o hook tira uma foto da árvore de trabalho: `git status` e um hash do conteúdo de cada arquivo alterado. O que a tentativa mudou é a diferença, e o hook reporta duas coisas que o prompt não pediu:

- **Arquivos sensíveis** que o prompt não citou: arquivos `.env`, material de chave, chaves SSH, arquivos de credencial e de credencial de registry, workflows de CI, lockfiles, configurações do Claude, o `.claude/cc-tiers.json` do próprio projeto, internos do git, `Dockerfile` e arquivos do Compose. Um pass assim não pode pular a revisão. O snapshot lista o `.claude/cc-tiers.json` sempre que ele existe, mesmo quando o git o exclui, então uma alteração nele é vista.
- **Arquivos fora de `CC_TIERS_FILES`**, quando o header está lá. Um arquivo de teste conta como dentro do escopo quando testa um arquivo declarado pelo nome.

Quando a árvore tem mais de 400 arquivos alterados, a foto é cortada e não dá fingerprint. Outra tarefa aberta no mesmo checkout também pode mudar arquivos, e a nota diz isso.

A cada carregamento, o estado das tarefas é validado. Uma entrada com slug inválido, tier desconhecido, lista de falhas inválida, ou mais falhas do que o limite abaixo do Opus é descartada, vai para a auditoria e é reportada ao orquestrador uma vez.

### Telemetria e insights

Com `telemetry` em `on` (o padrão), o hook acrescenta um evento pequeno por transição em `events.jsonl`, no diretório de dados do plugin: `task.received`, `risk.assessed`, `model.selected`, `research.done`, `research.failure`, `research.skipped`, `criteria.defined`, `implementation.done`, `verify.done`, `failure.diagnosed`, `escalated`, `review.done`, `review.skipped`, `path.suggested`, `task.passed`, `task.stopped`, `budget.warning`, `state.recovered`, `task.redone` e `task.redo.undone`. Um evento guarda campos de uma lista permitida (slug, tier, nível de risco, categoria, contagens), nunca texto de prompt nem de arquivo, e passa pela redação de segredos. O `research.skipped` é gravado na primeira delegação a quem escreve numa tarefa com `CC_TIERS_RESEARCH: none` enquanto `research` está ligado, o `review.skipped` diz `because` `header` (quem escreve fechou com `CC_TIERS_REVIEW: skip`) ou `adaptive`, e o `path.suggested` diz `mode` `light` ou `small`; eles levam só essas palavras, nunca o texto livre de um motivo. O `review.done` guarda a contagem de achados inválidos. O arquivo roda uma vez para `events.1.jsonl` acima de 1 MB. `reduced` guarda só `escalated`, `failure.diagnosed`, `task.passed`, `task.stopped`, `budget.warning`, `task.redone` e `task.redo.undone`; `off` não grava nada. Nada sai da sua máquina.

O `/cc-tiers:insights` lê esse log e imprime falhas por categoria, motivos de escalada, custo estimado por nível de risco, gates que não foram validados e a confiança nas tarefas que passaram. Também imprime tabelas do que aconteceu, sem conselho. **Routing in hindsight** tem uma linha por nível em que uma tarefa começou (o nível do primeiro evento `model.selected` dela): as tarefas, quantas passaram ali sem escalar, quantas escalaram e o nível em que cada uma terminou, quantas pararam e quantas passaram depois de um achado bloqueante da revisão. **Failure research by match** tem uma linha por `CC_TIERS_MATCH` que uma busca de falha reportou (`high`, `partial`, `none` ou `unknown` quando o relatório não tinha um válido): as buscas, as tarefas que tiveram uma e quantas dessas tarefas passaram depois sem escalar. **Stages paid or skipped** tem uma linha para a pesquisa e uma para a revisão com as tarefas que pagaram a etapa e as que a pularam (uma tarefa que pagou uma etapa não conta também como tendo pulado, e uma tarefa coberta pela pesquisa de outra por meio do `CC_TIERS_COVERS` conta como tendo pago a pesquisa), e **Reviews skipped, by reason** e **Light and small path notes shown** ficam embaixo dela. **Review findings** tem duas parcelas: os achados bloqueantes descartados porque o comando deles passou, sobre bloqueantes mais descartados (não sobre só os achados de comando, porque o `review.done` não conta esses à parte), e os achados inválidos, sobre todo achado das revisões que os contaram (um `review.done` de antes de o `invalid` existir soma só na primeira parcela). Quando tarefas que começaram no Opus em risco `low` ou `medium` passaram sem escalada, sem falha diagnosticada e sem achado bloqueante da revisão, uma linha diz `Possibly over-routed: N task(s) ...` e que é uma pista para olhar, não um veredito. Uma amostra de menos de 10 tarefas é marcada como pequena, e a saída diz que isso não é motivo para mudar o roteamento. O comando nunca edita config nem roteamento.

**Pedidos de novo.** `/cc-tiers:redo <slug> [motivo]` marca uma tarefa concluída como devolvida por você, e `/cc-tiers:redo --undo <slug>` tira uma marca. O slug é procurado nesta sessão primeiro, depois na sessão mais nova que o tenha. O hook também conta um pedido de novo sozinho: um prompt digitado por uma pessoa (que não seja um slash command, um hand-back de subagente, uma notificação de tarefa ou um aviso do sistema) que cita uma tarefa concluída desta sessão pelo slug, como palavra inteira, e traz uma palavra de reclamação (`still`, `broken`, `again`, `wrong`, `ainda`, `quebrou` e parecidas, em inglês e em português) acrescenta uma marca e avisa, com o comando `--undo` para desfazer. O texto do prompt nunca é guardado. Cada marca grava um evento `task.redone` com o nível, o motivo (cortado em 200 caracteres e mascarado) e a `source` (`command` ou `prompt`), e um desfazer grava `task.redo.undone`. Com `telemetry: off` nenhum evento é gravado, e a marca fica no estado da sessão.

O `/cc-tiers:insights` transforma as marcas em `Sent back by the user: N of M tasks`, uma tabela delas pelo nível em que a tarefa terminou e, em Real use, uma coluna de devolvidas na tabela de projetos. O número é um piso: um pedido de novo só conta quando você o marcou ou o seu prompt citou a tarefa e reclamou. Quando uma tarefa registrou um modo do escritor, uma tabela **By writer mode** tem uma linha por modo: as tarefas, quantas terminaram sem nenhuma falha, quantas você devolveu, quantas tiveram um achado bloqueante da revisão e o custo estimado em USD. Real use tem a mesma tabela sem a coluna do achado bloqueante.

### Redação de segredos

A memória, a telemetria e a trilha de auditoria guardam só texto que passou antes por `hooks/redact.mjs`. Ele mascara chaves privadas, chaves de provedor (`sk-`, `pk-`, `glpat-`, `npm_`, `ghp_` e as parecidas, `github_pat_`, `xox`, `AKIA`, `AIza`, URLs de webhook do Slack), JWTs, credenciais dentro de URLs, valores de `Bearer`, `Basic` e `Token`, headers `Cookie`, flags no estilo `--password` e `--token`, pares `chave=valor` cuja chave nomeia um segredo, e endereços de e-mail. `[redacted]` entra no lugar do valor e a chave continua legível.

### Relatório e notas de sessão

- O `/cc-tiers:report` tem mais quatro colunas no fim: Risk, Completion, Confidence e Time. O tempo é medido, mostrado como `N s` ou `N.N min`; o rodapé diz que o tempo é medido e o custo é estimado.
- O SessionStart lista o trabalho aberto que encontra no estado da sessão (uma tarefa com falhas, uma revisão pendente, um escritor que estava rodando, um pass do teto esperando o gate) e diz que nada é rodado de novo sozinho: confira o `git status` e a árvore de trabalho antes de delegar ou revisar de novo. Numa sessão retomada (source `resume`) os agentes em background do processo anterior ficam marcados como parados, então não seguram mais o gate nem o pedido de veredito; o `compact` não mexe neles, e um `SendMessage` depois faz um deles contar como rodando de novo.
- Um fork (SessionStart com source `fork`) leva os registros de tarefas da sessão mãe (tarefas, log, contratos, evidências, pesquisas, conclusões, snapshots, dependências): a mãe é o transcript irmão que contém a primeira linha do fork (o `session_id` das linhas é só uma dica, e pode nomear a sessão de antes de um `/clear`). O arquivo de estado da mãe só é lido, nunca gravado, e as linhas copiadas do transcript não são somadas de novo, então as tentativas da mãe não contam duas vezes. Agentes e relatórios estacionados ficam com a mãe, e o aviso diz isso; quando o estado da mãe sumiu, o aviso diz que as tarefas dela recomeçam. Um estado que volta ausente ou corrompido no meio de uma sessão (depois de o cc-tiers tê-la iniciado) é avisado numa nota e gravado como `state.recovered`, o transcript dele não é relido, e o arquivo `verifyAllow` do projeto não vale até uma nova sessão.
- O contexto da sessão informa o perfil, a memória, a telemetria, o orçamento da tarefa, se a pesquisa de falha está ligada e o limite dela, as regras de paralelismo e de contrato em vigor e as entradas `verifyAllow` do projeto em vigor.
- O `.claude/cc-tiers.json` também pode definir `profile`, `memory`, `telemetry`, `maxParallel`, `taskBudgetUsd`, `taskBudgetCalls`, `taskBudgetMinutes`, `budgetWarnAt`, `contractApproval`, `failureResearch` e `failureResearchMax`. O `/config` ganha quando os dois estão definidos.

### Saída do hook de parada

O hook Stop só bloqueia o fim de um turno quando há uma ação a tomar: uma falha ou escalada contada, uma revisão que espera o veredito, o lembrete do `final-gate` ou uma falha de hook. Uma tarefa concluída, uma pesquisa registrada e o gasto e o custo deixam de bloquear.

- Você vê uma linha curta por tarefa concluída, `cc-tiers: <tarefa> <resultado> · <nível> · criteria <n>/<m>`, como o `systemMessage` do hook. Como o Claude Code desenha um `systemMessage` não está documentado aqui, então confira na sua própria sessão.
- O texto para o modelo (a linha de conclusão, a nota de uma pesquisa registrada) vai para uma fila (`state.notes`) e chega a ele com a sua próxima mensagem. Uma nota que o hook repete a cada parada entra na fila uma vez, até ser entregue, e quando a fila perde texto além do limite, a linha de resumo avisa que notas mais antigas não couberam e aponta para o `/cc-tiers:report`. Como uma conclusão contada no fim de um turno chega com a mensagem seguinte, o orquestrador segue o plano, `final-gate` incluído, em vez de encerrar o turno para esperá-la.
- Gasto e custo saem uma vez por tarefa concluída, com a conclusão dela, e nunca numa tentativa que falhou.
- O hook não imprime a tabela de critérios. O `/cc-tiers:report` imprime, depois da tabela de tarefas, a tabela de critérios de cada tarefa concluída, com o título `cc-tiers criteria for <tarefa> (paste into the commit or PR):`: é ela que um commit ou PR leva.

### Falhas dos hooks

Um erro interno num hook do cc-tiers nunca vale como sucesso. `before_agent`, `after_agent`, `subagent_stop` e `stop` o capturam, até quando o próprio `hooks/cc_tiers.mjs` não carrega, gravam uma linha em `hook-errors.jsonl` na pasta de dados do plugin (hora, sessão, hook, slug da tarefa, o erro já mascarado) e avisam:

- Antes de uma delegação, a chamada `cc-tiers:*` é recusada com o motivo; outro agente passa com um aviso. O hook de comando do PreToolUse tem `"onFailure": "block"`, então uma queda que ele não captura, ou o timeout de 15 s, também recusa a chamada.
- Depois de um agente, o orquestrador fica sabendo que o relatório não foi contado, o gate não rodou e a tarefa não está validada.
- No Stop, a parada é bloqueada uma vez com esse aviso (só aviso quando o Claude já está continuando por um hook de parada). Num prompt, o aviso entra no contexto.
- O próximo hook que funcionar marca as tarefas citadas nessas linhas. Uma tarefa assim nunca fecha como `verified`: no máximo `partial`, confiança baixa, com o motivo na linha de conclusão. Uma tarefa que já tinha fechado perde o `verified` do mesmo jeito, e o `/cc-tiers:report` mostra `hook error`.

### Limitações

- Um SubagentStop que falha não pode bloquear, porque isso manteria o subagente rodando: o aviso chega ao orquestrador no próximo hook que funcionar.
- O lock de estado espera 5 s (2 s para memória e histórico). Um hook que não consegue pegá-lo responde a partir do estado que leu, mas não grava nada, então uma sessão muito ocupada pode perder uma contagem; o hook registra um erro interno de hook e a conclusão o mostra.
- A foto do workspace vem do `git status`, então arquivos que o git ignora não são vistos.
- Sem `CC_TIERS_FILES`, o escopo são os caminhos que o prompt cita. Um caminho absoluto dentro do projeto conta como o relativo, e um fora dele é descartado, então um prompt que cita só caminhos fora do projeto tem escopo desconhecido e o escritor dele roda sozinho.
- O Claude Code não documenta por completo como um hook reescreve o prompt do Agent (`updatedInput`), nem o que o PostToolUse enxerga dele. O cc-tiers guarda o estado de que precisa no PreToolUse, em vez de ler de volta o prompt reescrito.
- A redação casa padrões conhecidos. Um segredo num formato que ela não conhece pode passar.
- O diagnóstico lê texto. Uma chamada flaky ou de infra é hipótese, a menos que uma assinatura de máquina confirme.
- Uma linha `Checks:` sem comando entre crases não casa com nenhuma execução, então fica sem evidência.
- A pontuação de risco é uma heurística de palavras-chave e caminhos, não uma leitura do código.
- A regra `unverifiable` é baseada em palavras-chave e erra para o lado de tentar de novo: um cabeçalho `test session starts` do pytest, ou uma palavra como "author" na saída, impede que ela dispare, e a tarefa tenta de novo e escala como antes.
- A checagem da árvore é pulada enquanto outros escritores rodam na mesma árvore, então um comando que muda arquivos passa sem ser marcado.
- Um escritor lançado depois que o gate começou não é conhecido por ele: a checagem roda mesmo assim, e as edições desse escritor podem parecer do comando.
- A confirmação de falha que já existia depende de o revisor rodar o comando numa cópia da base. O cc-tiers não roda lá por conta própria, então uma revisão que passa sem rodar é aceita na confiança. A checagem `Repro:` tem o mesmo limite: o hook vê o comando passar agora, mas só a checagem de mutante da revisão o roda na base, e a linha de falha antes é uma afirmação de quem escreveu.
- A limpeza das linhas de falha que vão para o pesquisador na web troca um caminho absoluto até o primeiro espaço, então o resto de um caminho POSIX que tem um espaço pode ficar na linha.
- A tabela de hindsight identifica uma tarefa pelo slug, então um slug reutilizado entre sessões vira uma tarefa só.
- Um slug reutilizado na mesma sessão mantém as contagens de falha e de escalada da execução anterior, e a linha de conclusão diz `after N failed attempts` por elas.
- A guarda do Bash cobre só o researcher, permite apenas o que reconhece como um comando de leitura e falha aberta: uma queda do hook deixa a chamada passar. Uma nota de referência é o resumo do researcher sobre uma fonte, guardado como hipótese, então um resumo errado é lembrado como dado até vencer ou você invalidá-lo.
- Uma busca de falha é uma sugestão: nada obriga o orquestrador a rodá-la, e o limite conta as notas que a ofereceram, não as buscas que rodaram.
- A pontuação de risco por caminho julga nomes de arquivo, não código. Código de auth num arquivo com nome comum (`src/tokens.js`: "tokens" não é a palavra inteira `token`) começa no Sonnet com revisão forçada, não no Opus, e um diretório cujo nome tem ponto e não termina em barra conta como arquivo.
- Os números de devolvidas são um piso. Um pedido de novo com outras palavras passa batido, e um prompt que cita um slug e reclama de outra coisa é contado até você rodar `--undo`.
- Uma fatia de revisão lançada antes do próximo relatório de quem escreve que chega depois dele é cobrada da tentativa nova.
- Uma revisão em background sem relatório após 3 horas é tomada como perdida: o Stop deixa de segurar por ela as checagens estacionadas.
- Uma linha `docker exec` é julgada pelo comando de dentro do container. Se esse container tem o mesmo código da árvore, não é conferido.
- O cc-tiers não roda benchmark de modelo por conta própria. A telemetria é local e descritiva, e o `/cc-tiers:insights` não ajusta nada.

---

## 💬 Comandos

| Comando | O que faz |
| --- | --- |
| `/cc-tiers:tiers [tarefa]` | Resolve o trabalho no fluxo do cc-tiers: planeja, pesquisa, escreve os critérios, implementa, verifica e revisa |
| `/cc-tiers:route [tarefa]` | Diz o nível e para. Usa a mesma heurística dos hooks. Sem editar |
| `/cc-tiers:escalate [slug]` | Sobe essa tarefa um nível agora, com as notas |
| `/cc-tiers:study <pergunta>` | Estuda um sistema, uma viabilidade ou requisitos, sem mudar código: pesquisadores respondem cada frente com fontes, e uma revisão do Opus confere as afirmações. Roda só com este comando |
| `/cc-tiers:qa <mudança, PR, módulo, bug ou correção>` | Investigação de QA: auditoria, reprodução de bug ou validação de correção. Não edita código de produção, e uma revisão do Opus confere os achados tipados. Só este comando o inicia; o orquestrador também lê o método dele em dois casos (ver QA) |
| `/cc-tiers:report [--all]` | Tabela por tarefa da sessão: níveis, tentativas, effort, revisão, verify, status e custo ao lado do preço do Opus, depois risco, conclusão, confiança e tempo medido, e a tabela de critérios de cada tarefa concluída. A coluna Verify diz `ok`, `flaky` ou `not validated` |
| `/cc-tiers:handoff [show\|drop]` | Grava uma nota curta para uma sessão nova deste projeto continuar daqui, ou mostra ou descarta essa nota. Não escreve nada no repositório (veja Sessões e handoff) |
| `/cc-tiers:setup [--project]` | Revisa e completa o mapa do repositório deste projeto (um índice dos comandos, versões e ponteiros dele), o automático inclusive, e confere o que o plugin precisa. Só roda quando você o digita; grava o mapa e, com `--project`, uma linha no `.git/info/exclude` (veja Setup) |
| `/cc-tiers:memory [list\|add\|invalidate\|delete\|prune\|clear]` | Lista, adiciona, invalida, apaga, limpa os vencidos ou zera o que o cc-tiers lembra deste projeto. Não edita código |
| `/cc-tiers:redo <slug> [motivo]` | Marca uma tarefa concluída como devolvida por você, para os números de devolvidas do `/cc-tiers:insights` a contarem. `--undo <slug>` tira uma marca. Não edita código |
| `/cc-tiers:insights` | Falhas por categoria, motivos de escalada, custo estimado por risco, gates não validados e confiança, mais como cada nível de partida se saiu (routing in hindsight), as contagens de pesquisa de falha, as tarefas que você devolveu e os modos do escritor, a partir da telemetria local. Não muda nada |

Dá também para pedir em linguagem comum. A skill `tiers` entra quando o pedido é implementar, corrigir, renomear ou revisar. Mencione um agente direto com `@agent-cc-tiers:worker`, `@agent-cc-tiers:implementer`, `@agent-cc-tiers:checker` ou `@agent-cc-tiers:reviewer`.

---

## 🎬 Exemplo

Você: "Renomeia `fetchUser` para `loadUser` em `api.ts` e adiciona paginação no `GET /users`."

1. O orquestrador divide em `rename-fetch-user` (Haiku) e `users-pagination` (Sonnet).
2. O Haiku renomeia o símbolo e a checagem passa. A política é `risky`, e um rename de um arquivo não é arriscado, então ele não ganha passe de revisão.
3. `users-pagination` é uma tarefa normal, então o pesquisador roda primeiro. Ele lê o lock, acha a versão do framework em uso, abre a documentação dessa versão em `node_modules/` e cita como o `GET /orders` já pagina. O briefing entra no prompt do Sonnet.
4. O Sonnet adiciona a paginação com effort `high`. O teste do cursor falha. É a falha 1, então o Sonnet tenta de novo em `xhigh` com o traceback no prompt. Os testes passam.
5. A rota é API pública, então o revisor Opus lê o diff num contexto novo e rejeita: o cursor não é validado. É a falha 2 no Sonnet.
6. O limite é 2, então a tarefa sobe para o Opus com as duas notas, o traceback e a revisão. O orquestrador pesquisa essa tentativa ele mesmo, corrige a validação, e o revisor aprova na passada seguinte.
7. O orquestrador reporta os dois slugs, o nível que fechou cada um, quem revisou, e que a paginação escalou. Com `show_cost` em `on`, cada slug também traz a linha de custo.

Um "adiciona paginação para users" depois, neste repositório, começa no Sonnet, porque o Haiku já falhou nesse tipo e `learn` está `on`.

---

## ⚙️ Configuração

Abra `/config` e ajuste as linhas do cc-tiers. Valem na sessão seguinte (o hook de SessionStart lê esses valores).

| Chave | Padrão | Significado |
| --- | --- | --- |
| `max_attempts` | `2` | Falhas permitidas num nível antes de subir. 1–5 |
| `review_policy` | `risky` | `risky`, `cheap`, `always` ou `never` |
| `adaptive_review` | `on` | Em `risky` ou `cheap`, um passe do Haiku ou do Sonnet de risco baixo, cujo gate verificou todos os comandos e cujos critérios do spec estão todos provados por um comando verificado, termina sem revisão. Só a primeira delegação de quem escreve na tarefa se qualifica: um retry depois de qualquer falha, ou um re-pedido, continua revisado. `off` revisa todo passe que a política cita |
| `code_review` | `on` | Uma vez por pedido, depois que um plano aprovado terminou de ser executado (depois do primeiro `final-gate` que passa, ou da última tarefa de escrita quando o `final-gate` não rodou (pulado, ou uma tarefa de escrita só)), roda a skill nativa `code-review` em segundo plano, em `medium`, e manda os achados dela ao `cc-tiers:reviewer` com o pseudo-slug `final-gate` para confirmar. `off` pula o passe |
| `learn` | `on` | Grava falhas do Haiku e manda tarefas parecidas para o Sonnet. `off` desliga |
| `budget_5h` | `80` | Porcentagem da janela `five_hour` que começa a economizar. 1–100 |
| `budget_7d` | `80` | Porcentagem da janela `seven_day` que começa a economizar. 1–100 |
| `trivial_extra` | vazio | Frases separadas por vírgula que entram na lista do Haiku |
| `risky_extra` | vazio | Frases separadas por vírgula que entram na revisão do Opus |
| `effort_ladder` | `on` | Sobe o effort numa nova tentativa antes de trocar de modelo. `off` mantém o effort de cada agente |
| `classifier` | `haiku` | `haiku` adiciona a checagem do Haiku nas chamadas ao worker. `local` usa só palavras-chave e a pontuação de complexidade |
| `light_path` | `inline` | Uma tarefa miúda ou pequena: `inline` faz na sessão, `delegate` manda para o worker ou o implementer, `off` planeja |
| `hard_start` | `opus` | Onde começa a tarefa difícil (palavra-chave de revisão, arquitetura, bug sem reprodução): `opus`, ou `sonnet` para o Opus implementar só depois que o Sonnet falhar |
| `writer` | `tiers` | Quem escreve as tarefas novas: `tiers` (o roteamento acima), `opus` (a tentativa do próprio Opus da sessão em toda tarefa nova, as triviais incluídas) ou `alternate` (`opus` nos dias pares, `tiers` nos ímpares). Para comparar no seu trabalho. Só no `/config` |
| `show_cost` | `off` | `on` mostra o custo estimado de cada tarefa e da sessão ao lado do preço do Opus |
| `research` | `on` | Exige um briefing do pesquisador, ou uma linha `none - <motivo>`, antes de o código ir para o implementer ou o architect. `off` tira o passo |
| `failure_research` | `on` | Depois de uma falha contada diagnosticada como docs-version, type, integration, test ou regression, a nota de falha sugere rodar o `cc-tiers:researcher` sobre a mensagem de falha e a versão instalada. Nunca obrigatório. `off` tira a sugestão |
| `failure_research_max` | `1` | Quantas notas de falha de uma tarefa, em todos os níveis dela, podem sugerir uma busca. 0–5. 0 se comporta como `off` |
| `specify` | `on` | Exige critérios de aceite, ou uma linha `CC_TIERS_SPEC: none - <motivo>`, antes de o código ir para o implementer ou o architect, e deixa o orquestrador perguntar o que muda o resultado. `off` tira o passo |
| `verify` | `on` | O `pass` de quem escreve precisa listar os comandos que o provam em linhas `CC_TIERS_VERIFY`, e o hook roda os que estão na lista. `off` aceita o pass só pelo relatório |
| `verify_allow` | veja abaixo | Prefixos de comando, separados por vírgula, que o gate pode rodar, comparados por palavras inteiras. Um valor substitui o padrão, então mantenha as entradas que já estão lá ao acrescentar uma. O `.claude/cc-tiers.json` do projeto pode acrescentar entradas (veja abaixo). `docker exec` não está no padrão, mas uma linha `docker exec` ou `docker compose exec` roda quando o comando de dentro é coberto. Vazio usa o padrão |
| `verify_timeout` | `300` | Segundos que um comando do gate pode rodar antes de ficar não validado (`timed out after N s`). 10–600 |
| `verify_budget` | `600` | Segundos que o gate pode gastar em um relatório. Comandos além disso ficam não validados, não reprovados. 30–600 |
| `review_evidence` | `on` | O `fail` do revisor só conta com um achado bloqueante que tenha evidência. `off` conta qualquer `fail` |
| `profile` | `balanced` | `balanced`, `quality`, `budget` ou `fast`. Move juntos effort, evidência, revisão, escritores em paralelo, memória e checagens. Veja Perfis |
| `memory` | `on` | Guarda notas do projeto em `.claude/cc-tiers-memory.json` e entrega as que servem a quem escreve, ou ao researcher, no caso das referências. `off` não lê nem grava |
| `telemetry` | `on` | `on` grava eventos locais, `reduced` só os que importam para falha e escalada, `off` não grava nada |
| `max_parallel` | `0` | Escritores ao mesmo tempo. 0–16, 0 usa o teto do perfil |
| `task_budget_usd` | `0` | Custo estimado, a preços de tabela da API, a partir do qual as chamadas de escrita da tarefa pedem sua aprovação. 0–1000, 0 é sem limite |
| `task_budget_calls` | `0` | Chamadas Agent que uma tarefa pode fazer. 0–200, 0 é sem limite |
| `task_budget_minutes` | `0` | Minutos desde a primeira delegação da tarefa. 0–1440, 0 é sem limite |
| `budget_warn_at` | `80` | Porcentagem de um limite em que o cc-tiers avisa antes. 50–99 |
| `map_dir` | vazio | Pasta com um mapa por repositório (stack, comandos de teste e de lint, branch base). Vazia, vale `~/.claude/mapas`. O mapa é achado pela linha `Path:` ou por `<nome da pasta>.md`; o `.claude/cc-tiers-map.md` do projeto ganha dos dois (veja Mapa do repositório) |
| `auto_map` | `on` | `on` cria o mapa do repositório a partir dos arquivos do próprio projeto no começo de uma sessão num repositório git ou numa pasta com manifesto conhecido que não tem mapa, e nunca substitui um. `off` não cria nenhum; um mapa existente continua sendo lido. O `/cc-tiers:setup` revisa e completa o mapa automático (veja Mapa do repositório) |
| `comment_language` | vazio | Língua dos comentários e docblocks no código que um escritor escreve ou altera, por exemplo `pt-BR` ou `English`. Vazia: cada agente segue as regras de comentário do próprio repositório. Mais de 40 caracteres é cortado; quebra de linha, caractere de controle ou marcador `CC_TIERS_` descarta o valor. Comentários existentes não são reescritos |
| `contract_approval` | `critical` | A partir de que risco os critérios de uma tarefa precisam do seu OK antes da primeira delegação: `critical`, `high` ou `off`. Sem humano, `CC_TIERS_APPROVED: none - <motivo>` limita a confiança a moderate |

O `verify_allow` padrão é `npm test, npm run test, node --test, npx tsc, npx eslint, npx vitest, npx jest, npx playwright test, vendor/bin/phpunit, ./vendor/bin/phpunit, vendor/bin/phpstan, ./vendor/bin/phpstan, vendor/bin/phpcs, ./vendor/bin/phpcs, pytest, python -m pytest, go test, cargo test, wc -l, grep -c, git diff --name-only, git diff --stat, git status --short`.

`risky` é o padrão: o Opus revisa trabalho não trivial num contexto novo e pula um passe trivial do Haiku. `cheap` manda a saída do Haiku para o checker Sonnet e só manda revisão Opus para uma frase de revisão ou para o teto. `always` revisa todo passe (Haiku no Sonnet, o resto no Opus). `never` pula a revisão. Enquanto uma janela de orçamento está economizando, a revisão Opus fica para o trabalho crítico mesmo em `risky` ou `always`.

A **revisão adaptativa** (`adaptive_review`, `on` por padrão) enxuga `risky` e `cheap`. Um passe de um escritor Haiku ou Sonnet delegado termina sem revisão quando o risco é `low` (sem palavra-chave de revisão, sem arquivo sensível, sem piso de revisão), o gate dele verificou todos os comandos (nenhum instável ou não validado) e um comando verificado prova todo critério do spec. A nota de conclusão diz que a revisão foi pulada e por quê. Risco médio ou acima, um escritor Opus, um critério só declarado e uma falha de hook na tarefa continuam indo para a revisão, e toda delegação de quem escreve depois da primeira da tarefa também: um retry depois de qualquer falha, contada ou não (uma rejeição, um gate que falhou, uma falha de ambiente, uma falha que um respec descontou, uma falha declarada pré-existente, uma escalada, um rerun depois de erro de API), ou um re-pedido. `always` revisa todo passe seja qual for essa regra, e `off` revisa todo passe que a política cita. Em `risky` ou `cheap`, um primeiro passe em risco `low` ou `medium` que essa regra não encerra também não tem revisão própria: a revisão dele fica adiada para o `final-gate` (veja Ciclo enxuto).

O roteamento usa dois tipos de lista. **Frases** (`when`, `reviewWhen` e as opções `_extra`) casam quando a frase inteira aparece na tarefa. **Palavras-chave** (`haiku.keywords`, `opus.reviewKeywords`) casam no começo de uma palavra, sem diferenciar maiúsculas nem acentos: `migra` acha "migration" e "migração", `authent` acha "authentication" mas não "author". As palavras-chave embutidas cobrem renomear, typos, formatação e buscas para o Haiku, e auth, pagamentos, migrações, schemas, APIs públicas, segurança e concorrência para a revisão Opus, em inglês e português. Uma tarefa que parece miúda mas bate numa palavra-chave de revisão, ou soma 2 de complexidade (`sonnet.complexKeywords` é um dos sinais), começa no Sonnet.

Para trocar uma lista inteira, crie `.claude/cc-tiers.json` no projeto. A lista que você incluir substitui aquela lista; as que você omitir ficam no padrão. O mesmo arquivo pode definir `learn`, `budget5h`, `budget7d`, `profile`, `memory`, `telemetry`, `maxParallel`, `taskBudgetUsd`, `taskBudgetCalls`, `taskBudgetMinutes`, `budgetWarnAt`, `contractApproval`, `failureResearch` e `failureResearchMax` quando o `/config` deixa esses campos vazios. O `/config` continua ganhando quando os dois estão definidos. Ele também pode ter `verifyAllow`, uma lista de prefixos de comando que acrescenta à lista do `/config` e nunca a substitui (veja Verificar). Só vale enquanto o arquivo é o que a sessão carimbou quando começou, então uma alteração nele pede uma sessão nova. Veja `config/cc-tiers.example.json`.

```json
{
  "learn": "on",
  "budget5h": 80,
  "budget7d": 80,
  "trivialExtra": ["changelog edits"],
  "tiers": {
    "haiku": { "when": ["rename a symbol in one or two files", "changelog edits"] },
    "opus": { "reviewKeywords": ["authent", "payment", "migrat", "terraform"] }
  },
  "effort": { "sonnet": ["medium", "high", "max"], "conserveCap": "high" }
}
```

A ordem de escalonamento é fixa. As frases e palavras-chave de roteamento, o limite de tentativas, as escadas de effort, a política de revisão, o gate de pesquisa, a pesquisa de falha, o gate de especificação, o gate de verificação e a revisão com evidência, o classificador, o aprendizado, os dois limiares de orçamento, o perfil, a memória, a telemetria, o teto de escritores, o orçamento da tarefa e a aprovação dos critérios são os controles.

---

## 📊 Medindo o uso real

O `/cc-tiers:insights` termina com uma seção **Real use**, feita dos arquivos de estado de sessão que o cc-tiers guarda (`session-*.json`), só com agregados: tarefas, quantas terminaram, em que níveis começaram e terminaram, quantas terminaram sem falha ou depois de uma, quantas escalaram e terminaram, quantas foram revisadas, as contagens de verificação e de conclusão, e o custo estimado ao lado dos mesmos tokens a preços do Opus. Os projetos aparecem como `project 1`, `project 2`, ... ordenados pelo número de tarefas, então a saída não nomeia tarefa, sessão, caminho nem projeto. Para medir um arquivo das suas próprias sessões, aponte para uma pasta de dados do plugin desse arquivo (ele lê só essa pasta, sem subpastas): `/cc-tiers:insights --sessions <dir>`.

Medido no trabalho do próprio autor, de 20 a 22 de outubro de 2026, cc-tiers 0.9.0 a 0.11.1: 84 tarefas em 19 sessões, em 3 projetos. Um usuário e uma amostra pequena, então leia como descrição, não como veredito. Ela é anterior à medida de pedidos de novo, então a tabela não tem uma linha de devolvidas.

| Uso real | Tarefas |
| --- | --: |
| Terminaram no Sonnet / Opus / Haiku | 33 / 45 / 0 |
| Concluídas, de 84 | 77 |
| Concluídas sem nenhuma falha | 57 |
| Concluídas depois de pelo menos uma falha, pega antes da entrega | 20 |
| Escaladas (todas concluídas) | 7 |
| Verificação não validada | 41 |
| Custo estimado / mesmos tokens a preços do Opus | US$ 200,78 / US$ 214,25 |

Real use também diz quantas das tarefas concluídas você devolveu (`N of the M done tasks were sent back by the user`). Dois limites: esse número só conta um pedido de novo quando você o marcou com `/cc-tiers:redo` ou o seu prompt citou a tarefa e reclamou, então é um piso, e o comando não sabe o que o Opus puro teria gasto. A coluna a preços do Opus precifica os mesmos tokens, e o Opus puro não usaria exatamente esses. Para comparar no seu trabalho, ponha `writer` em `alternate` por um tempo: Real use passa a mostrar uma tabela By writer mode.

---

## 📋 Requisitos

- Claude Code **2.1.295+** (os seletores do `/config` usam `userConfig.options`, o hook PreToolUse usa `onFailure`, e a escada de effort usa o `effort` por chamada da 2.1.292).
- Node.js 18+ no `PATH` como `node`. Os hooks chamam `node` direto, então rodam igual no bash, no Git Bash e no PowerShell do Windows. Não chamam Python.

## 🛠️ Desenvolvimento

```bash
git clone https://github.com/edsoncantuaria/cc-tiers
cd cc-tiers
npm test
claude plugin validate --strict .
claude --plugin-dir .
```

> [!WARNING]
> Só copiar a pasta para um projeto não carrega o plugin. Use a instalação pelo marketplace ou `--plugin-dir`. Não deixe os dois ativos ao mesmo tempo, senão os agentes aparecem duplicados.

### Organização

| Caminho | Responsável por |
| --- | --- |
| `.claude-plugin/plugin.json` | Nome, metadados e os controles do `/config` |
| `.claude-plugin/marketplace.json` | Entrada do marketplace, source `./` |
| `settings.json` | Agente da sessão: `orchestrator` |
| `agents/*.md` | Orquestrador (no modelo da sessão), revisor, planner e architect (Opus), researcher, implementer, checker e dispatcher Sonnet, worker Haiku |
| `skills/tiers/SKILL.md` | `/cc-tiers:tiers` |
| `skills/qa/SKILL.md` | `/cc-tiers:qa` |
| `skills/qa/techniques.md` | Técnicas para desenhar casos, lidas pelo `/cc-tiers:qa` sob demanda |
| `skills/map/SKILL.md` | A regra do mapa do repositório: onde achá-lo e o que ganha dele |
| `commands/route.md` | `/cc-tiers:route` |
| `commands/escalate.md` | `/cc-tiers:escalate` |
| `commands/study.md` | `/cc-tiers:study` |
| `commands/handoff.md` | `/cc-tiers:handoff` |
| `commands/setup.md` | `/cc-tiers:setup` |
| `config/routing.default.json` | Listas de frases embutidas, escadas de effort e limiares padrão |
| `hooks/hooks.json` | Resumo no SessionStart, as checagens, o effort, o classificador Haiku e o contador do Agent, a guarda do Bash, SubagentStop, Stop e UserPromptSubmit |
| `hooks/cc_tiers.mjs` | Regras de merge, o contador, gasto, orçamento e histórico |
| `hooks/guard_bash.mjs` | A guarda do Bash: deixa o researcher rodar um comando de leitura e nega o resto |
| `hooks/route.mjs` | A heurística por trás do `/cc-tiers:route` |
| `hooks/verify.mjs` | O gate de verificação: ler `CC_TIERS_VERIFY`, a lista de prefixos, rodar os comandos e julgar os achados |
| `hooks/report.mjs` | A tabela por trás do `/cc-tiers:report` |
| `commands/report.md` | `/cc-tiers:report` |
| `commands/memory.md` | `/cc-tiers:memory` |
| `commands/insights.md` | `/cc-tiers:insights` |
| `commands/redo.md` | `/cc-tiers:redo` |
| `hooks/redo.mjs` | O auxiliar por trás do `/cc-tiers:redo`: acha a tarefa, marca ou desmarca o pedido de novo e grava o evento |
| `hooks/map.mjs`, `hooks/map_cli.mjs` | A busca do mapa do repositório e o mapa automático, e o helper por trás do `/cc-tiers:setup` |
| `hooks/handoff.mjs`, `hooks/handoff_cli.mjs` | A nota de handoff: gravar, redigir, entregar uma vez, e o helper por trás do `/cc-tiers:handoff` |
| `hooks/base.mjs` | Funções compartilhadas pelos módulos abaixo: caminhos, listas de arquivos e dólares |
| `hooks/risk.mjs` | A pontuação de risco: cinco dimensões e o nível |
| `hooks/contract.mjs` | O spec como critérios numerados, os relatórios de critério e o status de conclusão |
| `hooks/diagnose.mjs` | As categorias de falha, a próxima ação, as linhas que uma busca de falha recebe e a checagem de pacote ausente |
| `hooks/policy.mjs` | Os perfis, as checagens do projeto e as checagens que um risco escolhe |
| `hooks/budget.mjs` | O orçamento por tarefa: limites, status e o aviso |
| `hooks/memory.mjs`, `hooks/memory_cli.mjs` | A memória do projeto e o auxiliar por trás do `/cc-tiers:memory` |
| `hooks/parallel.mjs` | O registro dos escritores em andamento, o escopo de arquivos, as dependências e o teto |
| `hooks/workspace.mjs` | Fotos da árvore de trabalho, arquivos sensíveis e fora do escopo, e a validação do estado |
| `hooks/telemetry.mjs`, `hooks/insights.mjs` | O log local de eventos e o auxiliar por trás do `/cc-tiers:insights` |
| `hooks/integrity.mjs` | Falhas dos hooks: o registro em `hook-errors.jsonl` e o aviso de que o trabalho não está validado |
| `hooks/redact.mjs` | A máscara de segredos antes da memória, da telemetria e da trilha de auditoria |
| `evals/` | Evals de comportamento para o `claude plugin eval`: um diretório por caso (`case.yaml`, `fixture.sh`, `prompt.md`, `graders/`) e o `evals/README.md` |
| `.github/workflows/ci.yml` | Testes no Linux, macOS e Windows, e `claude plugin validate` |
| `CHANGELOG.md` | Notas da versão |

### Evals

O `npm test` confere os hooks, entre eles o `tests/lifecycle.test.mjs` e o `tests/concurrency.test.mjs`, que rodam os hooks como processos de verdade numa sessão inteira e sobre as travas da sessão, do gate, da memória e do histórico. O `evals/` confere como o plugin se comporta numa execução de verdade, com o `claude plugin eval` (Claude Code 2.1.269 ou mais novo). Cada caso monta um repositório pequeno com o `fixture.sh`, dá ao orquestrador um prompt que não fala de agentes e avalia o que ele fez. Há três conjuntos: `research-before-implementer` (um researcher roda antes do implementer), uma varredura de effort com sete casos que compara as escadas de effort e dez casos do revisor, cinco pares de um commit com um defeito silencioso (`review-bug-*`) e a versão correta dele (`review-ok-*`), para medir quantas vezes o revisor deixa passar um defeito ou rejeita um trabalho correto. Os casos do revisor não foram rodados: o Bash falha dentro das execuções de eval na máquina que os montou, então eles são feitos para um runner de CI ou uma VM. A varredura não mudou nenhuma escada, e uma nova execução com o Bash funcionando não coube na máquina que a rodou (um perfil do AppArmor bloqueia o sandbox aninhado); o `evals/README.md` tem a causa, como medir em outra máquina e dois casos prontos para o nível de effort do revisor (`effort-review-opus-medium` e `effort-review-opus-high`), que não são os dez acima. Um caso custa uns US$ 0,5 a 0,8 por execução, então passe `--max-cost-usd`:

```bash
claude plugin eval . --case research-before-implementer --ablation none --scaffold --trust-plugin --no-publish --max-cost-usd 10 --allow-tools Bash,Edit,Write
```

O `evals/README.md` tem as flags, os resultados e os limites: o Bash falhou dentro das execuções na máquina que as rodou, uma palavra de revisão num texto citado subiu a escada do Sonnet, e o effort do revisor Opus não podia ser comparado até os papéis de revisão seguirem a escada do projeto (a tentativa de nova execução está descrita lá). Os resultados vão para `evals/results/`, que o git ignora.

## 🔒 Privacidade

Nada sai da sua máquina, e os hooks de comando não fazem chamadas de rede. O cc-tiers guarda um log local de eventos (veja Telemetria e insights), que `telemetry: off` desliga. Com `classifier: haiku`, o hook classificador manda o input de cada chamada a `cc-tiers:worker` para o Haiku pelo Claude Code, do mesmo jeito que a sessão fala com o Claude. Quando o orquestrador roda uma busca de falha, as consultas web do pesquisador levam a mensagem de falha, a biblioteca e a versão, limpas de segredos, caminhos absolutos e tokens `CC_TIERS_`; `failure_research: off` tira a sugestão. Os hooks leem os arquivos de roteamento, as opções de plugin que o Claude Code já passa, o transcript da sessão, `.claude/cc-tiers-rubric.md` quando uma revisão roda e o projeto tem um, e os dados locais do cc-cost quando esse plugin está instalado. Gravam o contador de tentativas no diretório de dados do plugin (`latest.json` e um arquivo por sessão), o log de eventos `events.jsonl` (e `events.1.jsonl`) ali, a menos que a telemetria esteja `off`, e, com o aprendizado ligado, `.claude/cc-tiers-history.json` no projeto mais uma linha em `.git/info/exclude`. Com a memória ligada, gravam também `.claude/cc-tiers-memory.json` no projeto, mantido fora do git por uma linha própria em `.git/info/exclude`; uma nota de referência guarda uma URL ou um caminho e um resumo de uma linha, nunca o texto de uma página. Os eventos não guardam texto de prompt nem de arquivo, e os dois arquivos passam antes pela redação de segredos. Desinstalar o plugin remove o diretório de dados, a menos que você passe `--keep-data`. Os arquivos de histórico e de memória ficam no projeto até você apagá-los.

---

Feito com ☕ por [@edsoncantuaria](https://github.com/edsoncantuaria) · [MIT](LICENSE)

Se ele te deu respostas melhores, deixa uma ⭐
