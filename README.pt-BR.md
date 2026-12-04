# olho

**Um agente de IA assistindo a um vídeo inteiro.** O olho indexa o vídeo sem IA, monta folhas com os quadros que
importam, com o tempo em cima de cada um, e mostra a um modelo em rodadas: primeiro o vídeo inteiro, depois os
momentos que ele pede para ver de perto. A resposta vem com o instante exato.

Não importa o que você usa: qualquer agente (Claude Code, Codex, opencode, Gemini CLI, Antigravity, Cursor e os
outros que leem skills) e qualquer modelo (Claude, GPT, Gemini ou um modelo aberto no Ollama). O seu agente pode
olhar as folhas ele mesmo, sem configurar nada, ou o olho faz as rodadas com o modelo que achar instalado.

[English](README.md)

Uma rodada real num vídeo animado de 3 minutos, com a pergunta em português (o pedaço cortado está marcado com `…`):

```
$ olho ask video.mp4 "Em que instante aparece o carimbo TIER C?; O que está escrito no bilhete azul que aparece pouco antes do carimbo TIER C?" --transcript palavras.json --lang Portuguese
…
2 round(s), 14.0 s, US$0.057; sheets in …/olho/cache/video_…/ask_20261204_105421
```

Quem rodou esse comando foi o próprio Claude Code, com o plugin instalado, a partir da pergunta "em que instante
aparece o carimbo TIER C e o que está escrito no bilhete azul que aparece pouco antes?". A resposta dele: o carimbo
aparece aos 1:15,00 (aos 1:14,87 ainda não está), e o bilhete diz "NOTA MENTAL: CONFERIR O DEDO ANTES DE DANÇAR.". Os
dois batem com os quadros.

A mesma pergunta com outros modelos e agentes (o certo: o bilhete aos 1:12,00, azul; o carimbo aos 1:15,00 no índice
de 15 quadros por segundo, já aparecendo aos 1:14,93 no vídeo de 30):

| quem olha | como | resposta | tempo |
|---|---|---|---|
| Claude Sonnet 5.5 | `olho ask` (`cli`) | certa | 16 s |
| Claude Code com o plugin, pergunta em português | escolheu a skill e rodou o `olho ask` | certa, leu o bilhete | 5 turnos |
| Gemini (modelo padrão do Antigravity) | `olho ask --backend agy` | certa | 80-88 s |
| Antigravity como agente, skill pelo `npx skills add` | rodou `olho map`, abriu as folhas, `olho window`, `olho frame` | certa, carimbo aos 1:14,93 | 169 s |
| GPT-5.6 terra | `olho ask --backend codex --model gpt-5.6-terra` | perto: bilhete aos 1:12,47, carimbo aos 1:14,87 | 55 s |
| GPT-6 luna (padrão do Codex num plano do ChatGPT, um modelo pequeno) | `olho ask --backend codex` | certa uma vez, 0,8 s atrasada uma vez, **errada** três vezes | 18-50 s |

O que deu errado com o GPT: as imagens chegam inteiras e em ordem, e os dois modelos leem certo os tempos de uma folha.
A primeira versão errava porque o modelo se prendia ao primeiro bilhete azul que via (aos 0:25,8, outro bilhete) e o
mantinha mesmo depois de a janela de perto mostrar outro texto. Desde então cada resposta diz o que os quadros mostram
naquele instante, a rodada seguinte confere isso contra as janelas e procura outros candidatos, e pedir de novo uma
janela já vista traz de volta o mapa inteiro. Com isso o GPT maior ficou a menos de meio segundo. O pequeno ainda liga
o acontecimento ao tempo errado no mapa denso (o carimbo aos 1:20,4) e diz ler texto que não está lá: use um modelo mais
forte.

## Por quê

O jeito comum de um agente "assistir" a um vídeo é abrir um quadro por segundo, uma imagem por chamada de ferramenta.
É lento, custa caro e perde o que acontece entre uma amostra e outra. O olho nasceu dentro de um projeto de edição de
vídeo e foi medido lá:

| tarefa | um quadro por segundo | olho |
|---|---|---|
| vídeo de 19 min, 125 acontecimentos rotulados | 68% vistos, US$0,16, 34 s | **97%**, US$0,16, 33 s (Opus: 99%, US$0,30) |
| 17 perguntas sobre um vídeo de 25 min | 92 turnos, 373 s, US$0,82 | **2 chamadas**, 29 s, US$0,31, as mesmas 17 certas |
| os efeitos de um trecho de 64 s muito editado (122 efeitos) | 48% vistos, US$0,40, 93 s | **94% a 96%**, US$0,16, 21 s |

## Como funciona

1. **Índice, sem IA.** O vídeo inteiro é lido a 15 quadros por segundo, em 320×180 (na placa de vídeo para H.264 e
   HEVC, quando há CUDA). Só fica o quadro em que algo novo apareceu: a mudança por região, contra o último quadro
   guardado, descontado o que aquela região muda o tempo todo (a boca que fala, o personagem que respira). Todo corte
   fica, e também o instante em que a tela para. O índice fica guardado por arquivo de vídeo.
2. **Folhas.** Os quadros guardados vão para folhas em ordem de leitura, com o tempo em cima de cada um: vermelho no
   corte, verde onde a tela parou. Poucas folhas cobrem um vídeo inteiro.
3. **A fala vai em texto.** O modelo não ouve, então a legenda (`.srt`, `.vtt`, `.json3` do YouTube) ou a transcrição
   vai junto, com o tempo de cada fala.
4. **Rodadas no lugar de turnos.** A rodada 1 manda o mapa inteiro num pedido só; o modelo responde provisoriamente e
   pede até 16 janelas de até 8 s. A rodada 2 manda essas janelas de perto (todo quadro que mudou, com centésimos) e
   quadros em tamanho cheio para ler texto pequeno. Para assim que o modelo não pede mais nada. As imagens vão dentro
   do pedido, sem um turno de ferramenta por imagem.

Mais em [docs/DESIGN.md](docs/DESIGN.md).

## Instalar

Precisa de Python 3.10+ e do [FFmpeg](https://ffmpeg.org/download.html) no PATH (`winget install Gyan.FFmpeg`,
`brew install ffmpeg`, `sudo apt install ffmpeg`).

```bash
uv tool install git+https://github.com/GMR714/olho
# ou: pipx install git+https://github.com/GMR714/olho
# ou: pip install "olho[api] @ git+https://github.com/GMR714/olho"
```

## Usar pelo seu agente

A skill (`skills/olho/SKILL.md`, no formato aberto de Agent Skills) ensina o agente quando usar cada comando e como
ler as folhas. Para instalar em todos os agentes que você tem:

```bash
npx skills add GMR714/olho
```

Ele acha os agentes instalados (Claude Code, Codex, opencode, Gemini CLI, Antigravity, Cursor, Hermes e uns 40 outros);
com `-g`, instala para o seu usuário em vez do projeto atual. Gerenciadores de terminal como o herdr só rodam esses
agentes, então a skill funciona dentro deles também. O opencode, por exemplo, lê sozinho `.agents/skills/` e
`.claude/skills/`, e a ferramenta `read` dele entrega PNG e JPEG ao modelo como imagem: funciona com o modelo que você
escolheu lá, desde que ele aceite imagem. No Claude Code há também o plugin:
`/plugin install olho --marketplace GMR714/olho`. Um agente sem skills pode seguir o mesmo texto: cole o
`skills/olho/SKILL.md` no arquivo de instruções dele (`AGENTS.md`, `GEMINI.md`...).

Depois é só perguntar sobre um vídeo ("o que acontece aos 3:00 em demo.mp4?", "liste toda vez que o placar muda em
jogo.mp4").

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

Com o Claude: Sonnet 5.5 por padrão e Opus 5.5 no `find` (foi medido que ele precisa), os dois com esforço baixo:
mais esforço não acertou mais quando os quadros certos já estavam na frente do modelo. Os outros caminhos usam o
modelo padrão deles, a não ser que o `--model` diga outro. Os números de acerto acima foram medidos com o Claude; os
outros modelos foram conferidos só no exemplo de cima.

Cada comando mostra o custo quando o caminho informa (os do Claude); os outros mostram "cost unknown". Com o caminho
`cli` numa assinatura do Claude, o custo mostrado é o preço de tabela, e o que se gasta é a assinatura. O caminho
`api` liga a troca de modelo do próprio servidor: o pedido que o modelo recusa roda de novo num modelo reserva.

## Limites

- Não ouve: som, música e efeito sonoro ficam de fora. A fala só entra pela transcrição.
- Texto pequeno só se lê numa janela ou num quadro em tamanho cheio, não no mapa.
- Os números de acerto vêm de dois canais e foram medidos com os pedidos originais em português; esta versão usa
  pedidos em inglês.

## Desenvolver

```bash
uv venv && uv pip install -e ".[dev,api]"
.venv/Scripts/python -m pytest -q      # ou .venv/bin/python no macOS e no Linux
claude plugin validate ./
```

## Licença

[MIT](LICENSE)
