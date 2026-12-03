import { getCollection, type CollectionEntry } from "astro:content";
import type { Lang } from "./i18n";

export type Noticia = CollectionEntry<"noticias">;

// Na ordem do site (campo "ordem" = posição no antigo data/articles.json),
// não por data — o painel permite reordenar.
export async function noticiasDoIdioma(lang: Lang): Promise<Noticia[]> {
  const todas = await getCollection("noticias", (n: Noticia) => n.data.lang === lang);
  return todas.sort((a: Noticia, b: Noticia) => a.data.ordem - b.data.ordem);
}

export async function idsTraduzidos(): Promise<Set<string>> {
  return new Set((await noticiasDoIdioma("en")).map((n) => n.data.id));
}

// O corpo é o HTML original, guardado como está depois do front matter.
// Renderizado cru (set:html), sem passar pelo processador de Markdown.
export function corpoHtml(n: Noticia): string {
  return (n.body ?? "").replace(/\n$/, "");
}

/** Corpo para a página da notícia: o mesmo HTML, com as imagens carregadas só
 * quando chegam perto da tela (o texto e os arquivos não mudam; o RSS usa
 * corpoHtml sem esse ajuste). */
export function corpoHtmlDaPagina(n: Noticia): string {
  return corpoHtml(n).replace(/<img\b(?![^>]*\bloading=)/gi, '<img loading="lazy" decoding="async"');
}

// Mesmo resumo usado por scripts/generate_seo.py (meta description, RSS):
// subtítulo ou início do corpo sem tags, cortado em 220 caracteres.
const RESUMO_MAX = 220;

export function semHtml(html: string): string {
  return html
    .replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function resumo(n: Noticia): string {
  if (n.data.description) return n.data.description;
  const texto = n.data.subtitle || semHtml(corpoHtml(n));
  if (texto.length <= RESUMO_MAX) return texto;
  return texto.slice(0, RESUMO_MAX).replace(/\s+\S*$/, "") + "…";
}

export function formatarData(iso: string, lang: Lang): string {
  const [ano, mes, dia] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat(lang === "en" ? "en-US" : "pt-BR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(ano, mes - 1, dia)));
}

export interface Secao {
  id: string;
  titulo: string;
}

function slug(texto: string): string {
  return (
    texto
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      // Até 60 caracteres, sem cortar palavra no meio.
      .replace(/^(.{0,60})(?:-.*)?$/, "$1") || "secao"
  );
}

/** Sumário da notícia: os subtítulos (<h2>/<h3>) do corpo, cada um com um id
 * para o link "ir para a seção". Só acrescenta o atributo id às tags dos
 * subtítulos (o texto não muda); um id que já exista é mantido. */
export function secoesDoCorpo(html: string): { html: string; secoes: Secao[] } {
  const secoes: Secao[] = [];
  const usados = new Set<string>();
  const novoHtml = html.replace(/<(h[23])\b([^>]*)>([\s\S]*?)<\/\1>/gi, (tag, nome: string, attrs: string, dentro: string) => {
    // Tags do subtítulo são inline (<span>, <font>, <i>): saem sem virar
    // espaço, senão "(sobre a tabela)</span>:" vira "(sobre a tabela) :".
    const titulo = semHtml(dentro.replace(/<[^>]+>/g, ""));
    if (!titulo) return tag;
    const existente = /\bid\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1];
    let id = existente ?? slug(titulo);
    if (!existente) {
      const base = id;
      for (let i = 2; usados.has(id); i++) id = `${base}-${i}`;
    }
    usados.add(id);
    secoes.push({ id, titulo });
    return existente ? tag : `<${nome}${attrs} id="${id}">${dentro}</${nome}>`;
  });
  return { html: novoHtml, secoes };
}
