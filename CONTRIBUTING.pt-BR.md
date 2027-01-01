# Como contribuir

[English](CONTRIBUTING.md)

O GBW Emulator é um projeto de fã, aberto, e dá para ajudar sem programar. Hoje, a contribuição mais útil é um bom teste em um relógio
que não seja o Amazfit Balance.

## Testar no seu relógio

**O jeito rápido:** instale o [RetroBench](https://github.com/ArtBombs/GBW-Emulator/releases/tag/retrobench-v1.0.3). Ele testa o relógio sozinho em uns 3 minutos e abre uma issue com o relato já
preenchido.

**Com os seus jogos:**

1. [Instale o app](README.pt-BR.md#instalar) e ligue o **Modo desenvolvedor** na página dele no celular.
2. Jogue o mesmo jogo por pelo menos um minuto. Adjustris e Dunas vêm com o app, então servem para todo mundo comparar.
3. Toque em **EXIT** e espere no menu do relógio, com o app Zepp aberto.
4. Na página do celular, em **Medições**, copie o que está em **Texto completo, para copiar**.
5. [Abra uma issue](https://github.com/ArtBombs/GBW-Emulator/issues/new) com esse texto, o modelo do relógio e o que você notou na imagem
   e nos controles. Teste em que deu tudo certo também ajuda.

## Relatar um problema

Procure antes nas [issues](https://github.com/ArtBombs/GBW-Emulator/issues?q=is%3Aissue). Se o seu caso não estiver lá, abra uma e conte:

- o modelo do relógio, a versão do Zepp OS e a do app, que aparece no topo do menu do relógio;
- o jogo, a região e o tamanho dele;
- o que você fez, passo a passo, o que esperava e o que aconteceu;
- se acontece toda vez;
- o texto da medição, se o jogo chegou a rodar.

Foto ou vídeo ajuda muito. Não anexe o arquivo do jogo. Sem o modelo do relógio e os passos, ninguém consegue reproduzir o problema, e
a issue pode ser encerrada.

## Onde a ajuda faz mais diferença

- **Outros relógios.** Só o Balance foi testado. Velocidade e memória livre nos outros modelos e chips são desconhecidas.
- **Jogos mais rápidos.** Os arquivos `tools/atalhos*.mjs` reescrevem as rotinas pesadas de jogos conhecidos como uma função só. Eles
  não têm nenhum byte de jogo, e cada rotina é conferida com as instruções originais.
- **Tela.** No Balance, qualquer mudança na imagem custa cerca de 15 ms do sistema, seja qual for o tamanho. Mexer menos vezes na tela
  acelera todos os jogos.
- **Efeitos linha por linha.** Hoje aparecem sem o efeito.
- **Idiomas.** Os textos ficam em pares, fáceis de ampliar: veja [Traduzir](README.pt-BR.md#traduzir).

As metas de longo prazo estão no [Roadmap](README.pt-BR.md#roadmap).

## Mexer no código

1. Para uma mudança grande, abra uma issue antes, para combinarmos o caminho antes de você gastar o seu tempo.
2. Leia [Como funciona](README.pt-BR.md#como-funciona) e [Cuidado ao mexer no código](README.pt-BR.md#cuidado-ao-mexer-no-código). O Zepp OS
   tem armadilhas que só aparecem no relógio.
3. Faça um fork, crie um branch e deixe cada pull request com um assunto só.
4. Rode os testes. Eles simulam o relógio e o celular e levam alguns minutos. Linha que começa com `FALHA` é erro.

   ```
   npm install
   npm test
   ```

5. No pull request, diga o que mudou e como você testou: em qual relógio, ou só em simulação. Se for sobre velocidade, mande as medições
   de antes e de depois.

## Regras

- **Nenhum jogo comercial**, nem no código, nem nas issues, nem como link para baixar.
- Nada de nomes, logotipos ou artes da Nintendo ou de outras empresas dentro do app.
- O que você envia sai com a [licença MIT](LICENSE) do projeto, e você continua como autor no histórico de commits.
- Victor, [@ArtBombs](https://github.com/ArtBombs), revisa tudo e decide o que entra. É um projeto de hobby: a resposta pode levar alguns
  dias.
