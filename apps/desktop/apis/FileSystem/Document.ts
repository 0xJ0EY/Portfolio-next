import type { FileSystem, FileSystemImage, FileSystemNode, FileSystemVideo } from "./FileSystem";

export const DocumentExtension = '.doc';
export const MediaPathAttribute = 'data-path';
export const MissingMediaAttribute = 'data-missing';
export const CaptionPlaceholderAttribute = 'data-placeholder';

export type DocumentMedia = FileSystemImage | FileSystemVideo;
export type DocumentRenderMode = 'view' | 'edit';

export type DocumentRenderOptions = {
  captionPlaceholder?: string
};

const BlockTags = ['p', 'h1', 'h2', 'h3', 'ul', 'ol', 'li'];
const InlineTags: Record<string, string> = { b: 'b', strong: 'b', i: 'i', em: 'i', u: 'u' };
const MediaTags = ['img', 'video'];
const DiscardedTags = ['script', 'style', 'iframe', 'object', 'embed', 'template', 'noscript', 'head', 'title', 'meta', 'link', 'svg', 'math', 'canvas', 'audio', 'source', 'form', 'input', 'button', 'select', 'textarea'];

export function serializeFileName(name: string): string {
  return name.trim().replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

export function plainTextToDocument(lines: string[]): string {
  const escape = (line: string) => line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return lines.map(line => `<p>${line.length > 0 ? escape(line) : '<br>'}</p>`).join('');
}

export function isSafeLink(href: string): boolean {
  return /^(https?:|mailto:)/i.test(href.trim());
}

export function isDocumentMedia(node: FileSystemNode): node is DocumentMedia {
  return node.kind === 'image' || node.kind === 'video';
}

function canUseDom(): boolean {
  return typeof DOMParser !== 'undefined' && typeof document !== 'undefined';
}

function parse(html: string): HTMLElement {
  // Without the body tag, the parser drops the whitespace at the start of the content
  return new DOMParser().parseFromString(`<body>${html}`, 'text/html').body;
}

function sanitizeChildren(source: Node, target: Node, inline: boolean = false): void {
  for (const child of Array.from(source.childNodes)) {
    for (const node of sanitizeNode(child, inline)) {
      target.appendChild(node);
    }
  }
}

function sanitizeElement(source: Element, tagName: string, inline: boolean = false): Element {
  const element = document.createElement(tagName);
  sanitizeChildren(source, element, inline);

  return element;
}

function sanitizeMedia(element: Element): Element | null {
  const path = element.getAttribute(MediaPathAttribute);
  if (!path) { return null; }

  const media = document.createElement(element.tagName.toLowerCase());
  media.setAttribute(MediaPathAttribute, path);

  return media;
}

function findMedia(element: Element): Element | null {
  const selector = MediaTags.map(tag => `${tag}[${MediaPathAttribute}]`).join(', ');
  return element.matches(selector) ? element : element.querySelector(selector);
}

function sanitizeFigure(element: Element): Node[] {
  const source = findMedia(element);
  const media = source ? sanitizeMedia(source) : null;

  const captionSource = element.querySelector('figcaption');

  if (!media) {
    return captionSource ? [sanitizeElement(captionSource, 'p', true)] : [];
  }

  const figure = document.createElement('figure');
  figure.appendChild(media);

  if (captionSource) {
    const caption = sanitizeElement(captionSource, 'figcaption', true);
    if ((caption.textContent ?? '').trim().length > 0) { figure.appendChild(caption); }
  }

  return [figure];
}

function wrapInFigure(media: Element): Element {
  const figure = document.createElement('figure');
  figure.appendChild(media);

  return figure;
}

function sanitizeNode(node: Node, inline: boolean = false): Node[] {
  if (node.nodeType === Node.TEXT_NODE) {
    return [document.createTextNode(node.textContent ?? '')];
  }

  if (node.nodeType !== Node.ELEMENT_NODE) { return []; }

  const element = node as Element;
  const tagName = element.tagName.toLowerCase();

  if (DiscardedTags.includes(tagName)) { return []; }

  if (tagName === 'br') { return [document.createElement('br')]; }
  if (tagName === 'hr') { return inline ? [] : [document.createElement('hr')]; }

  if (tagName === 'figure' || MediaTags.includes(tagName)) {
    if (inline) { return []; }
    if (tagName === 'figure') { return sanitizeFigure(element); }

    const media = sanitizeMedia(element);
    return media ? [media] : [];
  }

  if (tagName === 'figcaption') {
    return inline ? Array.from(sanitizeElement(element, 'span', true).childNodes) : [sanitizeElement(element, 'p', true)];
  }

  if (BlockTags.includes(tagName) || tagName === 'div') {
    if (inline) { return Array.from(sanitizeElement(element, 'span', true).childNodes); }
    return [sanitizeElement(element, tagName === 'div' ? 'p' : tagName)];
  }

  if (InlineTags[tagName]) { return [sanitizeElement(element, InlineTags[tagName], inline)]; }

  if (tagName === 'a') {
    const href = element.getAttribute('href') ?? '';
    if (!isSafeLink(href)) { return Array.from(sanitizeElement(element, 'span', inline).childNodes); }

    const link = sanitizeElement(element, 'a', inline);
    link.setAttribute('href', href.trim());

    return [link];
  }

  return Array.from(sanitizeElement(element, 'span', inline).childNodes);
}

export function sanitizeDocument(html: string): string {
  if (!canUseDom()) { return ''; }

  const container = document.createElement('div');
  sanitizeChildren(parse(html), container);

  for (const child of Array.from(container.children)) {
    if (MediaTags.includes(child.tagName.toLowerCase())) {
      child.replaceWith(wrapInFigure(child.cloneNode() as Element));
    }
  }

  return container.innerHTML;
}

export function resolveDocumentMedia(fs: FileSystem, path: string): DocumentMedia | null {
  const node = fs.getNode(path);
  if (!node.ok || !isDocumentMedia(node.value)) { return null; }

  return node.value;
}

export function applyMediaSource(element: Element, media: DocumentMedia | null, mode: DocumentRenderMode): void {
  const path = element.getAttribute(MediaPathAttribute) ?? '';
  const expectedKind = element.tagName.toLowerCase() === 'img' ? 'image' : 'video';

  if (mode === 'edit') {
    element.setAttribute('draggable', 'false');
  }

  if (media?.kind !== expectedKind) {
    element.setAttribute(MissingMediaAttribute, '');
    element.setAttribute('title', path);
    if (expectedKind === 'image') { element.setAttribute('alt', path); }
    return;
  }

  element.setAttribute('src', media.source);
  element.setAttribute('title', media.description);

  if (media.kind === 'image') {
    element.setAttribute('alt', media.description);
    return;
  }

  element.setAttribute('autoplay', '');
  element.setAttribute('muted', '');
  element.setAttribute('loop', '');
  element.setAttribute('playsinline', '');
  element.setAttribute('disablepictureinpicture', '');
}

export function prepareFigureForEditing(figure: Element, captionPlaceholder: string): void {
  const caption = figure.querySelector('figcaption') ?? figure.appendChild(document.createElement('figcaption'));

  figure.setAttribute('contenteditable', 'false');
  caption.setAttribute('contenteditable', 'true');
  caption.setAttribute(CaptionPlaceholderAttribute, captionPlaceholder);
}

export function createMediaFigure(media: DocumentMedia, path: string, captionPlaceholder: string): HTMLElement {
  const element = document.createElement(media.kind === 'image' ? 'img' : 'video');
  element.setAttribute(MediaPathAttribute, path);

  applyMediaSource(element, media, 'edit');

  if (element instanceof HTMLVideoElement) { element.muted = true; }

  const figure = wrapInFigure(element) as HTMLElement;
  prepareFigureForEditing(figure, captionPlaceholder);

  return figure;
}

export function renderDocument(html: string, fs: FileSystem, mode: DocumentRenderMode, options: DocumentRenderOptions = {}): string {
  if (!canUseDom()) { return ''; }

  const body = parse(sanitizeDocument(html));

  for (const element of Array.from(body.querySelectorAll(`[${MediaPathAttribute}]`))) {
    const path = element.getAttribute(MediaPathAttribute) ?? '';
    applyMediaSource(element, resolveDocumentMedia(fs, path), mode);
  }

  if (mode === 'edit') {
    for (const figure of Array.from(body.querySelectorAll('figure'))) {
      prepareFigureForEditing(figure, options.captionPlaceholder ?? '');
    }
  }

  if (mode === 'view') {
    for (const link of Array.from(body.querySelectorAll('a'))) {
      link.setAttribute('target', '_blank');
      link.setAttribute('rel', 'noreferrer');
    }
  }

  return body.innerHTML;
}

export function documentToPlainText(html: string): string[] {
  if (!canUseDom()) { return []; }

  const lines: string[] = [];
  let line = '';

  function flush(): void {
    lines.push(line.replace(/\s+/g, ' ').trim());
    line = '';
  }

  function walk(node: Node): void {
    if (node.nodeType === Node.TEXT_NODE) {
      line += node.textContent ?? '';
      return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) { return; }

    const element = node as Element;
    const tagName = element.tagName.toLowerCase();

    if (tagName === 'br') { flush(); return; }

    if (tagName === 'hr') {
      if (line.trim().length > 0) { flush(); }
      lines.push('---');
      return;
    }

    if (MediaTags.includes(tagName)) {
      const kind = tagName === 'img' ? 'image' : 'video';
      line += `[${kind}: ${element.getAttribute(MediaPathAttribute)}]`;
      return;
    }

    const isBlock = (BlockTags.includes(tagName) && tagName !== 'ul' && tagName !== 'ol') || tagName === 'figure' || tagName === 'figcaption';

    if (isBlock && line.trim().length > 0) { flush(); }
    if (tagName === 'li') { line = '- '; }

    element.childNodes.forEach(walk);

    if (isBlock && line.trim().length > 0) { flush(); }
  }

  parse(sanitizeDocument(html)).childNodes.forEach(walk);

  if (line.trim().length > 0) { flush(); }

  while (lines.length > 0 && lines[lines.length - 1] === '') { lines.pop(); }

  return lines;
}
