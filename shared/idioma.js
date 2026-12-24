// Idioma do app: português ou inglês. Vale para relógio, celular e ferramentas; o que não é português usa o inglês.
let i = 1
/** Código do idioma, como pt-BR ou en-US. */
export function setLang(code) { i = /^pt/i.test(String(code || '')) ? 0 : 1 }
export const lang = () => (i === 0 ? 'pt' : 'en')
/** Um par [português, inglês]; texto simples passa direto. */
export const pick = (p) => (Array.isArray(p) ? p[i] : p)
/** Tradutor de uma tabela { chave: [português, inglês] }. {0}, {1}… recebem os valores, na ordem. */
export const texts = (table) => (key, ...v) => pick(table[key]).replace(/\{(\d)\}/g, (m, n) => v[n])
