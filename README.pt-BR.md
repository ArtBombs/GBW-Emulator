# GBW Emulator 0.20.0

[English](README.md)

Emulador de Game Boy que roda **inteiro no relógio** Amazfit (Zepp OS). O celular só entrega os arquivos: você adiciona os seus
`.gb` ou `.zip` por uma página no app Zepp e, daí em diante, o relógio faz tudo. Em português e inglês.

**[Pegue o QR do seu relógio](https://github.com/ArtBombs/GBW-Emulator/releases/latest)** e siga os três passos de [Instalar](#instalar). Não precisa de computador.

**1.160 downloads na loja oficial da Zepp até 31/12, um dia depois do lançamento, em 30/12/2026, em 80 países ou regiões.**

![Um relógio rodando Dr. Mario ao lado de um Game Boy preto e um Game Boy Advance azul](docs/photo.jpg)

> Ganhei meu Game Boy no Natal de 1996. Trinta anos depois, no Natal de 2026, compartilho este, que cabe no pulso.
>
> É um projeto aberto: teste no seu relógio, [mande seus resultados](https://github.com/ArtBombs/GBW-Emulator/issues) e ajude a levar os clássicos a mais pulsos.
>
> Victor, [@ArtBombs](https://github.com/ArtBombs)

![Adjustris e Dunas na tela redonda, nos dois estilos](docs/preview.gif)

*Captura do simulador, com o núcleo e as artes do app. No relógio, a velocidade depende do jogo: veja
[O que esperar](#o-que-esperar).*

Projeto de fã, aberto e sem fins lucrativos. Sem ligação com a Nintendo nem apoio dela: Game Boy é marca da empresa. Nenhum jogo
comercial acompanha o app.

## Os clássicos no pulso

| | |
| :---: | :---: |
| ![Tetris](docs/tetris.gif) | ![Dr. Mario](docs/dr-mario.gif) |
| Tetris: **cerca de 99%** | Dr. Mario: **cerca de 75%** |
| ![Super Mario Land 2](docs/super-mario-land-2.gif) | ![Pokémon Yellow](docs/pokemon-yellow.gif) |
| Super Mario Land 2: **cerca de 60%** | Pokémon Yellow: **cerca de 50%** |

Montagens animadas de [@ArtBombs](https://github.com/ArtBombs). O número é a velocidade média medida no Amazfit Balance,
arredondada ([detalhes](#velocidade-no-amazfit-balance)); 100% é a velocidade do aparelho original. Esses jogos pertencem aos seus donos e não vêm com o app: você
precisa ter o seu arquivo.

## Instalar

1. No app Zepp, ligue o [modo desenvolvedor](https://docs.zepp.com/docs/guides/tools/zepp-app/): Perfil > Configurações > Sobre e toque
   sete vezes no ícone do Zepp.
2. Abra a [página da release](https://github.com/ArtBombs/GBW-Emulator/releases/latest) em outra tela e ache o QR do seu relógio.
3. Leia o QR com o botão de escanear do modo desenvolvedor.

Cada QR só serve nos relógios escritos embaixo dele. O app precisa do Zepp OS 3 ou mais novo. Veja [quais relógios
já foram testados](#relógios-testados). Se você testar em outro, [conte como foi](CONTRIBUTING.pt-BR.md).

## Usar

1. No celular: app Zepp > seu relógio > apps > GBW Emulator > **SELECT FILE .gb**.
   Escolha um `.gb` ou um `.zip`. Se o `.zip` tiver vários jogos, todos entram.
2. No relógio: abra o GBW Emulator, com o app Zepp aberto. Ele busca os jogos sozinho.
3. Jogue. O progresso que o jogo salva fica no relógio. Remover o app apaga jogos e progresso.

Se a transferência cair no meio, abra o app no relógio de novo: ela continua de onde parou. Se a lista de jogos sumir do relógio, ela
se refaz sozinha pelos arquivos guardados.

## Modo desenvolvedor

Fica na página do celular e vem desligado. O relógio mede cada partida com mais de 5 segundos e guarda as 10 últimas. Com o modo
desenvolvedor ligado, elas vão para o celular quando o menu do relógio abre, e a página mostra a velocidade e os tempos de cada
parte. Com ele desligado, não saem do relógio. Ele também libera o envio de vários jogos de uma vez, pelo computador:

1. Dentro desta pasta: `node tools/enviar-jogos.mjs "C:\pasta\dos\jogos"`. Abre uma página com a
   velocidade prevista de cada jogo, inclusive os que estão em `.zip`. Marque os que quer enviar.
2. No celular, no mesmo Wi-Fi, digite em **Enviar do computador** o endereço que apareceu. Só
   precisa digitar de novo se ele mudar.
3. Abra o GBW Emulator no relógio.

## Controles e aparência

![O menu do relógio: jogos, ajustes, o fim da página e a tela Sobre](docs/menu.png)

Controles: os lados da imagem movem, o meio em cima e embaixo são as setas verticais, e a coroa
também move para os lados. No menu do relógio, **Controle** escolhe onde ficam os botões:

- **Centralizado:** B na esquerda, A na direita, Select e Start no meio.
- **Clássico:** A e B juntos na direita, Select e Start na esquerda.

**Tela** troca o tamanho da imagem (320 ou 360) e **Estilo**, a aparência. **Cores** escolhe entre:

- **do jogo:** as cores que o jogo de quatro tons ganhava ao rodar no aparelho colorido, uma paleta para o
  cenário e duas para as peças. A escolha é pelo título. Jogo de outra empresa usa a paleta padrão.
  Pokémon Red, Blue e Yellow (edições americanas) vão além: a cor de cada cidade, de cada Pokémon e da barra de
  vida está no arquivo do jogo, e muda a cada cena.
- **4 tons:** os tons do estilo.

As opções combinam entre si, e nenhuma muda quantas imagens o app grava.

![Os dois estilos nas telas redonda e quadrada](docs/screens.png)

Mais dois ajustes valem só durante a partida, e os dois começam ligados:

- **Brilho máximo** desliga o brilho automático e põe a tela em 100%. O seu brilho volta quando o jogo fecha.
- **Tela sempre ativa** mantém a tela acesa mesmo com o braço abaixado. Em **Não**, ela apaga como de costume no seu relógio.

Os dois gastam mais bateria.

## O que esperar

### Relógios testados

| Relógio | Situação | Resultado |
| --- | --- | --- |
| Amazfit Balance | **Funciona** | Mais de 16 horas de jogo medidas, veja abaixo. [Teste completo](https://github.com/ArtBombs/GBW-Emulator/issues/4) |
| Amazfit GTS 4 | Em investigação | 1 relato: o relógio trava e reinicia depois de abrir um jogo. Não recomendado por enquanto |
| Todos os outros com Zepp OS 3 ou mais novo | **Procura-se testador** | [Teste o seu em 3 minutos](https://github.com/ArtBombs/GBW-Emulator/releases/tag/retrobench-v1.0.3) |

O **[RetroBench](https://github.com/ArtBombs/GBW-Emulator/releases/tag/retrobench-v1.0.3)** é um app pequeno que testa o relógio sozinho e preenche o relato para você.

Em um relógio ainda não testado, os dois apps podem travar e reiniciar o aparelho. Eles não mexem no firmware e podem ser desinstalados a qualquer momento.

O pacote também é gerado para os outros relógios redondos (de 360 a
480) e para os quadrados (390x450, como o Bip 6, e 320x380) com Zepp OS 3 ou mais novo, qualquer que seja o chip (NXP, ZPS,
ZPS002/MHS, Dialog). Formato de imagem e layout foram conferidos em simulação; velocidade e memória livre nesses relógios são desconhecidas. No modo desenvolvedor, a medição mostra o chip.

### Velocidade no Amazfit Balance

Velocidade média em partidas de verdade, arredondada. 100% é a velocidade do console original.

| Jogo | Velocidade | Como fica | Tempo medido |
| --- | --- | --- | --- |
| Tetris | **cerca de 99%** | como no original | 11 h 20 min |
| Adjustris (vem com o app) | **cerca de 97%** | como no original | 7 min |
| Dr. Mario | **cerca de 75%** | um pouco mais lento | 1 h 35 min |
| Super Mario Land 2 | **cerca de 60%** | câmera lenta, dá para jogar; muda muito com a fase | 40 min |
| Pokémon Red e Yellow | **cerca de 50%** | metade da velocidade, dá para jogar | 17 min |
| Tetris Blast e Tetris Plus | cerca de 40% | lento | 2 h |
| Mortal Kombat 3 | cerca de 30% | lento demais | 10 min |

Medido de 22 a 31/12/2026, nas versões 0.3.0 a 0.20.0. Jogo que ficou mais rápido no caminho conta só a partir daí.
O tempo real de teste é maior: o celular guarda só as 30 últimas partidas.

Alguns jogos têm atalhos próprios (ver `tools/atalhos*.mjs`).
Peças e quebra-cabeça são o ponto forte;
quem ocupa o processador do console o tempo todo não chega à velocidade normal.

Pouca ação na tela não quer dizer pouco trabalho: o jogo pode estar tocando música, trocando o cenário
linha por linha ou só esperando a tela. Esperar também custa, se o emulador não perceber. O
núcleo ensaia uma volta de cada laço curto: se nada muda, pula direto para o próximo evento. E responde
ao cabo serial como o aparelho sem cabo, o que alguns jogos esperam antes de começar.

## Roadmap

Primeiro vem o que os relógios de hoje já conseguem fazer. O resto depende de relógios mais rápidos e de quem entrar no projeto, por
isso não há datas.

1. **Agora: mais relógios, clássicos mais rápidos.** Testar o app além do Balance e acelerar mais jogos.
2. **Depois: Game Boy Color.** Os jogos feitos só para o modelo colorido são recusados hoje. Eles pedem mais memória e um processador que
   chega ao dobro da velocidade, e o Balance ainda roda Pokémon Yellow a cerca de 50%.
3. **Um dia: Game Boy Advance.** É outra máquina, com processador de 32 bits: exige um núcleo novo e um relógio muito mais rápido.

Quer ajudar? Veja [como contribuir](CONTRIBUTING.pt-BR.md). Não precisa saber programar.

## Como funciona

| Arquivo | O que faz |
| --- | --- |
| `setting/index.js` | página no celular: adicionar, remover e modo desenvolvedor |
| `app-side/index.js` | entrega os jogos ao relógio em pedaços de 8 KB |
| `page/index.js` | menu do relógio e recebimento |
| `page/sobre.js` | a tela Sobre, com o QR de apoio |
| `page/game*.js` | a partida: uma página por grupo de jogos, cada uma com o núcleo dela (`pageOf`, em `shared/jogos.js`, escolhe) |
| `utils/partida.js` | o que todas elas fazem: controles, medição e aviso quando falta memória |
| `shared/cores.js` | a paleta de cada jogo; tabelas do projeto [SameBoy](https://github.com/LIJI32/SameBoy), licença Expat (ver `LICENSE-THIRD-PARTY.md`) |
| `shared/nucleo/*.js` | processador do jogo, gerado por `tools/gen-core.mjs`, um por grupo: só com os atalhos daqueles jogos |
| `shared/core.js` | o mesmo com todos os atalhos, usado só pelas ferramentas deste README |
| `shared/video.js` | transforma a memória de vídeo em cenário, faixas e peças |
| `shared/tga.js` | o arquivo de imagem que cada família de chip lê; `assets/gt.r/sonda.png` revela qual é a deste relógio |
| `utils/menu.js` | o menu do relógio, desenhado em pedaços que crescem com a lista de jogos |
| `utils/tela.js` | brilho e tempo de tela durante a partida, e a devolução depois |
| `utils/layout.js` | 2 tamanhos, 2 estilos e 2 controles da tela de jogo, na redonda e na quadrada: posições, áreas de toque e cores |
| `tools/montar-estilos.py` | recorta as artes do menu, da tela de jogo e do ícone, e grava em `assets/gt.r/e/` (redondo) e `assets/gt.s/e/` (quadrado); gabaritos em `design/` |
| `tools/montar-pagina.py` | prepara as artes da página do celular (pastas `PNG` e `SVG`) e grava em `setting/arte.js` |
| `tools/gen-dunas.mjs`, `asm.mjs` | código-fonte da Dunas e o montador que gera `assets/raw/dunas.bin` |
| `utils/link.js` | pedidos de pedaço ao celular, sem as sobras de memória do `request()` da ZML |
| `shared/zip.js` | abre o `.zip` sem recursos do navegador, que a página do celular não tem |
| `shared/idioma.js`, `shared/textos-*.js` | os textos, em pares [português, inglês] |
| `utils/library.js` | arquivos dos jogos e progresso salvo no relógio |
| `tools/enviar-jogos.mjs`, `web/enviar.html` | envio pelo computador, na rede de casa |
| `shared/previsao.js` | velocidade prevista, calibrada com a medição no Balance |
| `tools/atalhos.mjs` | rotinas pesadas de jogos conhecidos, achadas pela assinatura e reescritas como uma função só |
| `tools/atalhos-jogos.mjs` | o mesmo para Tetris Blast, Tetris 2, Tetris Plus, Tetris Attack e Super Mario Land 2 |
| `tools/atalhos-mario.mjs` | segundo lote do Super Mario Land 2: a corrente inteira de cada quadro, com movimento, colisão, câmera, inimigos e figuras |
| `tools/atalhos-toshinden.mjs` | Battle Arena Toshinden: barras de vida, golpes especiais, montagem dos lutadores, envio dos desenhos e carregamento das telas |

## Traduzir

Os textos ficam em `shared/textos-relogio.js`, `textos-celular.js` e `textos-pc.js`: cada linha tem o português e o inglês.
Para corrigir uma frase, mexa só ali. Para outro idioma, acrescente uma coluna e ensine `shared/idioma.js` a escolhê-la.

## Chips e imagens

O app grava a imagem do jogo em arquivos durante a partida, e cada família de chip lê esses arquivos de um jeito. O `zeus` converte as
artes do pacote para cada relógio; então o app abre uma imagem própria, a `sonda.png`, vê como ela foi convertida e grava a imagem do
jogo do mesmo modo. Se não reconhecer, usa o formato do Balance.

Em telas redondas menores que 480 pontos e quadradas menores que 390, moldura e botões encolhem com a tela, mas a imagem do jogo continua em múltiplos de 1/8.

## Cuidado ao mexer no código

O `zeus` coloca a página dentro de um bloco `with`. Nesse bloco, `var` fora de função vira uma
busca em objeto a cada leitura e escrita. A 0.1.0 tinha isso e ficou dezenas de vezes mais lenta.
Use sempre `let` ou `const`. O `tools/test-core.mjs` confere.

A página do celular (`setting/index.js`) roda num ambiente restrito: só os componentes do Zepp e uma
lista curta de recursos. `document`, `window`, `Uint8Array`, `FileReader` e `atob` não existem lá, e
usar um deles deixa a página em branco. O `tools/test-app.mjs` roda a página com a mesma restrição.

Não use o `request()` da ZML em repetição. Cada chamada deixa na memória uma cópia do que recebeu, e o
relógio reiniciava perto de 83% de um jogo de 1 MB. Para muitos pedidos seguidos, use `utils/link.js`.

Memória: o relógio não avisa quanto resta. No limite ele faz faxina a cada objeto criado, tudo fica lento, e uma imagem ou uma
gravação falha. Por isso o núcleo só guarda mais um banco do jogo se antes sobra uma folga, um banco que só tem desenhos não ganha
tabela de código, e cada grupo de jogos carrega só os atalhos dele.

Depois de mexer em `tools/gen-core.mjs`, em um dos `atalhos*.mjs` ou em `sequencias.json`:

```
node tools/gen-core.mjs                       gera os núcleos
node tools/test-zip.mjs                       confere a leitura de .zip
node tools/test-chip.mjs                      confere as imagens gravadas para cada família de chip
node tools/test-app.mjs [lingua=en]           roda o app inteiro com relógio e celular simulados (quadrado=1 para o quadrado)
node tools/test-core.mjs                      confere instruções e funções combinadas
node tools/test-atalhos.mjs "C:\jogo.gb"      confere os atalhos com um arquivo seu
node tools/test-pokemon.mjs "C:\jogo.gb"      joga sozinho e confere cada rotina de Pokémon (Red, Blue ou Yellow)
node tools/test-jogos.mjs "C:\jogo.gb"        confere cada rotina dos jogos de atalhos-jogos.mjs e o som pulado
```

As artes originais ficam em uma pasta `PNG`, ao lado desta, fora do git.

## Limites desta versão

- Sem som, sem jogos exclusivos do modelo colorido, jogos de até 1 MB e `.zip` de até 4 MB.
- Efeitos linha por linha (ondas) aparecem sem o efeito.
- Um toque por vez: jogos que pedem dois botões segurados juntos, como correr e pular, ficam difíceis mesmo com boa velocidade.

## Créditos

- **Adjustris**, de Dave VanEe (tbsp), 2005: domínio público, código em CC0 1.0. https://github.com/tbsp/Adjustris
- **Dunas**: demonstração feita para este projeto.
- **SameBoy**, de Lior Halphon: as paletas de cores, licença Expat.
- Conceito, direção, design, arte, testes em tempo real e refinamento: Victor, [@ArtBombs](https://github.com/ArtBombs). Código escrito com o Claude, da Anthropic.
- Código deste projeto: licença MIT (ver `LICENSE`).
