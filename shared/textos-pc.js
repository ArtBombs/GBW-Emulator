// Textos de tools/enviar-jogos.mjs e de web/enviar.html.
import { texts } from './idioma.js'

export const PC = {
  uso: ['Diga a pasta dos jogos:', 'Give the folder with your games:'],
  pasta: ['C:\\pasta\\dos\\jogos', 'C:\\your\\games\\folder'],
  semPasta: ['Não consegui abrir a pasta: {0}', 'Could not open the folder: {0}'],
  nenhum: ['Nenhum jogo que o app aceite nesta pasta.', 'No game the app accepts in this folder.'],
  aceitos: ['{0} jogos aceitos, {1} recusados', '{0} games accepted, {1} refused'],
  digite: ['Endereço para digitar no app Zepp:  {0}', 'Address to type in the Zepp app:  {0}'],
  outros: ['Se não conectar, tente também:      {0}', 'If it does not connect, also try: {0}'],
  marque: ['Marque os jogos na página:          {0}', 'Select the games on this page:    {0}'],
  rede: ['O sistema pode pedir permissão de rede: aceite para redes privadas.', 'Your system may ask for network permission: allow it for private networks.'],
  jaAberto: ['Já está aberto em outra janela. Abrindo a página de novo.\nPara trocar de pasta, feche a outra janela primeiro.', 'It is already open in another window. Opening the page again.\nTo change folders, close the other window first.'],
  chegou: ['No relógio: {0}', 'On the watch: {0}'],
  relatorio: ['Velocidade prevista no Amazfit Balance', 'Estimated speed on the Amazfit Balance'],
  recusados: ['Recusados', 'Refused'],
  // página
  titulo: ['Enviar jogos ao relógio', 'Send games to your watch'],
  passo1: ['Marque os jogos na lista abaixo.', 'Select the games in the list below.'],
  passo2: ['No app Zepp, na página do GBW Emulator, digite este endereço em Enviar do computador:', 'In the Zepp app, on the GBW Emulator page, type this address in Send from a computer:'],
  passo3: ['Abra o GBW Emulator no relógio, com o app Zepp aberto e o celular no mesmo Wi-Fi deste computador.', 'Open GBW Emulator on your watch, with the Zepp app open and your phone on the same Wi-Fi as this computer.'],
  jogo: ['Jogo', 'Game'],
  previsao: ['Velocidade prevista no Balance', 'Estimated speed on the Balance'],
  tamanho: ['Tamanho', 'Size'],
  fechado: ['O programa foi fechado. Rode o comando de novo.', 'The program was closed. Run the command again.'],
  conectado: ['Celular conectado.', 'Phone connected.'],
  conectou: ['O celular se conectou às {0}.', 'Your phone last connected at {0}.'],
  ainda: ['O celular ainda não se conectou.', 'Your phone has not connected yet.'],
  tente: ['Se não conectar, tente também: {0}.', 'If it does not connect, also try: {0}.'],
  noRelogio: ['No relógio', 'On your watch'],
  fila: ['Na fila, abra o GBW Emulator no relógio', 'Waiting, open GBW Emulator on your watch'],
  calculando: ['Calculando…', 'Estimating…'],
  naoAceita: ['{0} arquivos que o app não aceita', '{0} files the app does not accept'],
}
export const t = texts(PC)
