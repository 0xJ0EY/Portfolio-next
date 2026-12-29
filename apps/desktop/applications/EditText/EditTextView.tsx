import { WindowProps } from "@/components/WindowManagement/WindowCompositor";
import { ClipboardEvent, DragEvent, FormEvent, KeyboardEvent, MouseEvent, useEffect, useEffectEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import styles from './EditTextView.module.css';
import { FileSystemDocument, getAbsolutePath } from "@/apis/FileSystem/FileSystem";
import { constructPath, generateUniqueNameForDirectory } from "@/apis/FileSystem/util";
import { DocumentExtension, DocumentMedia, createMediaFigure, documentToPlainText, isDocumentMedia, isSafeLink, prepareFigureForEditing, renderDocument, resolveDocumentMedia, sanitizeDocument } from "@/apis/FileSystem/Document";
import { FileSystemItemDragDrop, FileSystemItemDragEvent } from "@/apis/DragAndDrop/DragAndDrop";
import { HomeDirectory } from "@/applications/Terminal/Shell";
import { EditorHistory, EditorSnapshot, captureSnapshot, restoreSelection } from "./History";
import { isPrimaryShortcut } from "@/components/util";
import { usePressFeedback } from "@/components/usePressFeedback";
import { BlockTag, InlineTag, ListTag, SplittableBlocks, applyInline, blockTypeAt, cloneFormattedContents, deleteRange, insertHorizontalLine, insertText, isInlineNode, isRangeFormatted, normalizeTopLevelBlocks, removeInline, removeNestedFormats, setBlockType, setLink, toggleInline, toggleList, topLevelBlockOf } from "./Formatting";

type PendingFormats = {
  formats: Map<InlineTag, boolean>,
  node: Node,
  offset: number
};

type ToolbarState = {
  block: string,
  bold: boolean,
  italic: boolean,
  underline: boolean,
  unorderedList: boolean,
  orderedList: boolean,
  horizontalLine: boolean
};

const EmptyToolbarState: ToolbarState = {
  block: 'p',
  bold: false,
  italic: false,
  underline: false,
  unorderedList: false,
  orderedList: false,
  horizontalLine: false
};

const EmptyDocument = '<p><br></p>';
const ModifierKeys = ['Shift', 'Meta', 'Control', 'Alt'];
const SelectedFigureAttribute = 'data-selected';
const SelectableObjects = ['figure', 'hr'];

const FormatInputTypes: Record<string, Exclude<InlineTag, 'a'>> = { formatBold: 'b', formatItalic: 'i', formatUnderline: 'u' };

type CaretMove = { direction: 'backward' | 'forward', granularity: 'character' | 'line' };

const CaretMoveKeys: Record<string, CaretMove> = {
  ArrowLeft: { direction: 'backward', granularity: 'character' },
  ArrowRight: { direction: 'forward', granularity: 'character' },
  ArrowUp: { direction: 'backward', granularity: 'line' },
  ArrowDown: { direction: 'forward', granularity: 'line' }
};

function isBlank(node: Node): boolean {
  if (node instanceof Element && node.querySelector('img, video, hr')) { return false; }
  return (node.textContent ?? '').trim().length === 0;
}

function isHorizontalLine(element: Element): boolean {
  return element.tagName.toLowerCase() === 'hr';
}

const ClipboardMarkerAttribute = 'data-edittext-clipboard';

function editTextClipboardContent(html: string): string | null {
  const marker = new DOMParser().parseFromString(html, 'text/html').querySelector(`[${ClipboardMarkerAttribute}]`);
  return marker ? marker.innerHTML : null;
}

function hoistMediaIntoFigures(container: HTMLElement, captionPlaceholder: string): void {
  for (const media of Array.from(container.querySelectorAll('img, video'))) {
    if (media.closest('figure')) { continue; }

    let ancestor: Node = media;
    while (ancestor.parentNode && ancestor.parentNode !== container) { ancestor = ancestor.parentNode; }

    const figure = document.createElement('figure');
    figure.appendChild(media);
    prepareFigureForEditing(figure, captionPlaceholder);

    if (ancestor === media) {
      container.appendChild(figure);
      continue;
    }

    (ancestor as ChildNode).after(figure);
    if (isBlank(ancestor)) { ancestor.parentNode?.removeChild(ancestor); }
  }
}

function wrapInlineRuns(container: HTMLElement): Element[] {
  const blocks: Element[] = [];
  let run: HTMLElement | null = null;

  for (const node of Array.from(container.childNodes)) {
    if (!isInlineNode(node)) {
      run = null;
      if (node instanceof Element) { blocks.push(node); }
      continue;
    }

    if (!run) {
      if (node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim().length === 0) { continue; }

      run = document.createElement('p');
      blocks.push(run);
    }

    run.appendChild(node);
  }

  return blocks.filter(block => block.tagName.toLowerCase() !== 'p' || !isBlank(block));
}

function escapeHtml(text: string): string {
  const element = document.createElement('div');
  element.textContent = text;

  return element.innerHTML;
}

function plainTextToHtml(text: string): string {
  const lines = text.split(/\r?\n/);
  if (lines.length === 1) { return escapeHtml(text); }

  return lines.map(line => `<p>${escapeHtml(line)}</p>`).join('');
}

function historyGroup(inputType: string): string | null {
  if (inputType === 'insertText') { return 'insert'; }
  if (inputType === 'deleteContentBackward' || inputType === 'deleteContentForward') { return 'delete'; }

  return null;
}

function emptyParagraph(): HTMLElement {
  const paragraph = document.createElement('p');
  paragraph.appendChild(document.createElement('br'));

  return paragraph;
}

function rangeFromPoint(x: number, y: number): Range | null {
  if (typeof document.caretPositionFromPoint === 'function') {
    const position = document.caretPositionFromPoint(x, y);
    if (!position) { return null; }

    const range = document.createRange();
    range.setStart(position.offsetNode, position.offset);
    range.collapse(true);

    return range;
  }

  if (typeof document.caretRangeFromPoint === 'function') {
    return document.caretRangeFromPoint(x, y);
  }

  return null;
}

function rangeFromPointWithin(container: HTMLElement, x: number, y: number): Range | null {
  const covering: HTMLElement[] = [];

  for (const element of document.elementsFromPoint(x, y)) {
    if (container.contains(element)) { break; }
    if (element instanceof HTMLElement && !element.contains(container)) { covering.push(element); }
  }

  const visibility = covering.map(element => element.style.visibility);
  covering.forEach(element => { element.style.visibility = 'hidden'; });

  const range = rangeFromPoint(x, y);

  covering.forEach((element, index) => { element.style.visibility = visibility[index]; });

  return range && container.contains(range.startContainer) ? range : null;
}

function ToolbarButton(props: { label: string, title: string, onPress: () => void, active?: boolean, pressed?: boolean, className?: string }) {
  const classNames = ['system-button', styles['toolbar-button'], props.active ? styles.active : '', props.pressed ? 'pressed' : '', props.className ?? ''];

  return (
    <button
      type="button"
      title={props.title}
      aria-label={props.title}
      aria-pressed={props.active}
      className={classNames.join(' ')}
      onMouseDown={(evt) => evt.preventDefault()}
      onClick={props.onPress}
    >
      {props.label}
    </button>
  );
}

export default function EditTextView(props: WindowProps) {
  const { application, args, windowContext } = props;
  const fs = application.apis.fileSystem;
  const { t } = useTranslation('common');

  const editorRef = useRef<HTMLDivElement>(null);
  const documentRef = useRef<FileSystemDocument | null>(null);
  const unsubscribeRef = useRef<(() => void) | null>(null);
  const selectedFigureRef = useRef<HTMLElement | null>(null);
  const historyRef = useRef(new EditorHistory());
  const pendingFormatsRef = useRef<PendingFormats | null>(null);
  const caretMoveRef = useRef<CaretMove | null>(null);
  const isMouseDownRef = useRef(false);

  const [toolbar, setToolbar] = useState<ToolbarState>(EmptyToolbarState);
  const [savePressed, showSavePress] = usePressFeedback();

  const noop = () => {};

  function alert(message: string): void {
    application.compositor.alert(windowContext.id, message).catch(noop);
  }

  function prompt(message: string, defaultValue: string): Promise<string> {
    return application.compositor.prompt(windowContext.id, message, defaultValue);
  }

  function editorRange(): Range | null {
    const editor = editorRef.current;
    const selection = window.getSelection();

    if (!editor || !selection || selection.rangeCount === 0) { return null; }

    const range = selection.getRangeAt(0);
    if (!editor.contains(range.commonAncestorContainer)) { return null; }

    return range.cloneRange();
  }

  function editingHost(node: Node | null): HTMLElement | null {
    const editor = editorRef.current;
    const element = node instanceof Element ? node : node?.parentElement;
    const host = element?.closest<HTMLElement>('[contenteditable="true"]');

    return host && editor?.contains(host) ? host : editor;
  }

  function restoreRange(range: Range | null): void {
    const host = editingHost(range?.startContainer ?? null);
    if (!host) { return; }

    host.focus();

    if (!range) { return; }

    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }

  function pendingFormatsAt(range: Range): PendingFormats | null {
    const pending = pendingFormatsRef.current;
    if (!pending) { return null; }

    const isSamePosition = range.collapsed && range.startContainer === pending.node && range.startOffset === pending.offset;
    if (isSamePosition) { return pending; }

    pendingFormatsRef.current = null;
    return null;
  }

  function formatState(editor: HTMLElement, range: Range, tag: InlineTag): boolean {
    const pending = pendingFormatsAt(range)?.formats.get(tag);
    return pending ?? isRangeFormatted(editor, range, tag);
  }

  function updateToolbar(): void {
    const editor = editorRef.current;
    const range = editorRange();
    if (!editor || !range) { return; }

    const block = blockTypeAt(editor, range);

    setToolbar({
      block,
      bold: formatState(editor, range, 'b'),
      italic: formatState(editor, range, 'i'),
      underline: formatState(editor, range, 'u'),
      unorderedList: block === 'ul',
      orderedList: block === 'ol',
      horizontalLine: block === 'hr'
    });
  }

  function applyRangeChange(change: (editor: HTMLElement, range: Range) => Range): void {
    const editor = editorRef.current;
    const range = editorRange();
    if (!editor || !range) { return; }

    selectFigure(null);
    restoreRange(change(editor, range));
    skipHorizontalLine();
    recordHistory();
    updateToolbar();
  }

  function formatBlock(tag: BlockTag): void {
    if (captionAtSelection()) { return; }
    applyRangeChange((editor, range) => setBlockType(editor, range, tag));
  }

  function formatList(tag: ListTag): void {
    if (captionAtSelection()) { return; }
    applyRangeChange((editor, range) => toggleList(editor, range, tag));
  }

  function onHorizontalLine(): void {
    applyRangeChange(insertHorizontalLine);
  }

  function toggleFormat(tag: Exclude<InlineTag, 'a'>): void {
    const editor = editorRef.current;
    const range = editorRange();
    if (!editor || !range) { return; }

    if (!range.collapsed) {
      applyRangeChange((editor, range) => toggleInline(editor, range, tag));
      return;
    }

    const formats = pendingFormatsAt(range)?.formats ?? new Map<InlineTag, boolean>();
    formats.set(tag, !formatState(editor, range, tag));

    pendingFormatsRef.current = { formats, node: range.startContainer, offset: range.startOffset };
    updateToolbar();
  }

  function typeWithPendingFormats(text: string): boolean {
    const editor = editorRef.current;
    const range = editorRange();
    const pending = range ? pendingFormatsAt(range) : null;
    if (!editor || !range || !pending) { return false; }

    pendingFormatsRef.current = null;

    const node = insertText(editor, range, text.replace(/^ | $/g, '\u00A0'));
    // Select the node itself, as selecting its contents would split it up while applying the formats
    let selection = document.createRange();
    selection.selectNode(node);

    for (const [tag, enabled] of pending.formats) {
      selection = enabled ? applyInline(editor, selection, tag) : removeInline(editor, selection, tag);
    }

    // Continue in the text, as the end of the selection is outside of the elements with the formats
    const caret = document.createRange();
    caret.setStart(node, node.length);
    caret.collapse(true);

    restoreRange(caret);
    recordHistory('insert');
    updateToolbar();

    return true;
  }

  function insertPlainText(text: string): void {
    const editor = editorRef.current;
    const range = editorRange();
    if (!editor || !range) { return; }

    const node = insertText(editor, range, text);
    const caret = document.createRange();
    caret.setStart(node, node.length);
    caret.collapse(true);

    restoreRange(caret);
    recordHistory();
  }

  function deleteSelection(): void {
    const editor = editorRef.current;
    const range = editorRange();
    if (!editor || !range || range.collapsed) { return; }

    const caret = deleteRange(editor, range);

    if (!editor.firstElementChild) {
      const paragraph = emptyParagraph();
      editor.appendChild(paragraph);
      placeCaretAtStart(paragraph);
      return;
    }

    restoreRange(caret);
  }

  function updateWindowTitle(): void {
    const window = application.compositor.getById(windowContext.id);
    if (!window) { return; }

    const node = documentRef.current;
    window.title = node ? `${constructPath(node)} - EditText` : 'EditText';

    application.compositor.update(window);
  }

  function trackDocument(node: FileSystemDocument | null): void {
    unsubscribeRef.current?.();
    unsubscribeRef.current = null;

    documentRef.current = node;

    if (node) {
      unsubscribeRef.current = fs.subscribe(node, () => { updateWindowTitle(); });
    }

    updateWindowTitle();
  }

  function loadDocument(node: FileSystemDocument | null): void {
    const editor = editorRef.current;
    if (!editor) { return; }

    const content = node ? renderDocument(node.content, fs, 'edit', { captionPlaceholder: t('edit_text.caption_placeholder') }) : '';
    editor.innerHTML = content.trim().length > 0 ? content : EmptyDocument;
    historyRef.current.reset(captureSnapshot(editor));

    trackDocument(node);
  }

  function currentDirectory(): string {
    const node = documentRef.current;
    return node ? constructPath(node.parent) : HomeDirectory;
  }

  function expandPath(input: string): string {
    if (input.startsWith('~')) { return getAbsolutePath(HomeDirectory + input.slice(1)); }
    if (input.startsWith('/')) { return getAbsolutePath(input); }

    return getAbsolutePath(currentDirectory() + input);
  }

  function topLevelBlock(node: Node | null): Element | null {
    const editor = editorRef.current;
    return editor ? topLevelBlockOf(editor, node) : null;
  }

  function insertAtEditorLevel(range: Range | null, nodes: Node[]): boolean {
    const editor = editorRef.current;
    if (!editor || range?.startContainer !== editor) { return false; }

    const reference = editor.childNodes[range.startOffset] ?? null;
    for (const node of nodes) { editor.insertBefore(node, reference); }

    return true;
  }

  function placeCaretAtStart(element: Element): void {
    const range = document.createRange();

    if (isHorizontalLine(element)) {
      range.setStartBefore(element);
    } else {
      range.selectNodeContents(element);
    }

    range.collapse(true);

    restoreRange(range);
  }

  function placeFigures(figures: HTMLElement[], range: Range | null): void {
    const editor = editorRef.current;
    if (!editor) { return; }

    // A selection that starts inside of a figure is its caption, which should be left untouched
    const isCaption = topLevelBlock(range?.startContainer ?? null)?.tagName.toLowerCase() === 'figure';
    if (range && !range.collapsed && !isCaption) { range = deleteRange(editor, range); }

    if (insertAtEditorLevel(range, figures)) { return; }

    const block = topLevelBlock(range?.startContainer ?? null);

    if (!range || !block) {
      editor.append(...figures);
      return;
    }

    if (!SplittableBlocks.includes(block.tagName.toLowerCase())) {
      block.after(...figures);
      return;
    }

    const tail = document.createRange();
    tail.setStart(range.startContainer, range.startOffset);
    tail.setEnd(block, block.childNodes.length);

    const rest = document.createElement(block.tagName.toLowerCase());
    rest.appendChild(tail.extractContents());

    const leadingText = rest.firstChild;
    if (leadingText?.nodeType === Node.TEXT_NODE) { leadingText.textContent = (leadingText.textContent ?? '').replace(/^\s+/, ''); }

    block.after(...figures);

    if (!isBlank(rest)) { figures[figures.length - 1].after(rest); }
    if (isBlank(block)) { block.remove(); }
  }

  function insertMedia(media: DocumentMedia[], range: Range | null): void {
    const editor = editorRef.current;
    if (!editor) { return; }

    const figures = media.map(node => createMediaFigure(node, constructPath(node), t('edit_text.caption_placeholder')));
    const lastFigure = figures[figures.length - 1];
    if (!lastFigure) { return; }

    placeFigures(figures, range);

    if (!lastFigure.nextElementSibling) { lastFigure.after(emptyParagraph()); }

    const caption = lastFigure.querySelector('figcaption');
    if (caption) { placeCaretAtStart(caption); }

    recordHistory();
  }

  function captionAtSelection(): HTMLElement | null {
    const range = editorRange();
    if (!range) { return null; }

    const container = range.startContainer;
    const element = container instanceof Element ? container : container.parentElement;

    return element?.closest('figcaption') ?? null;
  }

  function selectFigure(figure: HTMLElement | null): void {
    selectedFigureRef.current?.removeAttribute(SelectedFigureAttribute);
    selectedFigureRef.current = figure;
    figure?.setAttribute(SelectedFigureAttribute, '');
  }

  function lineAtCaret(): { line: Element, isBefore: boolean } | null {
    const editor = editorRef.current;
    const range = editorRange();
    if (!editor || !range?.collapsed) { return null; }

    const { startContainer, startOffset } = range;
    if (startContainer instanceof Element && isHorizontalLine(startContainer)) { return { line: startContainer, isBefore: true }; }
    if (startContainer !== editor) { return null; }

    const next = editor.childNodes[startOffset];
    if (next instanceof Element && isHorizontalLine(next)) { return { line: next, isBefore: true }; }

    const previous = editor.childNodes[startOffset - 1];
    if (previous instanceof Element && isHorizontalLine(previous)) { return { line: previous, isBefore: false }; }

    return null;
  }

  function moveCaretOffLine(move: CaretMove): boolean {
    const steps = (editorRef.current?.childNodes.length ?? 0) * 2;

    for (let step = 0; step < steps && lineAtCaret(); step++) {
      window.getSelection()?.modify('move', move.direction, move.granularity);
    }

    return lineAtCaret() === null;
  }

  // Browsers allow the caret to be placed right before and after a horizontal line, where there is no text to edit.
  // Continue the movement of the caret until it reaches text, unless the line itself has been selected.
  function skipHorizontalLine(): void {
    const caret = selectedFigureRef.current ? null : lineAtCaret();
    if (!caret) { return; }

    const backward: CaretMove = { direction: 'backward', granularity: 'character' };
    const forward: CaretMove = { direction: 'forward', granularity: 'character' };

    const move = caretMoveRef.current;
    const attempts = move ? [move] : caret.isBefore ? [backward, forward] : [forward, backward];
    if (attempts.some(moveCaretOffLine)) { return; }

    // There is nothing beyond the line, so make room to write there
    const edge = lineAtCaret() ?? caret;
    const paragraph = emptyParagraph();

    if (attempts[0].direction === 'backward') {
      edge.line.before(paragraph);
    } else {
      edge.line.after(paragraph);
    }

    placeCaretAtStart(paragraph);
    recordHistory();
  }

  function onSelectionChange(): void {
    // Moving the caret while the mouse is down would break a selection that is being dragged
    if (!isMouseDownRef.current) { skipHorizontalLine(); }
    updateToolbar();
  }

  function onMouseUp(): void {
    if (!isMouseDownRef.current) { return; }

    isMouseDownRef.current = false;
    skipHorizontalLine();
  }

  function removeSelectedFigure(): void {
    const editor = editorRef.current;
    const figure = selectedFigureRef.current;
    if (!editor || !figure) { return; }

    const target = figure.nextElementSibling ?? figure.previousElementSibling;

    selectFigure(null);
    figure.remove();

    if (target) {
      placeCaretAtStart(target);
      recordHistory();
      return;
    }

    const paragraph = emptyParagraph();
    editor.appendChild(paragraph);
    placeCaretAtStart(paragraph);
    recordHistory();
  }

  function adjacentObject(direction: 'previous' | 'next'): HTMLElement | null {
    const range = editorRange();
    if (!range?.collapsed) { return null; }

    const block = topLevelBlock(range.startContainer);
    if (!block) { return null; }

    const sibling = direction === 'previous' ? block.previousElementSibling : block.nextElementSibling;
    if (!(sibling instanceof HTMLElement) || !SelectableObjects.includes(sibling.tagName.toLowerCase())) { return null; }

    const probe = document.createRange();

    if (direction === 'previous') {
      probe.setStart(block, 0);
      probe.setEnd(range.startContainer, range.startOffset);
    } else {
      probe.setStart(range.startContainer, range.startOffset);
      probe.setEnd(block, block.childNodes.length);
    }

    return probe.toString().length === 0 ? sibling : null;
  }

  function onMouseDown(evt: MouseEvent<HTMLDivElement>): void {
    caretMoveRef.current = null;
    isMouseDownRef.current = true;

    const target = evt.target instanceof Element ? evt.target : null;
    const figure = target?.closest<HTMLElement>(SelectableObjects.join(', ')) ?? null;

    selectFigure(figure && !target?.closest('figcaption') ? figure : null);
  }

  function recordHistory(group: string | null = null): void {
    const editor = editorRef.current;
    if (!editor) { return; }

    historyRef.current.record(captureSnapshot(editor), group);
  }

  function applySnapshot(snapshot: EditorSnapshot | null): void {
    const editor = editorRef.current;
    if (!editor || !snapshot) { return; }

    selectedFigureRef.current = null;
    editor.innerHTML = snapshot.html;

    restoreRange(restoreSelection(editor, snapshot.selection));
    updateToolbar();
  }

  function undo(): void {
    applySnapshot(historyRef.current.undo());
  }

  function redo(): void {
    applySnapshot(historyRef.current.redo());
  }

  function normalizeEditor(): void {
    const editor = editorRef.current;
    if (editor) { normalizeTopLevelBlocks(editor); }
  }

  function onInput(evt: FormEvent<HTMLDivElement>): void {
    const input = evt.nativeEvent as InputEvent;
    if (input.isComposing) { return; }

    normalizeEditor();
    recordHistory(historyGroup(input.inputType));
  }

  function onCompositionEnd(): void {
    normalizeEditor();
    recordHistory();
  }

  function selectFigureForCut(figure: HTMLElement): void {
    const range = document.createRange();
    range.selectNode(figure);

    selectFigure(null);
    restoreRange(range);
  }

  function onWindowKeyDown(evt: KeyboardEvent<HTMLDivElement>): void {
    if (!isPrimaryShortcut(evt, 's')) { return; }

    evt.preventDefault();
    showSavePress();
    onSave();
  }

  function onShortcut(evt: KeyboardEvent<HTMLDivElement>): boolean {
    if (isPrimaryShortcut(evt, 'z') && !evt.shiftKey) {
      evt.preventDefault();
      undo();
      return true;
    }

    if (isPrimaryShortcut(evt, 'y') || (isPrimaryShortcut(evt, 'z') && evt.shiftKey)) {
      evt.preventDefault();
      redo();
      return true;
    }

    if (isPrimaryShortcut(evt, 'x') && selectedFigureRef.current) {
      selectFigureForCut(selectedFigureRef.current);
      return true;
    }

    return false;
  }

  function onKeyDown(evt: KeyboardEvent<HTMLDivElement>): void {
    if (!ModifierKeys.includes(evt.key)) { caretMoveRef.current = CaretMoveKeys[evt.key] ?? null; }
    if (onShortcut(evt)) { return; }

    const isDeletion = evt.key === 'Backspace' || evt.key === 'Delete';

    if (selectedFigureRef.current) {
      if (isDeletion) {
        evt.preventDefault();
        removeSelectedFigure();
        return;
      }

      if (!ModifierKeys.includes(evt.key)) { selectFigure(null); }
    }

    const caption = captionAtSelection();
    const figure = caption?.closest<HTMLElement>('figure');

    if (!caption || !figure) {
      const adjacent = isDeletion ? adjacentObject(evt.key === 'Backspace' ? 'previous' : 'next') : null;

      if (adjacent) {
        evt.preventDefault();

        if (isHorizontalLine(adjacent)) {
          adjacent.remove();
          recordHistory();
        } else {
          selectFigure(adjacent);
        }
      }

      return;
    }

    if (evt.key === 'Enter') {
      evt.preventDefault();

      let next = figure.nextElementSibling;

      if (next?.tagName.toLowerCase() !== 'p' || !isBlank(next)) {
        next = emptyParagraph();
        figure.after(next);
      }

      placeCaretAtStart(next);
      recordHistory();
      return;
    }

    if (evt.key === 'Backspace' && (caption.textContent ?? '').length === 0) {
      evt.preventDefault();
      selectFigure(figure);
    }
  }

  function createDocument(content: string): void {
    const path = `${HomeDirectory}Documents/`;

    const documentsDirectory = fs.getDirectory(path);
    if (!documentsDirectory.ok) { return; }

    const template = t('filesystem.new_file');
    const name = generateUniqueNameForDirectory(documentsDirectory.value, template);

    prompt(t('edit_text.create_file_instructions'), name)
      .then((name) => {
        if (fs.getNode(`${path}${name}${DocumentExtension}`).ok) {
          alert(t('edit_text.create_file_duplicated_name'));
          return;
        }

        trackDocument(fs.addDocument(documentsDirectory.value, name, content, true));
      }).catch(noop);
  }

  function onSave(): void {
    const editor = editorRef.current;
    if (!editor) { return; }

    const content = sanitizeDocument(editor.innerHTML);
    const node = documentRef.current;

    if (!node) {
      createDocument(content);
      return;
    }

    node.content = content;
    fs.restoreFile(node);
    fs.propagateNodeEvent(node, { kind: 'update' });
  }

  function onLink(): void {
    const range = editorRange();

    if (!range || range.collapsed) {
      alert(t('edit_text.select_text_for_link'));
      return;
    }

    const container = range.startContainer;
    const element = container instanceof Element ? container : container.parentElement;
    const currentHref = element?.closest('a')?.getAttribute('href') ?? 'https://';

    prompt(t('edit_text.link_instructions'), currentHref)
      .then((href) => {
        restoreRange(range);

        const url = href.trim();

        if (url.length === 0) {
          applyRangeChange((editor, range) => removeInline(editor, range, 'a'));
          return;
        }

        if (!isSafeLink(url)) {
          alert(t('edit_text.invalid_link'));
          return;
        }

        applyRangeChange((editor, range) => setLink(editor, range, url));
      }).catch(() => { restoreRange(range); });
  }

  function onInsertFile(): void {
    const range = editorRange();

    prompt(t('edit_text.insert_file_instructions'), currentDirectory())
      .then((input) => {
        const media = resolveDocumentMedia(fs, expandPath(input.trim()));

        if (!media) {
          alert(t('edit_text.invalid_file'));
          return;
        }

        insertMedia([media], range);
      }).catch(noop);
  }

  function onFileDrop(evt: FileSystemItemDragEvent): void {
    const editor = editorRef.current;
    if (!editor) { return; }

    const nodes = evt.detail.nodes;
    const media = nodes.map(node => node.item).filter(isDocumentMedia);

    if (media.length === 0) {
      alert(t('edit_text.invalid_file'));
      return;
    }

    const [first] = nodes;
    const bounds = editor.getBoundingClientRect();

    const x = first.position.x + first.offset.x + bounds.left;
    const y = first.position.y + first.offset.y + bounds.top;

    insertMedia(media, rangeFromPointWithin(editor, x, y));
  }

  function parsePastedContent(html: string): HTMLElement {
    const captionPlaceholder = t('edit_text.caption_placeholder');
    const container = document.createElement('div');

    container.innerHTML = renderDocument(html, fs, 'edit', { captionPlaceholder });
    hoistMediaIntoFigures(container, captionPlaceholder);

    return container;
  }

  function insertPastedInline(container: HTMLElement, range: Range | null, marker: HTMLElement): void {
    const editor = editorRef.current;
    if (!editor) { return; }

    if (range) { removeNestedFormats(editor, range.startContainer, container); }

    const fragment = document.createDocumentFragment();
    fragment.append(...Array.from(container.childNodes), marker);

    if (range && range.startContainer !== editor) {
      range.insertNode(fragment);
      return;
    }

    const paragraph = document.createElement('p');
    paragraph.appendChild(fragment);

    if (!insertAtEditorLevel(range, [paragraph])) { editor.appendChild(paragraph); }
  }

  function insertPastedBlocks(container: HTMLElement, range: Range | null, marker: HTMLElement): Element | null {
    const editor = editorRef.current;
    if (!editor) { return null; }

    const blocks = wrapInlineRuns(container);
    const lastBlock = blocks[blocks.length - 1];
    if (!lastBlock) { return null; }

    const lastTag = lastBlock.tagName.toLowerCase();
    if (SplittableBlocks.includes(lastTag)) { lastBlock.appendChild(marker); }
    if (lastTag === 'ul' || lastTag === 'ol') { lastBlock.lastElementChild?.appendChild(marker); }

    if (insertAtEditorLevel(range, blocks)) { return lastBlock; }

    const block = topLevelBlock(range?.startContainer ?? null);

    if (!range || !block) {
      editor.append(...blocks);
      return lastBlock;
    }

    if (!SplittableBlocks.includes(block.tagName.toLowerCase())) {
      block.after(...blocks);
      return lastBlock;
    }

    const tail = document.createRange();
    tail.setStart(range.startContainer, range.startOffset);
    tail.setEnd(block, block.childNodes.length);

    const rest = document.createElement(block.tagName.toLowerCase());
    rest.appendChild(tail.extractContents());

    if (blocks[0]?.tagName.toLowerCase() === 'p') {
      block.append(...Array.from(blocks[0].childNodes));
      blocks.shift();
    }

    block.after(...blocks);

    const end = blocks[blocks.length - 1] ?? block;

    if (!isBlank(rest)) {
      if (SplittableBlocks.includes(end.tagName.toLowerCase())) {
        end.append(...Array.from(rest.childNodes));
      } else {
        end.after(rest);
      }
    }

    if (isBlank(block) && !block.contains(marker) && blocks.length > 0) { block.remove(); }

    return end;
  }

  function placeCaretAfterPaste(marker: HTMLElement, lastBlock: Element | null): void {
    if (marker.isConnected) {
      const range = document.createRange();
      range.setStartBefore(marker);
      range.collapse(true);
      marker.remove();
      restoreRange(range);
      return;
    }

    if (!lastBlock) { return; }

    let next = lastBlock.nextElementSibling;

    if (!next) {
      next = emptyParagraph();
      lastBlock.after(next);
    }

    placeCaretAtStart(next);
  }

  function pasteRichContent(html: string): boolean {
    const container = parsePastedContent(html);
    if (isBlank(container)) { return false; }

    deleteSelection();

    const range = editorRange();
    const marker = document.createElement('span');
    const isInline = Array.from(container.childNodes).every(isInlineNode);

    const lastBlock = isInline ? null : insertPastedBlocks(container, range, marker);
    if (isInline) { insertPastedInline(container, range, marker); }

    placeCaretAfterPaste(marker, lastBlock);

    recordHistory();
    updateToolbar();

    return true;
  }

  function writeSelectionToClipboard(evt: ClipboardEvent<HTMLDivElement>): boolean {
    const editor = editorRef.current;
    const range = editorRange();
    if (!editor || !range || range.collapsed || captionAtSelection()) { return false; }

    const container = document.createElement('div');
    container.appendChild(cloneFormattedContents(editor, range));

    const html = sanitizeDocument(container.innerHTML);

    evt.preventDefault();
    evt.clipboardData.setData('text/html', `<div ${ClipboardMarkerAttribute}>${html}</div>`);
    evt.clipboardData.setData('text/plain', documentToPlainText(html).join('\n'));

    return true;
  }

  function onCopy(evt: ClipboardEvent<HTMLDivElement>): void {
    writeSelectionToClipboard(evt);
  }

  function onCut(evt: ClipboardEvent<HTMLDivElement>): void {
    if (!writeSelectionToClipboard(evt)) { return; }

    deleteSelection();
    recordHistory();
  }

  function onPaste(evt: ClipboardEvent<HTMLDivElement>): void {
    evt.preventDefault();
    selectFigure(null);

    const html = editTextClipboardContent(evt.clipboardData.getData('text/html'));
    const text = evt.clipboardData.getData('text/plain');

    if (captionAtSelection()) {
      insertPlainText(text.replace(/\s*\r?\n\s*/g, ' '));
      return;
    }

    if (pasteRichContent(html ?? plainTextToHtml(text))) { return; }

    insertPlainText(text);
  }

  function onNativeDrag(evt: DragEvent<HTMLDivElement>): void {
    evt.preventDefault();
  }

  function onBeforeInput(evt: InputEvent): void {
    const type = evt.inputType;

    if (type === 'historyUndo') { evt.preventDefault(); undo(); return; }
    if (type === 'historyRedo') { evt.preventDefault(); redo(); return; }

    if (type.startsWith('format')) {
      evt.preventDefault();
      if (FormatInputTypes[type]) { toggleFormat(FormatInputTypes[type]); }
      return;
    }

    if (type === 'insertText' && evt.data && typeWithPendingFormats(evt.data)) { evt.preventDefault(); }
  }

  // The document is only loaded when the editor opens, loading it again would discard the unsaved changes
  const loadInitialDocument = useEffectEvent(() => {
    const result = args ? fs.getDocument(args) : null;
    loadDocument(result?.ok ? result.value : null);
  });

  const onEditorDrop = useEffectEvent(onFileDrop);
  const onEditorBeforeInput = useEffectEvent(onBeforeInput);
  const onDocumentSelectionChange = useEffectEvent(onSelectionChange);
  const onDocumentMouseUp = useEffectEvent(onMouseUp);

  useEffect(() => {
    loadInitialDocument();

    const editor = editorRef.current;

    const dropListener = (evt: Event) => { onEditorDrop(evt as FileSystemItemDragEvent); };
    const beforeInputListener = (evt: InputEvent) => { onEditorBeforeInput(evt); };
    const selectionChangeListener = () => { onDocumentSelectionChange(); };
    const mouseUpListener = () => { onDocumentMouseUp(); };

    editor?.addEventListener(FileSystemItemDragDrop, dropListener);
    editor?.addEventListener('beforeinput', beforeInputListener);
    document.addEventListener('selectionchange', selectionChangeListener);
    document.addEventListener('mouseup', mouseUpListener, true);

    return () => {
      editor?.removeEventListener(FileSystemItemDragDrop, dropListener);
      editor?.removeEventListener('beforeinput', beforeInputListener);
      document.removeEventListener('selectionchange', selectionChangeListener);
      document.removeEventListener('mouseup', mouseUpListener, true);
      unsubscribeRef.current?.();
    };
  }, []);

  return (
    <div className={styles.container} onKeyDown={onWindowKeyDown}>
      <div className={styles.toolbar}>
        <ToolbarButton label={t('edit_text.save')} title={t('edit_text.save')} pressed={savePressed} onPress={onSave} />

        <span className={styles.separator} />

        <ToolbarButton label="P" title={t('edit_text.paragraph')} active={toolbar.block === 'p'} onPress={() => formatBlock('p')} />
        <ToolbarButton label="H1" title={t('edit_text.heading', { level: 1 })} active={toolbar.block === 'h1'} onPress={() => formatBlock('h1')} />
        <ToolbarButton label="H2" title={t('edit_text.heading', { level: 2 })} active={toolbar.block === 'h2'} onPress={() => formatBlock('h2')} />
        <ToolbarButton label="H3" title={t('edit_text.heading', { level: 3 })} active={toolbar.block === 'h3'} onPress={() => formatBlock('h3')} />

        <span className={styles.separator} />

        <ToolbarButton label="B" title={t('edit_text.bold')} active={toolbar.bold} className={styles.bold} onPress={() => toggleFormat('b')} />
        <ToolbarButton label="I" title={t('edit_text.italic')} active={toolbar.italic} className={styles.italic} onPress={() => toggleFormat('i')} />
        <ToolbarButton label="U" title={t('edit_text.underline')} active={toolbar.underline} className={styles.underline} onPress={() => toggleFormat('u')} />

        <span className={styles.separator} />

        <ToolbarButton label="•" title={t('edit_text.bullet_list')} active={toolbar.unorderedList} onPress={() => formatList('ul')} />
        <ToolbarButton label="1." title={t('edit_text.numbered_list')} active={toolbar.orderedList} onPress={() => formatList('ol')} />

        <span className={styles.separator} />

        <ToolbarButton label="─" title={t('edit_text.horizontal_line')} active={toolbar.horizontalLine} onPress={onHorizontalLine} />

        <span className={styles.separator} />

        <ToolbarButton label={t('edit_text.link')} title={t('edit_text.link')} onPress={onLink} />
        <ToolbarButton label={t('edit_text.insert_file')} title={t('edit_text.insert_file')} onPress={onInsertFile} />
      </div>

      <div className={['content', styles['editor-container']].join(' ')}>
        <div
          ref={editorRef}
          className={['document-content', styles.editor].join(' ')}
          contentEditable
          suppressContentEditableWarning
          spellCheck
          data-drop-point
          onPaste={onPaste}
          onCopy={onCopy}
          onCut={onCut}
          onKeyDown={onKeyDown}
          onKeyUp={skipHorizontalLine}
          onInput={onInput}
          onCompositionEnd={onCompositionEnd}
          onMouseDown={onMouseDown}
          onDragOver={onNativeDrag}
          onDrop={onNativeDrag}
        />
      </div>
    </div>
  );
}
