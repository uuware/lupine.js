import { wordCount } from '../shared/expr';

// A long text (a book as a .txt file, a manual pasted) in sections: the lines that are titles ("第一章 …", "第十二回 …",
// "Chapter 3 …", "序章", "Preface" …, or those of a pattern given), the volumes ("第一卷 …") above them. A text without
// titles is cut into parts of some 5000 characters at the ends of paragraphs. The flow step text.sections.

export interface TextSection {
  title: string;
  vol: string;
  body: string;
  words: number;
}

const NUM = '[零一二三四五六七八九十百千万〇两0-9０-９]+';
const TITLE = new RegExp(
  `^(第${NUM}[章回节集篇]|chapter\\s+([0-9]+|[ivxlc]+)\\b|序章|序言|楔子|引子|前言|后记|尾声|番外|prologue|epilogue|preface)`,
  'i',
);
const VOL = new RegExp(`^第${NUM}[卷部]`);
/** a title is a short line */
const TITLE_MAX = 60;
const PART = 5000;
const MAX_SECTIONS = 5000;

const countWords = wordCount;

/** the same line endings, no spaces at the ends of lines, at most one empty line between paragraphs */
export const cleanText = (text: string): string =>
  text
    .replace(/^﻿/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.replace(/[ \t]+$/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/** a title as one line: "第一章　序" stays, "CHAPTER I. Down the Rabbit-Hole" stays */
const titleOf = (line: string) => line.trim().replace(/\s{2,}/g, ' ');

export const splitSections = (raw: string, pattern?: string, size = PART): TextSection[] => {
  const text = cleanText(raw);
  let own: RegExp | null = null;
  if (pattern) {
    try {
      own = new RegExp(pattern, 'i');
    } catch {
      throw new Error(`Not a pattern: ${pattern}`);
    }
  }
  const isTitle = (line: string) => {
    const l = line.trim();
    return !!l && l.length <= TITLE_MAX && (own ? own.test(l) : TITLE.test(l));
  };
  const lines = text.split('\n');
  const out: TextSection[] = [];
  let vol = '';
  let cur: { title: string; vol: string; lines: string[] } | null = null;
  const before: string[] = [];
  const close = () => {
    if (!cur) return;
    const body = cur.lines.join('\n').replace(/^\n+|\n+$/g, '');
    out.push({ title: cur.title, vol: cur.vol, body, words: countWords(body) });
    cur = null;
  };
  for (const line of lines) {
    const l = line.trim();
    if (!own && l.length <= TITLE_MAX && VOL.test(l)) {
      close();
      vol = titleOf(l);
      continue;
    }
    if (isTitle(line)) {
      close();
      cur = { title: titleOf(line), vol, lines: [] };
      continue;
    }
    if (cur) (cur as { lines: string[] }).lines.push(line);
    else before.push(line);
  }
  close();
  // the text before the first title: a preface when it is long (a title, an author, a table of contents: dropped)
  const head = before.join('\n').trim();
  if (out.length && countWords(head) > 300) out.unshift({ title: /[㐀-鿿]/.test(head) ? '前言' : 'Preface', vol: '', body: head, words: countWords(head) });
  if (out.length) return out.filter((c) => c.body.trim() || c.title).slice(0, MAX_SECTIONS);
  return byLength(text, Math.max(500, size || PART)).slice(0, MAX_SECTIONS);
};

/** no titles: parts of some PART characters, cut at the end of a paragraph */
const byLength = (text: string, part: number): TextSection[] => {
  const zh = /[㐀-鿿]/.test(text);
  const paras = text.split(/\n(?=\s*\S)/);
  const out: TextSection[] = [];
  let buf: string[] = [];
  let size = 0;
  const flush = () => {
    if (!buf.length) return;
    const body = buf.join('\n').trim();
    const n = out.length + 1;
    out.push({ title: zh ? `第${n}节` : `Part ${n}`, vol: '', body, words: countWords(body) });
    buf = [];
    size = 0;
  };
  for (const p of paras) {
    buf.push(p);
    size += p.length;
    if (size >= part) flush();
  }
  flush();
  return out;
};
