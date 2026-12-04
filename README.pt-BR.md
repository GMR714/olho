# olho

**Um agente de IA assistindo a um vídeo inteiro.** O olho indexa o vídeo sem IA, monta folhas com os quadros que
importam, com o tempo em cima de cada um, e mostra ao Claude em rodadas: primeiro o vídeo inteiro, depois os momentos
que ele pede para ver de perto. A resposta vem com o instante exato.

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

Os comandos que chamam o Claude usam um de dois caminhos:

- **`cli`** (o padrão quando está instalado): o [Claude Code](https://code.claude.com/docs/en/setup) com o seu login.
  Cada chamada é isolada: sem ferramentas, sem as suas configurações, CLAUDE.md, plugins ou hooks, e sem guardar
  sessão.
- **`api`**: o SDK da Anthropic em Python. Instale com o extra `api` e entre com `ant auth login` (ou defina
  `ANTHROPIC_API_KEY`).

## Usar pelo Claude Code

O repositório é um plugin do Claude Code e o próprio marketplace dele. A skill ensina o agente quando usar cada
comando e como ler as folhas:

```
/plugin install olho --marketplace GMR714/olho
```

ou, em dois passos, `/plugin marketplace add GMR714/olho` e `/plugin install olho@olho`. Depois é só perguntar ao
Claude sobre um vídeo ("o que acontece aos 3:00 em demo.mp4?", "liste toda vez que o placar muda em jogo.mp4"). Sem o
plugin, dá para copiar `skills/olho/` para `~/.claude/skills/`.

## Comandos

Sem IA (qualquer agente consegue ler as imagens que eles gravam):

```bash
olho map    video.mp4                 # o mapa: folhas do vídeo inteiro, mais o speech.txt
olho window video.mp4 1:12 1:19       # uma folha de perto com todo quadro que mudou no trecho
olho frame  video.mp4 1:15.3          # um quadro em tamanho cheio, para ler texto pequeno
```

Com o Claude:

```bash
olho ask   video.mp4 "pergunta 1; pergunta 2"     # respostas com os instantes e a certeza
olho find  video.mp4 "toda vez que o placar muda" [--start 2:00 --end 5:00]
olho diary video.mp4                              # o diário visual; as perguntas seguintes usam ele no lugar do mapa
olho check video.mp4 "toda vez que o placar muda" [--presence]   # confere cada linha de perto
```

O `find` grava uma linha por ocorrência, e o tempo pode errar até uns 0,8 s. O `check` põe uma faixa de quadros de
perto em volta de cada linha, dá um veredito (se é defeito ou, com `--presence`, se está na tela) e lê o instante
exato.

Opções comuns: `--backend auto|cli|api`, `--model`, `--effort` (baixo por padrão), `--lang` (a língua das respostas;
por padrão, a da pergunta), `--transcript ARQUIVO`, `--cache-dir`, `--workers`, `--json`.

| variável de ambiente | o que faz |
|---|---|
| `OLHO_CACHE` | onde ficam índices, folhas e resultados (padrão: a pasta de cache do usuário) |
| `OLHO_BACKEND` | `cli` ou `api` quando o `--backend` é `auto` |
| `OLHO_GPU=0` | nunca tentar ler o vídeo pela CUDA |
| `OLHO_FFMPEG`, `OLHO_FFPROBE`, `OLHO_CLAUDE_BIN` | o caminho das ferramentas quando não estão no PATH |

## Python

```python
import olho

out = olho.ask("video.mp4", "Quando o logo aparece pela primeira vez?")
for a in out["answers"]:
    print(a["answer"], a["times"], a["confidence"])

achados = olho.find("video.mp4", "todo gol", backend="api")
print(achados["file"])
```

## Modelos e custo

Sonnet 5.5 por padrão e Opus 5.5 no `find` (foi medido que ele precisa), os dois com esforço baixo: mais esforço não
acertou mais quando os quadros certos já estavam na frente do modelo. Cada comando mostra o custo. Com o caminho `cli`
numa assinatura do Claude, o custo mostrado é o preço de tabela, e o que se gasta é a assinatura. O caminho `api` liga
a troca de modelo do próprio servidor: o pedido que o modelo recusa roda de novo num modelo reserva.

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
