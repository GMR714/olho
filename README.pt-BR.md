<div align="center">

<img src="docs/media/hero.png" alt="olho: entendimento de vídeo agêntico. 1,6 vez mais eventos da tela achados que com um quadro por segundo (87% contra 53%, mesmo modelo). Até 148 vezes menos tokens que mandar os quadros: um vídeo de 4 minutos em uma ou duas imagens. Open source, MIT, plug and play em qualquer agente e qualquer modelo." width="900">

# olho

### Entendimento de vídeo agêntico. Open source, plug and play.

**Seu agente de IA não assiste vídeo. Ele pega um quadro por segundo e chuta.** O olho mostra ao modelo todo quadro
em que algo muda, em poucas folhas com o tempo em cima de cada quadro, e deixa o modelo ver de perto os momentos que
quiser. A resposta vem com o instante exato. Qualquer modelo, qualquer agente.

</div>

- **Acha 1,6 vez mais:** 87% dos eventos da tela num vídeo real de 19 minutos, contra 53% de um quadro por segundo.
  Mesmo modelo, mesmo pedido. Fusões, clarões e giros: 38 de 44 contra 2.
- **Até 148 vezes menos tokens que os quadros:** um vídeo de 4 minutos de slides vira uma imagem de 1.936 tokens; a
  corrida de 4 minutos, em que algo se mexe o tempo todo, duas imagens e uns 7.500 (38 vezes menos). Um quadro 720p por
  segundo daria 240 imagens e uns 287.000.
- **Vê entre duas amostras:** numa corrida de 4 minutos, uma bandeira amarela que fica 0,27 s na tela e um rádio da
  equipe que fica 0,33 s. Com o mesmo modelo, o olho leu os dois em 6 de 6 rodadas; um quadro por segundo, em nenhuma.
- **Plug and play:** `npx skills add GMR714/olho` instala em mais de 70 agentes de código. Claude, GPT, Gemini ou um
  modelo local. MIT.

<div align="center">

[![Licença: MIT](https://img.shields.io/badge/license-MIT-00ff41?labelColor=000000)](LICENSE)
![Python 3.10+](https://img.shields.io/badge/python-3.10%2B-00ff41?labelColor=000000)
[![Agent Skill](https://img.shields.io/badge/agent%20skill-npx%20skills%20add%20GMR714%2Folho-00ff41?labelColor=000000)](#usar-pelo-seu-agente)

<img src="docs/media/launch.gif" alt="O filme de lançamento: uma corrida vista a um quadro por segundo perde uma bandeira amarela que fica 0,27 s na tela entre duas amostras; o olho lê o vídeo inteiro a 15 quadros por segundo, acha a bandeira aos 1:34,53 e lê o texto; depois o resultado de 87% contra 53%, os até 148 vezes menos tokens e a linha de instalação." width="860">

[English](README.md)

</div>

## Por quê

Um agente de IA costuma "assistir" a um vídeo puxando mais ou menos um quadro por segundo. É também o padrão da
[entrada de vídeo do Gemini](https://ai.google.dev/gemini-api/docs/video-understanding), cuja documentação avisa que
ela pode perder detalhes em vídeos com movimento rápido ou troca rápida de cena. O que acontece entre duas amostras
não existe para o modelo.

O olho lê o vídeo inteiro sem IA, a 15 quadros por segundo, e guarda todo quadro em que algo novo aparece. Um vídeo de
4 minutos cabe em uma ou duas folhas, um de 19 minutos em uma dúzia. O modelo vê tudo num pedido só, pede para ver de
perto os momentos que importam e responde com o instante que leu nos quadros.

## Resultados

<img src="docs/media/x_bench.png" alt="O olho acha 87% de 125 eventos da tela num vídeo animado real de 19 minutos; um quadro por segundo, 53%. Transições 38 de 44 contra 2 de 44, marcações 33 de 38 contra 31, fotos em moldura 38 de 43 contra 33. Mesmo modelo, Claude Opus 5.5, mesmo pedido, mesmas folhas." width="860">

| mesmo modelo, mesmo pedido | um quadro por segundo | olho |
|---|---|---|
| um vídeo animado de 19 min, 125 eventos com o tempo tirado do próprio projeto da edição (Claude Opus 5.5) | 66 achados (53%) | **109 achados (87%)** |
| as transições dele (fusões, clarões, giros) | 2 de 44 | **38 de 44** |
| [a corrida](examples/race): dez perguntas sobre uma transmissão de 4 min, três rodadas (Claude Sonnet 5.5) | 12 de 30 | **19 de 30** |
| um aviso que fica 0,27 s na tela de um vídeo de 4 min ([faça você mesmo](examples/needle/make_needle.py)) | "Não achei", 27 s | **2:37,67, texto lido**, 11 s |

Só os quadros mudam: um quadro por segundo é o próprio caminho do olho alimentado com o quadro que está na tela a cada
meio segundo. Medido em 5 e 6/12/2026 com esta versão; como, e os testes em que o olho vai pior, em
[docs/BENCHMARKS.md](docs/BENCHMARKS.md).

Quanto custa mostrar ao modelo um vídeo inteiro de 4 minutos:

| | imagens | tokens de imagem |
|---|---|---|
| um quadro 720p por segundo | 240 | uns 287.000 |
| **o mapa do olho**, slides | **1** | **1.936** |
| **o mapa do olho**, a corrida (algo se mexe o tempo todo) | **2** | **uns 7.500** |

Depois o modelo pede de perto só os segundos de que precisa.

## A corrida

<img src="docs/media/x_race.png" alt="Entre duas amostras: na corrida, a bandeira amarela fica na tela de 1:34,53 por 0,27 s e o rádio da equipe de 3:24,83 por 0,33 s; as amostras de um quadro por segundo em 1:34,5 e 1:35,5, 3:24,5 e 3:25,5 não pegam nenhum dos dois. O olho lê os dois, com o tempo." width="860">

[`examples/race`](examples/race) é o teste, feito para isso: uma transmissão aérea de 4 minutos de uma corrida
inventada (renderizada de HTML, com as fontes), dez perguntas e um gabarito lido quadro a quadro. Com o Claude Sonnet
5.5, três rodadas das dez perguntas: olho 19 de 30, um quadro por segundo pelo mesmo caminho 12 de 30. A diferença
está no que cai entre duas amostras: a bandeira amarela e o rádio da equipe, lidos em toda rodada pelo olho e nunca
por um quadro por segundo. O olho mostrou mais quadros, então custou 40% mais (US$0,08 por pergunta, preço de tabela)
e levou mais ou menos o mesmo tempo (25 s).

Onde o olho perde: as mesmas dez perguntas ao menor modelo do Gemini, `gemini-3.5-flash-lite`, três rodadas. O Gemini
lendo o próprio arquivo de vídeo acertou 15 de 30, em uns 2 s por resposta; o olho no mesmo modelo acertou 6 de 30,
com um terço dos tokens. A corrida não para de se mexer, então o mapa tem 704 miniaturas pequenas, e um modelo pequeno
que vê toda imagem num tamanho fixo não acha nelas uma faixa de poucos pixels. Use um modelo bom com imagem; fazer o
aviso pequeno saltar aos olhos no mapa é o próximo conserto. [Os números](docs/BENCHMARKS.md#the-race).

## Experimente

Precisa de Python 3.10+ e do [FFmpeg](https://ffmpeg.org/download.html) no PATH (`winget install Gyan.FFmpeg`,
`brew install ffmpeg`, `sudo apt install ffmpeg`).

```bash
uv tool install git+https://github.com/GMR714/olho      # ou pipx install, ou pip install
olho ask video.mp4 "Quando o logo aparece pela primeira vez?"
```

Uma rodada real, na corrida:

```
$ olho ask race.mp4 "A yellow flag is shown for an instant. When, and in which sector?"
  round 1: 7 s, US$0.006, asked for 1 window(s) and 1 frame(s)
  round 2: 9 s, US$0.019, asked for 1 window(s) and 1 frame(s)
  round 3: 7 s, US$0.015, asked for 0 window(s) and 0 frame(s)
- A yellow flag is shown for an instant. When, and in which sector?
  The yellow flag appears at about 1:34.53, in Sector 2.  [1:34.53] confidence high
3 round(s), 23.4 s, US$0.039; sheets in …/olho/cache/renders_race_…/ask_20261206_045812_…
```

## Usar pelo seu agente

A skill (`skills/olho/SKILL.md`, no formato aberto de Agent Skills) ensina o agente quando usar cada comando e como
ler as folhas. Para instalar em todos os agentes que você tem:

```bash
npx skills add GMR714/olho
```

Ele acha os agentes instalados (Claude Code, Codex, opencode, Gemini CLI, Antigravity, Cursor e uns 70 outros); com
`-g`, instala para o seu usuário em vez do projeto atual. O opencode, por exemplo, lê sozinho `.agents/skills/` e
`.claude/skills/`, e a ferramenta `read` dele entrega PNG e JPEG ao modelo como imagem: funciona com o modelo que você
escolheu lá, desde que ele aceite imagem. Gerenciadores de terminal como o herdr só rodam esses agentes, então a skill
funciona dentro deles também. No Claude Code há também o plugin: `/plugin install olho --marketplace GMR714/olho`. Um
agente sem skills pode seguir o mesmo texto: cole o `skills/olho/SKILL.md` no arquivo de instruções dele (`AGENTS.md`,
`GEMINI.md`...).

Depois é só perguntar sobre um vídeo: "o que acontece aos 3:00 em demo.mp4?", "liste toda vez que o placar muda em
jogo.mp4".

## Como funciona

1. **Índice, sem IA.** O vídeo inteiro é lido a 15 quadros por segundo, em 320×180 (na placa de vídeo para H.264 e
   HEVC, quando há CUDA). Só fica o quadro em que algo novo apareceu: a mudança por região, contra o último quadro
   guardado, descontado o que aquela região muda o tempo todo (a boca que fala, o personagem que respira). Todo corte
   fica, e também o instante em que a tela para. O índice fica guardado por arquivo de vídeo.
2. **Folhas.** Os quadros guardados vão para folhas em ordem de leitura, com o tempo em cima de cada um: vermelho no
   corte, verde onde a tela parou.
3. **A fala vai em texto.** O modelo não ouve, então a legenda (`.srt`, `.vtt`, `.json3` do YouTube) ou a transcrição
   vai junto, com o tempo de cada fala.
4. **Rodadas no lugar de turnos.** A rodada 1 manda o mapa inteiro num pedido só; o modelo responde provisoriamente,
   diz o que viu e pede até 16 janelas de até 8 s. A rodada 2 manda essas janelas de perto (todo quadro que mudou, com
   centésimos) e quadros em tamanho cheio para ler texto pequeno; o modelo confere a resposta contra eles. Para assim
   que o modelo não pede mais nada.

Mais em [docs/DESIGN.md](docs/DESIGN.md).

## Que modelo olha

- **O modelo do seu próprio agente** (nada a configurar): o agente roda `olho map`, abre as folhas, pede o de perto
  com `olho window` e `olho frame` e responde. Serve qualquer agente que consiga abrir um arquivo de imagem.
- **Qualquer modelo pelo `olho ask`, `find`, `diary` e `check`**: o `--backend auto` usa o primeiro que achar.

| caminho | o que usa | como vão as imagens |
|---|---|---|
| `cli` | a CLI do Claude Code com o seu login | dentro do pedido |
| `api` | o SDK da Anthropic (`pip install "olho[api]"`, `ant auth login` ou `ANTHROPIC_API_KEY`) | dentro do pedido |
| `openai` | qualquer servidor no formato da OpenAI em `OLHO_BASE_URL` (OpenAI, Gemini, OpenRouter, Ollama, LM Studio, vLLM), chave em `OLHO_API_KEY` ou `OPENAI_API_KEY`, modelo em `--model` ou `OLHO_MODEL` | dentro do pedido |
| `codex` | a CLI do Codex com o seu login | dentro do pedido |
| `agy` | a CLI do Antigravity com o seu plano do Google | arquivos que o agente abre |
| `cmd` | qualquer outra CLI, por um modelo de comando: `--cmd "mycli --image {images} --prompt-file {prompt_file}"` (ou `OLHO_CMD`) | arquivos, pelo `{images}` |

A ordem do `auto`: `OLHO_BACKEND`, `claude`, `ANTHROPIC_API_KEY`, `OLHO_BASE_URL`/`OPENAI_API_KEY`, `codex`, `agy`,
`OLHO_CMD` e o SDK da Anthropic. Cada chamada é isolada onde a CLI deixa (sem ferramentas ou com sandbox só de
leitura, sem as suas configurações, sem guardar sessão). Fora do Claude, cada resposta é conferida pelo esquema JSON
esperado e volta uma vez quando não segue.

```bash
OLHO_BASE_URL=http://localhost:11434/v1 olho ask demo.mp4 "..." --backend openai --model <um modelo com visão>   # Ollama
OLHO_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai OLHO_API_KEY=<chave> olho ask demo.mp4 "..." --backend openai --model <um modelo Gemini>
olho ask demo.mp4 "..." --backend codex
```

Conferido num vídeo de teste de 3 minutos com duas perguntas (4/12/2026): Claude Sonnet 5.5 certo em 16 s; Gemini pela
CLI do Antigravity certo em 80-88 s; o Antigravity como agente, seguindo a skill sozinho, certo; GPT-5.6 terra a menos
de meio segundo; GPT-6 luna, um modelo pequeno, certo uma vez em cinco. Use um modelo bom com imagem: na corrida, o
menor modelo do Gemini acertou 6 de 30 pelo olho.

## Comandos

Sem modelo (o seu agente lê as imagens que eles gravam):

```bash
olho map    video.mp4                     # o mapa: folhas do vídeo inteiro, mais o speech.txt
olho window video.mp4 1:10-1:16 2:44-2:52 # uma folha de perto com todo quadro que mudou em cada trecho
olho frame  video.mp4 1:12.3 1:15.0       # quadros em tamanho cheio, para ler texto pequeno
```

Com um modelo:

```bash
olho ask   video.mp4 "pergunta 1; pergunta 2"     # respostas com os instantes e a certeza
olho find  video.mp4 "toda vez que o placar muda" [--start 2:00 --end 5:00]
olho diary video.mp4                              # o diário visual; as perguntas seguintes usam ele no lugar do mapa
olho check video.mp4 "toda vez que o placar muda" [--presence]   # confere cada linha de perto
```

O `find` grava uma linha por ocorrência, e o tempo pode errar até uns 0,8 s. O `check` põe uma faixa de quadros de
perto em volta de cada linha, dá um veredito (se é defeito ou, com `--presence`, se está na tela) e lê o instante
exato.

Opções comuns: `--backend`, `--cmd`, `--model`, `--effort` (baixo por padrão), `--lang` (a língua das respostas;
por padrão, a da pergunta), `--transcript ARQUIVO`, `--cache-dir`, `--workers`, `--json`.

| variável de ambiente | o que faz |
|---|---|
| `OLHO_CACHE` | onde ficam índices, folhas e resultados (padrão: a pasta de cache do usuário) |
| `OLHO_BACKEND` | o caminho quando o `--backend` é `auto` |
| `OLHO_BASE_URL`, `OLHO_API_KEY`, `OLHO_MODEL` | o servidor no formato da OpenAI, a chave e o modelo |
| `OLHO_CMD` | um modelo de comando para qualquer outra CLI |
| `OLHO_GPU=0` | nunca tentar ler o vídeo pela CUDA |
| `OLHO_FFMPEG`, `OLHO_FFPROBE`, `OLHO_CLAUDE_BIN`, `OLHO_CODEX_BIN`, `OLHO_AGY_BIN` | o caminho das ferramentas quando não estão no PATH |

## Python

```python
import olho

out = olho.ask("video.mp4", "Quando o logo aparece pela primeira vez?")
for a in out["answers"]:
    print(a["answer"], a["times"], a["confidence"])

achados = olho.find("video.mp4", "todo gol", backend="codex")
print(achados["file"])
```

## Modelos e custo

Com o Claude: Sonnet 5.5 por padrão e Opus 5.5 no `find`, os dois com esforço baixo: mais esforço não acertou mais
quando os quadros certos já estavam na frente do modelo. Os outros caminhos usam o modelo padrão deles, a não ser que
o `--model` diga outro.

Cada comando mostra o custo quando o caminho informa (os do Claude); os outros mostram "cost unknown". Com o caminho
`cli` numa assinatura do Claude, o custo mostrado é o preço de tabela, e o que se gasta é a assinatura. Uma pergunta
sobre um vídeo curto custa centavos; o `find` no vídeo de 19 minutos lá de cima custou US$0,43 com o Opus. O olho não é
o caminho mais rápido até a resposta: ele mostra ao modelo mais quadros que um por segundo e pergunta duas vezes.

## Limites

- Não ouve: som, música e efeito sonoro ficam de fora. A fala só entra pela transcrição.
- Texto pequeno só se lê numa janela ou num quadro em tamanho cheio, não no mapa.
- Aviso pequeno sobre uma imagem que não para de se mexer é difícil de achar no mapa. Na corrida, o olho com o Claude
  leu o radar de velocidade uma vez em três rodadas e o aviso do controle de prova nunca; o drone, nunca (o índice não
  guardou).
- Quem decide o que relatar ainda é o modelo: 87% não é 100%, e o `find` pode listar o que não está lá. O `check`
  relê cada linha de perto.
- Muitas perguntas de uma vez custam precisão: dez perguntas sobre um vídeo de 25 minutos num `ask` só acertaram 13
  de 17 detalhes. Pergunte poucas de cada vez.

## Desenvolver

```bash
uv venv && uv pip install -e ".[dev,api]"
.venv/Scripts/python -m pytest -q      # ou .venv/bin/python no macOS e no Linux
claude plugin validate ./
```

## Licença

[MIT](LICENSE). Se o olho te poupou tempo, uma estrela ajuda outras pessoas a achá-lo.
