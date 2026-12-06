<div align="center">

<img src="docs/media/hero.png" alt="olho: entendimento de vídeo agêntico. 1,6 vez mais eventos da tela achados que com um quadro por segundo (87% contra 53%, mesmo modelo). Até 148 vezes menos tokens que mandar os quadros: 4 minutos de slides numa imagem, 4 minutos de um filme de ação movimentado em três. Open source, MIT, plug and play em qualquer agente e qualquer modelo." width="900">

# olho

### Entendimento de vídeo agêntico. Open source, plug and play.

**Seu agente de IA não assiste vídeo. Ele pega um quadro por segundo e chuta.** O olho mostra ao modelo todo quadro
em que algo muda, em poucas folhas com o tempo em cima de cada quadro, e deixa o modelo ver de perto os momentos que
quiser. A resposta vem com o instante exato. Qualquer modelo, qualquer agente.

</div>

- **Acha 1,6 vez mais:** 87% dos eventos da tela num vídeo real de 19 minutos, contra 53% de um quadro por segundo.
  Mesmo modelo, mesmo pedido. Fusões, clarões e giros: 38 de 44 contra 2.
- **Até 148 vezes menos tokens que os quadros:** 4 minutos de slides cabem numa imagem de 1.936 tokens (148 vezes
  menos que um quadro 720p por segundo); 4 minutos de um filme de ação movimentado, em três imagens e 11.352 tokens
  (20 vezes menos).
- **Vídeo rápido:** quatro minutos de Tears of Steel, com tiros, lasers e um corte a cada poucos segundos. Os momentos
  que ficam meio segundo ou menos na tela (um raio de laser de 0,08 s, um close de 0,5 s): olho 12 de 12,
  um quadro por segundo 4 de 12. Mesmo modelo.
- **Pergunte sobre movimento, intenção, telas e estilo:** para que lado um soldado desce a corda e como atira, o que
  um painel responde quando apertam um botão, como um homem vira holograma, passo a passo. [Casos de uso](#casos-de-uso).
- **Plug and play:** `npx skills add GMR714/olho` instala em mais de 70 agentes de código. Claude, GPT, Gemini ou um
  modelo local. MIT.

<div align="center">

[![Licença: MIT](https://img.shields.io/badge/license-MIT-00ff41?labelColor=000000)](LICENSE)
![Python 3.10+](https://img.shields.io/badge/python-3.10%2B-00ff41?labelColor=000000)
[![Agent Skill](https://img.shields.io/badge/agent%20skill-npx%20skills%20add%20GMR714%2Folho-00ff41?labelColor=000000)](#usar-pelo-seu-agente)

<img src="docs/media/launch.gif" alt="O filme de lançamento, curto: um filme de ação visto a um quadro por segundo perde um raio de laser que fica 0,08 s na tela entre duas amostras; o olho lê o filme inteiro a 15 quadros por segundo, acha o raio aos 2:27,80 e mostra; perguntas sobre movimento, intenção, telas e estilo com as respostas reais; depois entendimento de vídeo agêntico, 1,6 vez mais achados, até 148 vezes menos tokens e a linha de instalação." width="860">

[English](README.md)

</div>

## Por quê

Um agente de IA costuma "assistir" a um vídeo puxando mais ou menos um quadro por segundo. É também o padrão da
[entrada de vídeo do Gemini](https://ai.google.dev/gemini-api/docs/video-understanding), cuja documentação avisa que
ela pode perder detalhes em vídeos com movimento rápido ou troca rápida de cena. O que acontece entre duas amostras
não existe para o modelo.

O olho lê o vídeo inteiro sem IA, a 15 quadros por segundo, e guarda todo quadro em que algo novo aparece. Quatro
minutos de slides cabem numa folha, quatro minutos de um filme de ação em três, um vídeo de 19 minutos em uma dúzia. O
modelo vê tudo num pedido só, pede para ver de perto os momentos que importam e responde com o instante que leu nos
quadros.

## Vídeo rápido

<img src="docs/media/x_film.png" alt="Entre duas amostras, no filme: um raio de laser na tela a partir de 2:27,79 por 0,08 s, entre as amostras de um quadro por segundo em 2:27,5 e 2:28,5, e um close de uma mão virando o interruptor de um rifle a partir de 2:16,96 por 0,5 s, entre 2:16,5 e 2:17,5. Um quadro por segundo: não está lá. olho: 2:27,80, um raio de laser acerta o robô; 2:17,00, a mão dele vira o interruptor do rifle. Imagens: Tears of Steel, (CC) Blender Foundation." width="860">

[`examples/film`](examples/film) é o teste: quatro minutos de [Tears of Steel](https://mango.blender.org), o filme
aberto da Blender Foundation, da memória refeita numa ponte do canal até soldados lutando contra robôs numa igreja.
Doze perguntas, cada uma conferida quadro a quadro, feitas três vezes ao Claude Sonnet 5.5: o olho contra um quadro
por segundo pelo mesmo caminho.

| tipo de pergunta (três rodadas cada) | um quadro por segundo | olho |
|---|---|---|
| momentos rápidos: um tiro de rifle, um raio de laser, uma onda de choque (2 quadros cada), um close de 0,5 s | 4 de 12 | **12 de 12** |
| pessoas: o que sobe pela grade, o que um soldado se prepara para fazer, como ele desce uma corda | 9 de 9 | **9 de 9** |
| máquinas e telas: um painel que responde ERROR, luzes que se apagam, um contador que chega a 100% | 9 de 9 | **9 de 9** |
| estilo visual: o efeito de holograma, a paleta de cada lugar | 3 de 6 | **4 de 6** |
| **as doze** | **25 de 36** | **34 de 36** |

No que um quadro por segundo também vê, as pessoas, as telas e o holograma, os dois acertaram tudo. A diferença está
nos momentos entre duas amostras. O olho viu o raio de laser, a onda de choque, o traçante que acerta a torre e o
close de meio segundo em todas as rodadas, com o tempo. Um quadro por segundo acertou 4 de 12: três situando o tiro
entre dois quadros que tinha ("He fires between the 1:31.5 shot of him aiming and the cut to the tower at 1:32.5,
roughly 1:32") e um chutando uma rajada que ele mesmo disse não ver. A pergunta da paleta deu errado para os dois: eles
descreveram só a ponte (a única resposta do olho que o corretor contou deve isso a um letreiro magenta e a tons de pele
quentes). Lido à mão, 33 contra 24. O olho mostrou mais quadros, então custou 60% a mais (US$0,067 por pergunta, preço
de tabela) e levou mais ou menos o mesmo tempo (24 s contra 22 s).

## Casos de uso

Respostas reais desse teste: o olho com o Claude Sonnet 5.5, a primeira das três rodadas, palavra por palavra (o
teste é em inglês). Toda resposta de toda rodada está em [`examples/film/results`](examples/film/results).

**Movimento.** *A soldier on a rope in front of the church organ fires his rifle. Is he going up or down the rope, and
with how many hands does he shoot?*

> He is sliding down the rope and shoots with one hand (his other hand grips the rope overhead). `[2:25.40, 2:26.20, 2:26.73]`

Ele desce a corda e atira com uma mão só.

**Intenção.** *On another balcony, from about 2:15 to 2:20, a soldier in a dark coat handles his rifle. What is he
doing with it, and what is he getting ready to do?*

> He is adjusting the rifle's controls: he flips or checks switches and indicator lights on the weapon's side, then
> fits or attaches a small round part or cylinder to it. He is arming the weapon to fire down at the targets in the
> hall below. `[2:15.67, 2:17.00, 2:18.33, 2:19.27]`

Ele mexe nos controles do rifle e arma a arma para atirar nos alvos do salão lá embaixo.

**Máquinas e telas.** *In the lab, a hand presses a big green button on a console, twice. What is written on the
button, and what does the console show after the second press? When does it change?*

> The button reads "PLAYBACK". After the second press the green panels turn red and show "ERROR!!!". The change begins
> at about 0:32.20 (first red ERROR!!! frame), after the second press starting around 0:31.53.

O botão diz PLAYBACK; no segundo toque o painel fica vermelho com ERROR!!!. Ele começa a ficar vermelho em 0:32,50 e
está todo vermelho em 0:32,83.

**Estilo visual.** *On the canal bridge, around 1:09, one of the two men stops being a person. Describe what happens
to the image, step by step, and what is standing there once it settles.*

> [...] (1) at 1:09.13 both are normal. (2) At 1:09.40 the right figure turns into a blue wireframe outline. (3) At
> 1:09.60-1:09.87 that outline spreads into translucent, low-poly polygonal shards that look like glassy wings [...]
> (4) At 1:10.00-1:10.27 the image washes out into a pale white-blue haze. (5) At 1:10.40-1:10.53 it becomes cyan
> glitch streaks, a digital smear. (6) At 1:10.67 the cyan fades and a machine appears. Once it settles (1:10.80
> onward) a huge dark metal robot with cables, hoses and pink graffiti stands where the person was.

O homem vira uma malha de arame, que se espalha em cacos de polígono, uma névoa branca, um borrão ciano, e no lugar
dele fica um robô gigante. A malha começa em 1:09,38, a onda ciano vai de 1:10,46 a 1:10,71 e o robô está lá desde
1:10,71.

**Um momento de meio segundo.** *In the middle of that balcony scene a close-up lasts only an instant. What does it
show, and when?*

> A close-up of the man's hand working the controls of a black mechanical gun or device, with a red indicator light, a
> green light and a small toggle switch. It lasts from about 2:17.00 to 2:17.40, before the shot returns to his face at
> 2:17.53.

O close da mão no interruptor do rifle fica na tela de 2:16,96 a 2:17,46. Um quadro por segundo, com o mesmo modelo,
descreveu outro plano.

Fora deste teste, no projeto em que o olho nasceu, os mesmos comandos desmontam uma edição (todo corte, fusão, clarão
e marcação com o instante: o teste de 19 minutos abaixo) e conferem um vídeo renderizado atrás de defeito antes de ele
sair (`olho check`).

## Resultados

<img src="docs/media/x_bench.png" alt="O olho acha 87% de 125 eventos da tela num vídeo animado real de 19 minutos; um quadro por segundo, 53%. Transições 38 de 44 contra 2 de 44, marcações 33 de 38 contra 31, fotos em moldura 38 de 43 contra 33. Mesmo modelo, Claude Opus 5.5, mesmo pedido, mesmas folhas." width="860">

| mesmo modelo, mesmo pedido | um quadro por segundo | olho |
|---|---|---|
| um vídeo animado de 19 min, 125 eventos com o tempo tirado do próprio projeto da edição (Claude Opus 5.5) | 66 achados (53%) | **109 achados (87%)** |
| as transições dele (fusões, clarões, giros) | 2 de 44 | **38 de 44** |
| [o filme](examples/film): doze perguntas sobre 4 minutos movimentados, três rodadas (Claude Sonnet 5.5) | 25 de 36 | **34 de 36** |
| [a corrida](examples/race): dez perguntas sobre uma transmissão de 4 min feita para o teste, três rodadas (Claude Sonnet 5.5) | 12 de 30 | **19 de 30** |
| um aviso que fica 0,27 s na tela de um vídeo de 4 min ([faça você mesmo](examples/needle/make_needle.py)) | "Não achei", 27 s | **2:37,67, texto lido**, 11 s |

Só os quadros mudam: um quadro por segundo é o próprio caminho do olho alimentado com o quadro que está na tela a cada
meio segundo. Medido em 5 e 6/12/2026 com esta versão; como, e os testes em que o olho vai pior, em
[docs/BENCHMARKS.md](docs/BENCHMARKS.md).

Quanto custa mostrar ao modelo um vídeo inteiro de 4 minutos:

| | imagens | tokens de imagem |
|---|---|---|
| um quadro por segundo, 720p | 240 | uns 287.000 (221.720 nos quadros 2,4:1 do filme) |
| **o mapa do olho**, slides | **1** | **1.936** (148 vezes menos) |
| **o mapa do olho**, a corrida (algo se mexe o tempo todo) | **2** | **uns 7.500** (38 vezes menos) |
| **o mapa do olho**, o filme (um corte a cada poucos segundos) | **3** | **11.352** (20 vezes menos) |

Depois o modelo pede de perto só os segundos de que precisa.

Onde o olho vai pior: ele mostra mais quadros ao modelo, então, com o mesmo modelo, custa mais por pergunta (uns
40-70% a mais, preço de tabela) e leva mais ou menos o mesmo tempo. E, na corrida, o menor modelo do Gemini lendo o
próprio arquivo de vídeo acertou 15 de 30, contra 6 de 30 do olho nesse mesmo modelo: a corrida não para de se mexer,
o mapa dela tem 704 miniaturas pequenas, e um modelo pequeno que vê toda imagem num tamanho fixo não acha nelas uma
faixa de poucos pixels. Use um modelo bom com imagem. [Os números](docs/BENCHMARKS.md).

## Experimente

Você precisa de Python 3.10+ e do [FFmpeg](https://ffmpeg.org/download.html) no PATH (`winget install Gyan.FFmpeg`,
`brew install ffmpeg`, `sudo apt install ffmpeg`).

```bash
uv tool install git+https://github.com/GMR714/olho      # ou pipx install, ou pip install
olho ask video.mp4 "Quando o logo aparece pela primeira vez?"
```

Uma rodada real, no filme:

```
$ olho ask tears_busy.mp4 "A big grey robot climbs up between the carved golden pillars. What hits it, and when?"
  round 1: 8 s, US$0.055, asked for 3 window(s) and 2 frame(s)
  round 2: 8 s, US$0.060, asked for 0 window(s) and 0 frame(s)
- A big grey robot climbs up between the carved golden pillars. What hits it, and when?
  A thin bright golden beam/streak (a shot fired by the man on the rope who is shooting a rifle) hits the climbing
  grey robot. It first appears at about 2:27.80 and a second beam streak is seen at about 2:28.33. The robot then
  tumbles and falls, crashing to the floor by about 2:29.5.  [2:27.80, 2:28.33] confidence medium
2 round(s), 15.7 s, US$0.115; sheets in …/olho/cache/olho-busy_tears_busy_…/ask_20261206_113124_…
```

O raio fica na tela a partir de 2:27,79 por dois quadros (0,08 s), e de novo em 2:28,04, 2:28,33 e 2:28,58.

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
  de 17 detalhes. Pergunte poucas de cada vez. Uma pergunta em partes pode voltar com uma parte só: no filme, "a paleta
  de cada um dos três lugares" voltou só com a ponte, no olho e no um quadro por segundo.

## Desenvolver

```bash
uv venv && uv pip install -e ".[dev,api]"
.venv/Scripts/python -m pytest -q      # ou .venv/bin/python no macOS e no Linux
claude plugin validate ./
```

## Licença

[MIT](LICENSE). Se o olho te poupou tempo, uma estrela ajuda outras pessoas a achá-lo.
