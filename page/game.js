// Partida dos jogos sem atalho próprio. Quem escolhe a página é pageOf, em shared/jogos.js.
import * as core from '../shared/nucleo/geral'
import { gamePage } from '../utils/partida'

Page(gamePage(core))
